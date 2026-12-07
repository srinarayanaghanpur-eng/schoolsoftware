import AsyncStorage from "@react-native-async-storage/async-storage";
import type { AppLockConfig } from "./api";

const CACHE_KEY = "@sri-narayana:app-lock-config";

type StoredAppLock = {
  uid?: string;
  config: AppLockConfig;
};

function isConfig(value: unknown): value is AppLockConfig {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<AppLockConfig>;
  return typeof record.enabled === "boolean" && Array.isArray(record.roles);
}

export async function readCachedAppLock(uid?: string): Promise<AppLockConfig | null> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (isConfig(parsed)) {
      return parsed;
    }
    if (parsed && typeof parsed === "object") {
      const stored = parsed as Partial<StoredAppLock>;
      if (isConfig(stored.config) && (!uid || !stored.uid || stored.uid === uid)) {
        return stored.config;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function writeCachedAppLock(config: AppLockConfig, uid?: string): Promise<void> {
  const payload: StoredAppLock = uid ? { uid, config } : { config };
  await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(payload)).catch(() => undefined);
}

export async function clearCachedAppLock(): Promise<void> {
  await AsyncStorage.removeItem(CACHE_KEY).catch(() => undefined);
}
