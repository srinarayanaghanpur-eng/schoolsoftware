import { adminDb } from "@/lib/firebaseAdmin";
import { writeAuditLog } from "@/lib/auditLog";
import { getTelegramSettings } from "@/lib/telegram/telegramSettings";
import { sendTelegramMessage } from "@/lib/telegram/telegramBot";
import { looksLikeRawId } from "@/lib/telegram/telegramFormatting";
import {
  extractRequestIpAndLocation,
  formatLocationParts,
  formatSecurityAlertMessage,
  isPrivateOrLocalIp,
  type HeaderLike,
  type SecurityAlertSeverity
} from "./securityAlertFormatting";

export type { SecurityAlertSeverity };

const SYSTEM_ACTOR_LABELS: Record<string, string> = {
  "biometric-device": "Biometric Device",
  system: "System",
  public: "Public Request",
  unknown: "Unknown"
};

async function readActiveRequestHeaders(req?: Request): Promise<HeaderLike | null> {
  if (req?.headers) return req.headers;
  try {
    const { headers } = await import("next/headers");
    return headers();
  } catch {
    return null;
  }
}

function cleanHumanName(raw?: string | null): string {
  const value = String(raw ?? "").trim();
  if (!value || looksLikeRawId(value)) return "";
  // Avoid printing internal Firebase pseudo-emails like emp001@snhs.local
  if (/@snhs\.local$/i.test(value)) {
    return value.split("@")[0]?.toUpperCase() || "";
  }
  return value;
}

async function resolveActorName(actorId: string, providedName?: string): Promise<string> {
  const explicit = cleanHumanName(providedName);
  if (explicit) return explicit;

  const cleanId = String(actorId ?? "").trim();
  const knownSystem = SYSTEM_ACTOR_LABELS[cleanId.toLowerCase()];
  if (knownSystem) return knownSystem;

  if (!cleanId) return "";

  try {
    const snap = await adminDb().collection("users").doc(cleanId).get();
    if (snap.exists) {
      const data = (snap.data() ?? {}) as Record<string, unknown>;
      const resolved = cleanHumanName(
        String(data.displayName || data.name || data.employeeId || data.loginId || "")
      );
      if (resolved) return resolved;
    }
  } catch {
    // Non-blocking lookup
  }

  return cleanHumanName(cleanId);
}

async function lookupPublicIpLocation(ipAddress: string): Promise<string | undefined> {
  if (!ipAddress || isPrivateOrLocalIp(ipAddress) || process.env.NODE_ENV === "test") {
    return undefined;
  }
  try {
    const response = await fetch(`https://ipwho.is/${encodeURIComponent(ipAddress)}`, {
      signal: AbortSignal.timeout(1_200)
    });
    if (!response.ok) return undefined;
    const data = (await response.json().catch(() => null)) as {
      success?: boolean;
      city?: string;
      region?: string;
      country?: string;
    } | null;
    if (!data || data.success === false) return undefined;
    const formatted = formatLocationParts([data.city, data.region, data.country]);
    return formatted || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Records a signed security audit event and, for high/critical severity,
 * dispatches a concise Telegram alert (role, name, what, why, and IP + location)
 * to configured admin chats. Never throws so security alerting cannot break
 * primary operations.
 */
export async function sendSecurityAlert(params: {
  event: string;
  severity: SecurityAlertSeverity;
  actorId: string;
  actorName?: string;
  actorRole: string;
  entityType?: string;
  entityId?: string;
  ipAddress?: string;
  location?: string;
  req?: Request;
  summary: string;
  details?: Record<string, unknown>;
}): Promise<void> {
  const reqHeaders = await readActiveRequestHeaders(params.req);
  const network = extractRequestIpAndLocation(reqHeaders, params.ipAddress, params.location);

  try {
    await writeAuditLog({
      action: params.event,
      entityType: params.entityType ?? "security",
      entityId: params.entityId ?? params.actorId,
      actorId: params.actorId,
      actorRole: params.actorRole,
      ipAddress: network.ipAddress ?? params.ipAddress,
      reason: params.summary,
      newValues: {
        severity: params.severity,
        ...(network.location ? { location: network.location } : {}),
        ...(params.details ?? {})
      },
      source: "security-monitor"
    });
  } catch {
    // Non-blocking audit persistence
  }

  if (params.severity !== "high" && params.severity !== "critical") {
    return;
  }

  try {
    const settings = await getTelegramSettings();
    if (!settings.enabled || !settings.botToken || settings.adminChatIds.length === 0) {
      return;
    }

    const [actorName, resolvedLocation] = await Promise.all([
      resolveActorName(params.actorId, params.actorName),
      network.location ? Promise.resolve(network.location) : network.ipAddress ? lookupPublicIpLocation(network.ipAddress) : Promise.resolve(undefined)
    ]);

    const message = formatSecurityAlertMessage({
      event: params.event,
      severity: params.severity,
      actorName,
      actorRole: params.actorRole,
      summary: params.summary,
      ipAddress: network.ipAddress,
      location: resolvedLocation ?? (network.ipAddress ? "Location unavailable" : undefined)
    });

    await Promise.all(
      settings.adminChatIds.map((chatId) =>
        sendTelegramMessage(settings.botToken, chatId, message).catch(() => undefined)
      )
    );
  } catch {
    // Non-blocking Telegram alert
  }
}
