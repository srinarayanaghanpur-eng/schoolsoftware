/**
 * Expo push notification wiring (Phase 1).
 *
 * - Creates the Android "default" channel and sets a foreground handler.
 * - On notification tap, deep-links via the "sna" scheme / expo-router after
 *   validating payload `data.route` against a route allowlist.
 * - Token lifecycle: ensurePushRegistration() after login and on token
 *   refresh; unregisterPushToken() on logout. Every failure is returned as
 *   data, never thrown.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { Platform } from "react-native";
import { auth } from "./firebase";
import { API_BASE_URL, API_REQUESTS_AVAILABLE } from "./api";

const STORED_TOKEN_KEY = "@push:expo_token";
const REGISTERED_AT_KEY = "@push:registered_at";
const REGISTERED_UID_KEY = "@push:registered_uid";

/** Skip a repeat server registration for the same device + user within 12h. */
const REGISTER_SKIP_MS = 12 * 60 * 60 * 1000;

/** Collapse concurrent callers (token listener + session bootstrap) into one. */
let inFlightRegistration: Promise<TokenResult> | null = null;

/** Built-in system notification sound — no bundled audio asset required. */
const DEFAULT_NOTIFICATION_SOUND = "default" as const;

/**
 * First path segments the app can deep-link into. Anything else in a push
 * payload is ignored so a crafted notification can never open an
 * unexpected screen.
 */
const ALLOWED_ROUTE_ROOTS: ReadonlySet<string> = new Set([
  "parent",
  "teacher",
  "admin",
  "accountant",
  "principal",
  "driver",
  "attendance",
  "calendar",
  "desktop",
  "fees",
  "history",
  "home",
  "login",
  "messages",
  "payments",
  "people",
  "profile",
  "reports"
]);

export function isAllowedPushRoute(route: unknown): route is string {
  if (typeof route !== "string" || !route.startsWith("/")) return false;
  if (route === "/") return true;
  const root = route.slice(1).split("/")[0] ?? "";
  return ALLOWED_ROUTE_ROOTS.has(root);
}

export type PushFailureReason =
  | "simulator"
  | "missing-project-id"
  | "denied"
  | "unavailable"
  | "failed";

export type TokenResult = { ok: true; token: string } | { ok: false; reason: PushFailureReason };

/**
 * Foreground handler + Android channel + tap-to-deep-link. Call once at app
 * start; the returned function unsubscribes everything.
 */
export function setupPushListeners(): () => void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false
    })
  });

  if (Platform.OS === "android") {
    void Notifications.setNotificationChannelAsync("default", {
      name: "Default",
      importance: Notifications.AndroidImportance.DEFAULT,
      sound: DEFAULT_NOTIFICATION_SOUND
    }).catch(() => undefined);
  }

  const responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
    const route = response.notification.request.content.data?.route;
    if (isAllowedPushRoute(route)) {
      router.push(route);
    }
  });

  // Re-register when the OS rotates the device token (guarded: the API is
  // version-dependent and its absence must not break startup; on web the
  // listener is a no-op, so skip it there to avoid a console warning).
  const api = Notifications as unknown as {
    addPushTokenListener?: (listener: () => void) => { remove: () => void };
  };
  const tokenSub =
    Platform.OS !== "web" && typeof api.addPushTokenListener === "function"
      ? api.addPushTokenListener(() => {
          void ensurePushRegistration();
        })
      : null;

  return () => {
    responseSub.remove();
    tokenSub?.remove();
  };
}

/**
 * Schedule a local notification with the system default sound. Android 8+
 * reads the sound from the "default" channel above; older Android and iOS
 * read it from the notification content.
 */
export async function scheduleLocalNotification(
  content: Notifications.NotificationContentInput,
  trigger: Notifications.NotificationTriggerInput = null
): Promise<string> {
  return Notifications.scheduleNotificationAsync({
    content: { ...content, sound: content.sound ?? DEFAULT_NOTIFICATION_SOUND },
    trigger
  });
}

async function authedPost(path: string, body: Record<string, unknown>): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const user = auth.currentUser;
    if (!user || !API_REQUESTS_AVAILABLE) return false;
    const idToken = await user.getIdToken();
    const response = await fetch(`${API_BASE_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Request permission, fetch the Expo push token and register it server-side.
 * Fails gracefully on simulators, without an EAS projectId, when permission
 * is denied, or when offline — the caller decides whether to surface that.
 */
export function ensurePushRegistration(): Promise<TokenResult> {
  if (inFlightRegistration) return inFlightRegistration;
  inFlightRegistration = doEnsurePushRegistration().finally(() => {
    inFlightRegistration = null;
  });
  return inFlightRegistration;
}

async function doEnsurePushRegistration(): Promise<TokenResult> {
  try {
    if (!Device.isDevice) return { ok: false, reason: "simulator" };
    const projectId = Constants.expoConfig?.extra?.eas?.projectId;
    if (!projectId || typeof projectId !== "string") {
      return { ok: false, reason: "missing-project-id" };
    }
    // The exact permission-response shape varies across SDKs (boolean
    // `granted` vs string `status`), so read both defensively.
    const permission = await Notifications.requestPermissionsAsync();
    const granted =
      (permission as { granted?: unknown }).granted === true ||
      (permission as { status?: unknown }).status === "granted";
    if (!granted) return { ok: false, reason: "denied" };
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    if (!token) return { ok: false, reason: "failed" };

    const user = auth.currentUser;
    const [storedToken, storedAt, storedUid] = await Promise.all([
      AsyncStorage.getItem(STORED_TOKEN_KEY).catch(() => null),
      AsyncStorage.getItem(REGISTERED_AT_KEY).catch(() => null),
      AsyncStorage.getItem(REGISTERED_UID_KEY).catch(() => null)
    ]);
    if (
      user &&
      storedToken === token &&
      storedUid === user.uid &&
      Date.now() - Number(storedAt ?? 0) < REGISTER_SKIP_MS
    ) {
      return { ok: true, token };
    }

    const registered = await registerTokenWithServer(token);
    if (!registered) return { ok: false, reason: "failed" };
    await AsyncStorage.multiSet([
      [STORED_TOKEN_KEY, token],
      [REGISTERED_AT_KEY, String(Date.now())],
      [REGISTERED_UID_KEY, user?.uid ?? ""]
    ]).catch(() => undefined);
    return { ok: true, token };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

async function registerTokenWithServer(token: string): Promise<boolean> {
  return authedPost("/api/push/register", { token, platform: Platform.OS });
}

/**
 * Remove the stored token server-side (best-effort) and forget it locally.
 * Call BEFORE signing out so the request still carries auth.
 */
export async function unregisterPushToken(): Promise<void> {
  try {
    const token = await AsyncStorage.getItem(STORED_TOKEN_KEY).catch(() => null);
    if (token) {
      await authedPost("/api/push/unregister", { token });
    }
  } finally {
    await AsyncStorage.multiRemove([
      STORED_TOKEN_KEY,
      REGISTERED_AT_KEY,
      REGISTERED_UID_KEY
    ]).catch(() => undefined);
  }
}
