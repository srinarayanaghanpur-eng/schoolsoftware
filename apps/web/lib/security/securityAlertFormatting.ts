import {
  escapeTelegramHtml,
  formatRequesterWithRole,
  looksLikeRawId,
  sanitizeTelegramText
} from "../telegram/telegramFormatting";

export type SecurityAlertSeverity = "info" | "medium" | "high" | "critical";

const EVENT_LABELS: Record<string, string> = {
  "security.audit_tampering_detected": "Audit Log Tampering Detected",
  "backup.created": "Database Backup Downloaded",
  "security.data_erased": "Database Erased",
  "security.data_restored": "Database Backup Restored",
  "security.payment_upi_changed": "Payment UPI Settings Changed",
  "security.students_bulk_deleted": "Students Bulk Deleted",
  "security.role_changed": "User Role Changed",
  "security.user_deleted": "User Account Deleted",
  "security.user_deactivated": "User Account Deactivated",
  "security.user_activated": "User Account Activated",
  "security.biometric_secret_rejected": "Biometric Webhook Rejected"
};

export function formatSecurityEventTitle(event: string): string {
  const clean = String(event ?? "").trim().toLowerCase();
  if (EVENT_LABELS[clean]) return EVENT_LABELS[clean];
  const stripped = clean.replace(/^security\./, "");
  return stripped
    .split(/[._\-\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ") || "Security Event";
}

function decodeHeaderValue(value: string | null): string {
  if (!value) return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  try {
    return decodeURIComponent(trimmed);
  } catch {
    return trimmed;
  }
}

let regionDisplayNames: Intl.DisplayNames | null = null;
function formatCountryCode(code: string): string {
  const upper = code.trim().toUpperCase();
  if (!upper || upper === "XX" || upper === "T1") return "";
  if (!/^[A-Z]{2}$/.test(upper)) return upper;
  try {
    if (!regionDisplayNames) {
      regionDisplayNames = new Intl.DisplayNames(["en"], { type: "region" });
    }
    return regionDisplayNames.of(upper) || upper;
  } catch {
    return upper;
  }
}

export function normalizeIpAddress(rawIp?: string | null): string {
  let ip = String(rawIp ?? "").split(",")[0]?.trim() ?? "";
  if (!ip || ip.toLowerCase() === "unknown") return "";
  if (ip.startsWith("::ffff:")) {
    ip = ip.slice("::ffff:".length);
  }
  if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(ip)) {
    ip = ip.replace(/:\d+$/, "");
  }
  return ip;
}

export function isPrivateOrLocalIp(ip: string): boolean {
  const clean = normalizeIpAddress(ip).toLowerCase();
  if (!clean) return false;
  if (clean === "localhost" || clean === "::1" || clean === "127.0.0.1" || clean.startsWith("127.")) return true;
  if (clean.startsWith("10.") || clean.startsWith("192.168.")) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(clean)) return true;
  if (clean.startsWith("fc") || clean.startsWith("fd") || clean.startsWith("fe80:")) return true;
  return false;
}

export function formatLocationParts(parts: Array<string | undefined | null>): string {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const clean = sanitizeTelegramText(part ?? "", 80);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(clean);
  }
  return unique.join(", ");
}

export type HeaderLike = {
  get(name: string): string | null;
};

export function extractRequestIpAndLocation(
  requestHeaders?: HeaderLike | null,
  fallbackIp?: string,
  fallbackLocation?: string
): { ipAddress?: string; location?: string } {
  const headerIp =
    requestHeaders?.get("x-forwarded-for") ||
    requestHeaders?.get("x-real-ip") ||
    requestHeaders?.get("cf-connecting-ip") ||
    requestHeaders?.get("x-vercel-forwarded-for");

  const ipAddress = normalizeIpAddress(fallbackIp) || normalizeIpAddress(headerIp) || undefined;

  const city = decodeHeaderValue(requestHeaders?.get("x-vercel-ip-city") || requestHeaders?.get("cf-ipcity") || null);
  const region = decodeHeaderValue(
    requestHeaders?.get("x-vercel-ip-country-region") || requestHeaders?.get("cf-region-code") || null
  );
  const countryRaw = decodeHeaderValue(
    requestHeaders?.get("x-vercel-ip-country") || requestHeaders?.get("cf-ipcountry") || null
  );
  const country = formatCountryCode(countryRaw);

  const explicitLocation = sanitizeTelegramText(fallbackLocation ?? "", 120);
  const headerLocation = formatLocationParts([city, region, country]);
  const localLabel = ipAddress && isPrivateOrLocalIp(ipAddress) ? "Local Network" : "";

  const location = explicitLocation || headerLocation || localLabel || undefined;
  return { ipAddress, location };
}

export function formatSecurityAlertMessage(params: {
  event: string;
  severity: SecurityAlertSeverity;
  actorName?: string;
  actorRole?: string;
  summary: string;
  ipAddress?: string;
  location?: string;
}): string {
  const badge = params.severity === "critical" ? "🚨 Critical Security Alert" : "🛡️ Security Alert";
  const what = formatSecurityEventTitle(params.event);
  const safeActor = params.actorName && !looksLikeRawId(params.actorName) ? params.actorName : "";
  const who = formatRequesterWithRole(safeActor, params.actorRole || "admin");
  const why = sanitizeTelegramText(params.summary, 320) || what;

  const lines = [
    `<b>${badge}</b>`,
    `<b>What:</b> ${escapeTelegramHtml(what)}`,
    `<b>Who:</b> ${escapeTelegramHtml(who)}`,
    `<b>Why:</b> ${escapeTelegramHtml(why)}`
  ];

  const cleanIp = normalizeIpAddress(params.ipAddress);
  const cleanLocation = sanitizeTelegramText(params.location ?? "", 120);

  if (cleanIp) {
    const locSuffix = cleanLocation ? ` (${cleanLocation})` : "";
    lines.push(`<b>IP:</b> ${escapeTelegramHtml(`${cleanIp}${locSuffix}`)}`);
  } else if (cleanLocation) {
    lines.push(`<b>IP:</b> Unknown (${escapeTelegramHtml(cleanLocation)})`);
  }

  return lines.join("\n");
}
