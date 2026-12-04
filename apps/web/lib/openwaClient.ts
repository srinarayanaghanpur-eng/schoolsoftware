import { adminDb } from "@/lib/firebaseAdmin";
import { decryptField } from "@/lib/crypto/fieldCipher";
import {
  DEFAULT_COMMUNICATION_SETTINGS,
  normalizeCommunicationSettings,
  toWhatsAppNumber
} from "@/lib/communications";

export type OpenWaConfig = {
  enabled: boolean;
  baseUrl: string;
  sessionId: string;
  apiKey: string;
};

export function toOpenWaChatId(phone: string): string {
  const wa = toWhatsAppNumber(phone);
  if (!wa) return "";
  return `${wa}@c.us`;
}

export function cleanOpenWaBaseUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || "").trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    return u.origin + (u.pathname === "/" ? "" : u.pathname.replace(/\/+$/, ""));
  } catch {
    return "";
  }
}

export async function loadOpenWaConfig(): Promise<OpenWaConfig> {
  const envUrl = cleanOpenWaBaseUrl(process.env.OPENWA_BASE_URL || "");
  const envKey = String(process.env.OPENWA_API_KEY || "").trim();
  const envSession = String(process.env.OPENWA_SESSION_ID || "").trim();

  const snap = await adminDb().collection("communication_settings").doc("default").get().catch(() => null);
  const raw = normalizeCommunicationSettings(snap?.exists ? (snap.data() as Record<string, unknown>) : DEFAULT_COMMUNICATION_SETTINGS);
  const storedKey = decryptField(raw.openwaApiKey, "integration-secrets");

  const baseUrl = cleanOpenWaBaseUrl(raw.openwaBaseUrl) || envUrl || "http://127.0.0.1:2785";
  const sessionId = (raw.openwaSessionId || envSession || "default").trim();
  const apiKey = (storedKey || envKey || "").trim();
  const enabled = Boolean(raw.openwaEnabled || (envUrl && envKey));

  return { enabled, baseUrl, sessionId, apiKey };
}

async function openWaRequest<T = Record<string, unknown>>(
  cfg: OpenWaConfig,
  path: string,
  init?: RequestInit & { timeoutMs?: number }
): Promise<{ ok: boolean; status: number; data: T | null; error?: string }> {
  const url = `${cfg.baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
  const headers: Record<string, string> = {
    "content-type": "application/json",
    ...(cfg.apiKey ? { "X-API-Key": cfg.apiKey } : {}),
    ...((init?.headers as Record<string, string> | undefined) ?? {})
  };
  try {
    const res = await fetch(url, {
      ...init,
      headers,
      signal: AbortSignal.timeout(init?.timeoutMs ?? 15000)
    });
    const text = await res.text().catch(() => "");
    let jsonBody: T | null = null;
    try {
      jsonBody = text ? (JSON.parse(text) as T) : null;
    } catch {
      jsonBody = null;
    }
    if (!res.ok) {
      const msg =
        (jsonBody && typeof jsonBody === "object" && "message" in jsonBody && String((jsonBody as { message: unknown }).message)) ||
        (jsonBody && typeof jsonBody === "object" && "error" in jsonBody && String((jsonBody as { error: unknown }).error)) ||
        text.slice(0, 200) ||
        `OpenWA HTTP ${res.status}`;
      return { ok: false, status: res.status, data: jsonBody, error: msg };
    }
    return { ok: true, status: res.status, data: jsonBody };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err instanceof Error ? err.message : "OpenWA gateway unreachable"
    };
  }
}

export async function getOpenWaStatus(cfg: OpenWaConfig) {
  if (!cfg.baseUrl) {
    return { reachable: false, sessionStatus: "not_configured", qr: null as string | null, error: "Invalid OpenWA URL" };
  }
  const sessionRes = await openWaRequest<Record<string, unknown>>(
    cfg,
    `/sessions/${encodeURIComponent(cfg.sessionId)}`,
    { method: "GET", timeoutMs: 8000 }
  );
  if (!sessionRes.ok) {
    if (sessionRes.status === 404) {
      return { reachable: true, sessionStatus: "missing", qr: null as string | null, error: "Session not created yet" };
    }
    return { reachable: sessionRes.status > 0, sessionStatus: "unreachable", qr: null as string | null, error: sessionRes.error };
  }
  const s = sessionRes.data ?? {};
  const sessionStatus = String(s.status || s.state || "unknown");
  let qr: string | null = null;
  if (/qr|scan|wait/i.test(sessionStatus)) {
    const qrRes = await openWaRequest<Record<string, unknown>>(
      cfg,
      `/sessions/${encodeURIComponent(cfg.sessionId)}/qr`,
      { method: "GET", timeoutMs: 8000 }
    );
    if (qrRes.ok && qrRes.data) {
      const rawQr = (qrRes.data.qr || qrRes.data.qrCode || qrRes.data.dataUrl) as string | undefined;
      if (rawQr) qr = rawQr;
    }
  }
  return { reachable: true, sessionStatus, qr, engine: s.engine ? String(s.engine) : undefined };
}

export async function ensureAndStartOpenWaSession(cfg: OpenWaConfig) {
  const existing = await openWaRequest(cfg, `/sessions/${encodeURIComponent(cfg.sessionId)}`, { method: "GET", timeoutMs: 8000 });
  if (existing.status === 404) {
    const created = await openWaRequest(cfg, "/sessions", {
      method: "POST",
      body: JSON.stringify({ id: cfg.sessionId })
    });
    if (!created.ok && created.status !== 409) {
      return { ok: false, error: created.error || "Could not create OpenWA session" };
    }
  }
  const started = await openWaRequest(cfg, `/sessions/${encodeURIComponent(cfg.sessionId)}/start`, {
    method: "POST",
    body: JSON.stringify({})
  });
  if (!started.ok && started.status !== 409) {
    return { ok: false, error: started.error || "Could not start OpenWA session" };
  }
  return { ok: true, status: await getOpenWaStatus(cfg) };
}

export async function sendOpenWaTextMessage(cfg: OpenWaConfig, phone: string, text: string) {
  const chatId = toOpenWaChatId(phone);
  if (!chatId) return { ok: false, status: 400, error: "Invalid phone number" };
  return openWaRequest(cfg, `/sessions/${encodeURIComponent(cfg.sessionId)}/messages/send-text`, {
    method: "POST",
    body: JSON.stringify({ chatId, text }),
    timeoutMs: 20000
  });
}

export async function sendOpenWaDocumentMessage(
  cfg: OpenWaConfig,
  input: {
    phone: string;
    url?: string;
    base64?: string;
    mimetype?: string;
    filename?: string;
    caption?: string;
  }
) {
  const chatId = toOpenWaChatId(input.phone);
  if (!chatId) return { ok: false, status: 400, error: "Invalid phone number" };
  return openWaRequest(cfg, `/sessions/${encodeURIComponent(cfg.sessionId)}/messages/send-document`, {
    method: "POST",
    body: JSON.stringify({
      chatId,
      ...(input.base64 ? { base64: input.base64 } : { url: input.url }),
      mimetype: input.mimetype || "application/pdf",
      filename: input.filename || "document.pdf",
      ...(input.caption ? { caption: input.caption } : {})
    }),
    timeoutMs: 25000
  });
}
