import { createHash } from "node:crypto";
import { adminDb } from "@/lib/firebaseAdmin";
import { getTelegramSettings, recordTelegramAlertStatus } from "./telegramSettings";
import type { TelegramAlertCategory, TelegramApprovalSource } from "./telegramTypes";

const CALLBACK_REFS_COLLECTION = "telegram_callback_refs";

export type InlineKeyboardButton = {
  text: string;
  callback_data?: string;
  web_app?: { url: string };
};

export type InlineKeyboardMarkup = {
  inline_keyboard: InlineKeyboardButton[][];
};

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function sourceToCode(source: TelegramApprovalSource): "ap" | "co" | "py" | "pw" {
  switch (source) {
    case "concession":
      return "co";
    case "payroll_access":
      return "py";
    case "password_reset":
      return "pw";
    default:
      return "ap";
  }
}

export function codeToTelegramSource(code: string): TelegramApprovalSource | null {
  switch (code) {
    case "ap":
      return "approval";
    case "co":
      return "concession";
    case "py":
      return "payroll_access";
    case "pw":
      return "password_reset";
    default:
      return null;
  }
}

async function encodeCallbackPair(source: TelegramApprovalSource, sourceId: string): Promise<{ approveData: string; rejectData: string }> {
  const code = sourceToCode(source);
  const directApprove = `a|${code}|${sourceId}`;
  const directReject = `r|${code}|${sourceId}`;

  // Telegram Bot API caps callback_data at 64 bytes. Use hashed lookup ref for long doc IDs (e.g. payroll_access).
  if (Buffer.byteLength(directApprove, "utf8") <= 64 && Buffer.byteLength(directReject, "utf8") <= 64) {
    return { approveData: directApprove, rejectData: directReject };
  }

  const refKey = createHash("sha256").update(`${source}:${sourceId}`).digest("hex").slice(0, 20);
  await adminDb()
    .collection(CALLBACK_REFS_COLLECTION)
    .doc(refKey)
    .set(
      {
        source,
        sourceId,
        createdAt: new Date().toISOString()
      },
      { merge: true }
    )
    .catch(() => undefined);

  return {
    approveData: `k|a|${refKey}`,
    rejectData: `k|r|${refKey}`
  };
}

export async function decodeCallbackData(
  callbackData: string
): Promise<{ action: "approved" | "rejected"; source: TelegramApprovalSource; sourceId: string } | null> {
  const parts = String(callbackData ?? "").split("|");
  if (parts.length < 3) return null;

  if (parts[0] === "k") {
    const action = parts[1] === "a" ? "approved" : parts[1] === "r" ? "rejected" : null;
    const refKey = parts[2]?.trim();
    if (!action || !refKey) return null;
    const snap = await adminDb().collection(CALLBACK_REFS_COLLECTION).doc(refKey).get();
    if (!snap.exists) return null;
    const data = snap.data() as { source?: TelegramApprovalSource; sourceId?: string } | undefined;
    if (!data?.source || !data.sourceId) return null;
    return { action, source: data.source, sourceId: data.sourceId };
  }

  const action = parts[0] === "a" ? "approved" : parts[0] === "r" ? "rejected" : null;
  const source = codeToTelegramSource(parts[1] ?? "");
  const sourceId = parts.slice(2).join("|").trim();
  if (!action || !source || !sourceId) return null;
  return { action, source, sourceId };
}

