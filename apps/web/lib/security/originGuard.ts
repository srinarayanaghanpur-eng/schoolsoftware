const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function normalizeOrigin(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return `${parsed.protocol}//${parsed.host}`.toLowerCase();
  } catch {
    return null;
  }
}

export function collectAllowedOrigins(headers: Headers): Set<string> {
  const allowed = new Set<string>();

  const host = (headers.get("x-forwarded-host") || headers.get("host") || "").split(",")[0]?.trim();
  const proto = (headers.get("x-forwarded-proto") || "").split(",")[0]?.trim() ||
    (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
  if (host) {
    const derived = normalizeOrigin(`${proto}://${host}`);
    if (derived) allowed.add(derived);
  }

  for (const candidate of [
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
    ...(process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(",") : [])
  ]) {
    const norm = normalizeOrigin(candidate);
    if (norm) allowed.add(norm);
  }

  return allowed;
}

function hasWebhookOrDeviceSecret(headers: Headers): boolean {
  return Boolean(
    headers.get("x-cron-secret") ||
    headers.get("x-biometric-secret") ||
    headers.get("x-telegram-bot-api-secret-token")
  );
}

/**
 * Validates origin/CSRF safety for mutating `/api/*` requests while keeping
 * native mobile (`apps/mobile`) and Electron desktop (`apps/desktop`) Bearer
 * clients and server-to-server webhooks working seamlessly.
 */
export function checkApiMutationOrigin(params: {
  method: string;
  headers: Headers;
  hasSessionCookie?: boolean;
}): { allowed: boolean; reason?: string } {
  const method = params.method.toUpperCase();
  if (!MUTATING_METHODS.has(method)) {
    return { allowed: true };
  }

  const headers = params.headers;
  const originHeader = headers.get("origin");
  const allowedOrigins = collectAllowedOrigins(headers);

  if (originHeader) {
    const origin = normalizeOrigin(originHeader);
    if (!origin || !allowedOrigins.has(origin)) {
      return { allowed: false, reason: "Cross-origin API mutation blocked" };
    }
    return { allowed: true };
  }

  const authHeader = headers.get("authorization") || "";
  if (authHeader.startsWith("Bearer ") || hasWebhookOrDeviceSecret(headers)) {
    return { allowed: true };
  }

  if (params.hasSessionCookie) {
    const refererOrigin = normalizeOrigin(headers.get("referer"));
    if (!refererOrigin || !allowedOrigins.has(refererOrigin)) {
      return { allowed: false, reason: "Missing Origin/Referer for cookie-authenticated request" };
    }
  }

  return { allowed: true };
}
