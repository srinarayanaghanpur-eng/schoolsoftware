import { createHash } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebaseAdmin";
import {
  buildApprovalCardLines,
  codeToTelegramSource,
  parseDirectCallbackData,
  type ParsedCallbackAction
} from "./telegramFormatting";
import { getTelegramSettings, recordTelegramAlertStatus } from "./telegramSettings";
import type { TelegramAlertCategory, TelegramApprovalSource } from "./telegramTypes";

const CALLBACK_REFS_COLLECTION = "telegram_callback_refs";
const ALERT_MESSAGES_COLLECTION = "telegram_alert_messages";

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

function sourceToCode(source: TelegramApprovalSource): "ap" | "co" | "py" | "pw" | "lv" | "ch" {
  switch (source) {
    case "concession":
      return "co";
    case "payroll_access":
      return "py";
    case "password_reset":
      return "pw";
    case "leave_request":
      return "lv";
    case "change_request":
      return "ch";
    default:
      return "ap";
  }
}

export { codeToTelegramSource };

export type DecodedCallbackData = ParsedCallbackAction;

type CallbackPairData = {
  approveData: string;
  rejectData: string;
  confirmApproveData: string;
  confirmRejectData: string;
  cancelData: string;
};

async function encodeCallbackPair(source: TelegramApprovalSource, sourceId: string): Promise<CallbackPairData> {
  const code = sourceToCode(source);
  const directApprove = `a|${code}|${sourceId}`;
  const directReject = `r|${code}|${sourceId}`;
  const directConfirmApprove = `ca|${code}|${sourceId}`;
  const directConfirmReject = `cr|${code}|${sourceId}`;
  const directCancel = `x|${code}|${sourceId}`;

  // Telegram Bot API caps callback_data at 64 bytes. Use hashed lookup ref when longest callback exceeds 64 bytes.
  if (
    Buffer.byteLength(directConfirmApprove, "utf8") <= 64 &&
    Buffer.byteLength(directConfirmReject, "utf8") <= 64
  ) {
    return {
      approveData: directApprove,
      rejectData: directReject,
      confirmApproveData: directConfirmApprove,
      confirmRejectData: directConfirmReject,
      cancelData: directCancel
    };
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
    rejectData: `k|r|${refKey}`,
    confirmApproveData: `kc|a|${refKey}`,
    confirmRejectData: `kc|r|${refKey}`,
    cancelData: `kx|${refKey}`
  };
}

async function resolveHashedRef(refKey: string): Promise<{ source: TelegramApprovalSource; sourceId: string } | null> {
  const cleanKey = refKey.trim();
  if (!cleanKey) return null;
  const snap = await adminDb().collection(CALLBACK_REFS_COLLECTION).doc(cleanKey).get();
  if (!snap.exists) return null;
  const data = snap.data() as { source?: TelegramApprovalSource; sourceId?: string } | undefined;
  if (!data?.source || !data.sourceId) return null;
  return { source: data.source, sourceId: data.sourceId };
}

export async function decodeCallbackData(callbackData: string): Promise<DecodedCallbackData | null> {
  const parts = String(callbackData ?? "").split("|");
  if (parts.length < 2) return null;

  if (parts[0] === "kx" && parts.length >= 2) {
    const resolved = await resolveHashedRef(parts[1] ?? "");
    return resolved ? { stage: "cancel", ...resolved } : null;
  }

  if (parts.length < 3) return null;

  if (parts[0] === "k" || parts[0] === "kc") {
    const action = parts[1] === "a" ? "approved" : parts[1] === "r" ? "rejected" : null;
    if (!action) return null;
    const resolved = await resolveHashedRef(parts[2] ?? "");
    if (!resolved) return null;
    return { stage: parts[0] === "kc" ? "confirm" : "prompt", action, ...resolved };
  }

  return parseDirectCallbackData(callbackData);
}