async function callTelegramApi<T = unknown>(
  botToken: string,
  method: string,
  body?: Record<string, unknown>
): Promise<{ ok: boolean; result?: T; description?: string }> {
  const response = await fetch(`https://api.telegram.org/bot${encodeURIComponent(botToken)}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body ?? {}),
    signal: AbortSignal.timeout(4_500)
  });

  const payload = (await response.json().catch(() => ({}))) as {
    ok?: boolean;
    result?: T;
    description?: string;
  };
  return {
    ok: Boolean(response.ok && payload.ok),
    result: payload.result,
    description: payload.description
  };
}

export async function sendTelegramMessage(
  botToken: string,
  chatId: string | number,
  text: string,
  replyMarkup?: InlineKeyboardMarkup
) {
  return callTelegramApi(botToken, "sendMessage", {
    chat_id: String(chatId),
    text,
    parse_mode: "HTML",
    ...(replyMarkup ? { reply_markup: replyMarkup } : {})
  });
}

export async function editTelegramMessageText(
  botToken: string,
  chatId: string | number,
  messageId: number,
  text: string,
  replyMarkup?: InlineKeyboardMarkup
) {
  return callTelegramApi(botToken, "editMessageText", {
    chat_id: String(chatId),
    message_id: messageId,
    text,
    parse_mode: "HTML",
    ...(replyMarkup ? { reply_markup: replyMarkup } : {})
  });
}

export async function answerTelegramCallbackQuery(
  botToken: string,
  callbackQueryId: string,
  text: string,
  showAlert = false
) {
  return callTelegramApi(botToken, "answerCallbackQuery", {
    callback_query_id: callbackQueryId,
    text,
    show_alert: showAlert
  });
}

export async function registerTelegramWebhook(botToken: string, webhookUrl: string, secretToken: string) {
  return callTelegramApi(botToken, "setWebhook", {
    url: webhookUrl,
    secret_token: secretToken,
    allowed_updates: ["message", "callback_query"],
    drop_pending_updates: false
  });
}

export async function fetchTelegramWebhookInfo(botToken: string) {
  return callTelegramApi<{
    url?: string;
    pending_update_count?: number;
    last_error_message?: string;
    last_error_date?: number;
  }>(botToken, "getWebhookInfo");
}

function categoryBadge(category: TelegramAlertCategory | "other"): string {
  switch (category) {
    case "concession":
      return "Fee Concession";
    case "receipt_cancel":
      return "Receipt Cancellation";
    case "payroll_unlock":
      return "Payroll Unlock";
    case "password_override":
      return "Password Override";
    case "attendance_override":
      return "Attendance Override";
    default:
      return "Admin Approval";
  }
}

export function normalizeAlertCategory(requestType: string): TelegramAlertCategory | "other" {
  const clean = requestType.trim().toLowerCase();
  if (clean === "concession" || clean === "fee_concession") return "concession";
  if (clean === "receipt_cancel" || clean === "receipt_cancellation") return "receipt_cancel";
  if (clean === "payroll_unlock" || clean === "payroll_access") return "payroll_unlock";
  if (clean === "password_override" || clean === "password_reset") return "password_override";
  if (clean === "attendance_override" || clean === "attendance_edit") return "attendance_override";
  return "other";
}

export function buildMiniAppButton(baseUrl: string, focus?: string): InlineKeyboardButton | null {
  const clean = baseUrl.trim().replace(/\/+$/, "");
  if (!clean.startsWith("https://")) return null;
  const query = focus ? `?focus=${encodeURIComponent(focus)}` : "";
  return {
    text: "📱 Open Mobile Approval Screen",
    web_app: { url: `${clean}/telegram/approvals${query}` }
  };
}

export async function buildApprovalCardPayload(params: {
  source: TelegramApprovalSource;
  sourceId: string;
  category: TelegramAlertCategory | "other";
  title: string;
  requestedBy: string;
  description?: string;
  details?: string[];
  miniAppUrl?: string;
  includeMiniAppButton?: boolean;
}): Promise<{ text: string; replyMarkup: InlineKeyboardMarkup }> {
  const { approveData, rejectData } = await encodeCallbackPair(params.source, params.sourceId);
  const keyboard: InlineKeyboardButton[][] = [
    [
      { text: "✅ Approve", callback_data: approveData },
      { text: "❌ Reject", callback_data: rejectData }
    ]
  ];

  if (params.includeMiniAppButton && params.miniAppUrl) {
    const miniAppBtn = buildMiniAppButton(params.miniAppUrl, `${params.source}:${params.sourceId}`);
    if (miniAppBtn) keyboard.push([miniAppBtn]);
  }

  const lines = [
    `<b>🔔 Admin Approval Required</b>`,
    `<b>Type:</b> ${escapeHtml(categoryBadge(params.category))}`,
    `<b>Request:</b> ${escapeHtml(params.title)}`,
    `<b>Requested By:</b> ${escapeHtml(params.requestedBy)}`
  ];
  if (params.description) {
    lines.push(`<b>Notes:</b> ${escapeHtml(params.description)}`);
  }
  if (params.details && params.details.length > 0) {
    for (const line of params.details) {
      if (line.trim()) lines.push(escapeHtml(line));
    }
  }
  lines.push(`<i>Ref: ${escapeHtml(`${params.source}:${params.sourceId}`)}</i>`);

  return {
    text: lines.join("\n"),
    replyMarkup: { inline_keyboard: keyboard }
  };
}

/**
 * Dispatches instant Telegram approval alerts exclusively to authorized Admin Chat IDs.
 * Strictly limited to admin approvals (never notifies teachers or parents).
 */
export async function sendTelegramApprovalAlert(params: {
  source: TelegramApprovalSource;
  sourceId: string;
  category: TelegramAlertCategory | "other";
  title: string;
  requestedBy: string;
  description?: string;
  details?: string[];
}): Promise<void> {
  try {
    const settings = await getTelegramSettings();
    if (!settings.enabled || !settings.botToken || settings.adminChatIds.length === 0) {
      return;
    }

    if (params.category !== "other" && settings.alerts[params.category] === false) {
      await recordTelegramAlertStatus({
        status: "skipped",
        title: params.title,
        error: `Alert category '${params.category}' is turned off in Telegram Settings.`
      });
      return;
    }

    const card = await buildApprovalCardPayload({
      ...params,
      miniAppUrl: settings.miniAppUrl,
      includeMiniAppButton: Boolean(settings.includeMiniAppButton)
    });

    const results = await Promise.all(
      settings.adminChatIds.map((chatId) => sendTelegramMessage(settings.botToken, chatId, card.text, card.replyMarkup))
    );
    const anySuccess = results.some((r) => r.ok);
    const firstError = results.find((r) => !r.ok)?.description;

    await recordTelegramAlertStatus({
      status: anySuccess ? "sent" : "failed",
      title: params.title,
      error: anySuccess ? "" : firstError || "Telegram rejected delivery."
    });
  } catch (error) {
    // Non-blocking: Telegram delivery failure must never break core Firebase ERP mutations.
    console.error("[Telegram] Failed to send admin approval alert:", error);
    await recordTelegramAlertStatus({
      status: "failed",
      title: params.title,
      error: error instanceof Error ? error.message : "Telegram send error"
    });
  }
}