export async function buildApprovalKeyboardMarkup(params: {
  source: TelegramApprovalSource;
  sourceId: string;
  confirmAction?: "approved" | "rejected" | null;
  miniAppUrl?: string;
  includeMiniAppButton?: boolean;
}): Promise<InlineKeyboardMarkup> {
  const callbacks = await encodeCallbackPair(params.source, params.sourceId);
  const keyboard: InlineKeyboardButton[][] = params.confirmAction
    ? [
        [
          {
            text: params.confirmAction === "approved" ? "⚠️ Confirm Approve?" : "⚠️ Confirm Reject?",
            callback_data: params.confirmAction === "approved" ? callbacks.confirmApproveData : callbacks.confirmRejectData
          },
          { text: "↩️ Cancel", callback_data: callbacks.cancelData }
        ]
      ]
    : [
        [
          { text: "✅ Approve", callback_data: callbacks.approveData },
          { text: "❌ Reject", callback_data: callbacks.rejectData }
        ]
      ];

  if (params.includeMiniAppButton && params.miniAppUrl) {
    const miniAppBtn = buildMiniAppButton(params.miniAppUrl, `${params.source}:${params.sourceId}`);
    if (miniAppBtn) keyboard.push([miniAppBtn]);
  }

  return { inline_keyboard: keyboard };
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
  return callTelegramApi<{ message_id?: number }>(botToken, "sendMessage", {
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

export async function editTelegramMessageReplyMarkup(
  botToken: string,
  chatId: string | number,
  messageId: number,
  replyMarkup: InlineKeyboardMarkup
) {
  return callTelegramApi(botToken, "editMessageReplyMarkup", {
    chat_id: String(chatId),
    message_id: messageId,
    reply_markup: replyMarkup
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
    case "leave_request":
      return "Leave Request";
    case "change_request":
      return "Data Change Request";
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
  if (clean === "leave" || clean === "leave_request") return "leave_request";
  if (clean === "change_request" || clean === "data_edit" || clean === "student_delete") return "change_request";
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
  requestedByRole?: string;
  description?: string;
  details?: string[];
  miniAppUrl?: string;
  includeMiniAppButton?: boolean;
}): Promise<{ text: string; replyMarkup: InlineKeyboardMarkup }> {
  const replyMarkup = await buildApprovalKeyboardMarkup({
    source: params.source,
    sourceId: params.sourceId,
    miniAppUrl: params.miniAppUrl,
    includeMiniAppButton: params.includeMiniAppButton
  });

  const text = buildApprovalCardLines({
    typeLabel: categoryBadge(params.category),
    title: params.title,
    requestedBy: params.requestedBy,
    requestedByRole: params.requestedByRole,
    description: params.description,
    details: params.details
  });

  return {
    text,
    replyMarkup
  };
}

type SentCardEntry = {
  chatId: string;
  messageId: number;
  text: string;
};

function alertDocId(source: TelegramApprovalSource, sourceId: string): string {
  return createHash("sha256").update(`${source}:${sourceId}`).digest("hex").slice(0, 28);
}

export async function recordSentTelegramAlertMessages(params: {
  source: TelegramApprovalSource;
  sourceId: string;
  entries: SentCardEntry[];
}): Promise<void> {
  if (params.entries.length === 0) return;
  try {
    const ref = adminDb().collection(ALERT_MESSAGES_COLLECTION).doc(alertDocId(params.source, params.sourceId));
    const snap = await ref.get().catch(() => null);
    const existing = Array.isArray(snap?.data()?.messages) ? (snap!.data()!.messages as SentCardEntry[]) : [];
    const byKey = new Map<string, SentCardEntry>();
    for (const item of [...existing, ...params.entries]) {
      if (!item?.chatId || !item?.messageId) continue;
      byKey.set(`${item.chatId}:${item.messageId}`, item);
    }
    const merged = Array.from(byKey.values()).slice(-20);
    await ref.set(
      {
        source: params.source,
        sourceId: params.sourceId,
        messages: merged,
        updatedAt: new Date().toISOString(),
        expiresAt: Timestamp.fromMillis(Date.now() + 3 * 24 * 60 * 60 * 1000)
      },
      { merge: true }
    );
  } catch {
    // Tracking Telegram message IDs must never block ERP mutations.
  }
}

/**
 * Syncs a Web, Desktop, or Telegram approval decision across all previously sent
 * Telegram chat cards so stale Approve/Reject buttons are immediately locked.
 */
export async function syncTelegramApprovalCards(params: {
  source: TelegramApprovalSource;
  sourceId: string;
  decision: "approved" | "rejected";
  actorName: string;
  channelLabel: string;
  skipChatId?: string;
  skipMessageId?: number;
}): Promise<void> {
  try {
    const settings = await getTelegramSettings();
    if (!settings.enabled || !settings.botToken) return;

    const ref = adminDb().collection(ALERT_MESSAGES_COLLECTION).doc(alertDocId(params.source, params.sourceId));
    const snap = await ref.get().catch(() => null);
    const entries = Array.isArray(snap?.data()?.messages) ? (snap!.data()!.messages as SentCardEntry[]) : [];
    if (entries.length === 0) return;

    const badge = params.decision === "approved" ? "✅ <b>APPROVED</b>" : "❌ <b>REJECTED</b>";
    const footer = `\n\n${badge} via <b>${escapeHtml(params.channelLabel)}</b> by <b>${escapeHtml(params.actorName)}</b>`;

    const targets = entries.filter(
      (entry) =>
        !(
          params.skipChatId &&
          params.skipMessageId &&
          entry.chatId === String(params.skipChatId) &&
          entry.messageId === params.skipMessageId
        )
    );

    const miniAppBtn = settings.includeMiniAppButton ? buildMiniAppButton(settings.miniAppUrl) : null;
    const lockedMarkup: InlineKeyboardMarkup = { inline_keyboard: miniAppBtn ? [[miniAppBtn]] : [] };

    await Promise.all(
      targets.map((entry) =>
        editTelegramMessageText(
          settings.botToken,
          entry.chatId,
          entry.messageId,
          `${entry.text}${footer}`,
          lockedMarkup
        ).catch(() => undefined)
      )
    );

    await ref
      .set(
        {
          decided: true,
          decision: params.decision,
          decidedVia: params.channelLabel,
          decidedBy: params.actorName,
          decidedAt: new Date().toISOString()
        },
        { merge: true }
      )
      .catch(() => undefined);
  } catch {
    // Non-blocking sync.
  }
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
  requestedByRole?: string;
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
      settings.adminChatIds.map(async (chatId) => ({
        chatId,
        res: await sendTelegramMessage(settings.botToken, chatId, card.text, card.replyMarkup)
      }))
    );

    const sentEntries: SentCardEntry[] = [];
    for (const item of results) {
      const msgId = item.res.result?.message_id;
      if (item.res.ok && typeof msgId === "number") {
        sentEntries.push({ chatId: String(item.chatId), messageId: msgId, text: card.text });
      }
    }
    if (sentEntries.length > 0) {
      await recordSentTelegramAlertMessages({
        source: params.source,
        sourceId: params.sourceId,
        entries: sentEntries
      });
    }

    const anySuccess = results.some((r) => r.res.ok);
    const firstError = results.find((r) => !r.res.ok)?.res.description;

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
