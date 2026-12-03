import { json } from "@/lib/apiUtils";
import { writeAuditLog } from "@/lib/auditLog";
import { verifyTelegramWebhookSecret } from "@/lib/telegram/telegramAuth";
import { authorizeTelegramErpAdmin, decideTelegramApproval, listPendingTelegramApprovals } from "@/lib/telegram/telegramApprovals";
import {
  answerTelegramCallbackQuery,
  buildApprovalCardPayload,
  buildApprovalKeyboardMarkup,
  buildMiniAppButton,
  decodeCallbackData,
  editTelegramMessageReplyMarkup,
  editTelegramMessageText,
  recordSentTelegramAlertMessages,
  sendTelegramMessage,
  syncTelegramApprovalCards,
  type InlineKeyboardMarkup
} from "@/lib/telegram/telegramBot";
import { formatRequesterWithRole } from "@/lib/telegram/telegramFormatting";
import { getTelegramSettings } from "@/lib/telegram/telegramSettings";
import type { TelegramAlertCategory } from "@/lib/telegram/telegramTypes";

type TelegramUpdate = {
  update_id?: number;
  message?: {
    message_id?: number;
    text?: string;
    chat?: { id: number | string; type?: string };
    from?: { id: number | string; username?: string; first_name?: string; last_name?: string };
  };
  callback_query?: {
    id: string;
    data?: string;
    from: { id: number | string; username?: string; first_name?: string; last_name?: string };
    message?: {
      message_id: number;
      text?: string;
      chat: { id: number | string };
    };
  };
};

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function commandCategory(cmd: string): TelegramAlertCategory | "all" | "help" | "myid" {
  const clean = cmd.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
  if (clean.startsWith("/myid")) return "myid";
  if (clean.startsWith("/concessions")) return "concession";
  if (clean.startsWith("/receipts")) return "receipt_cancel";
  if (clean.startsWith("/payroll")) return "payroll_unlock";
  if (clean.startsWith("/passwords")) return "password_override";
  if (clean.startsWith("/attendance")) return "attendance_override";
  if (clean.startsWith("/leaves")) return "leave_request";
  if (clean.startsWith("/changes")) return "change_request";
  if (clean.startsWith("/pending")) return "all";
  return "help";
}

export async function POST(req: Request) {
  try {
    const settings = await getTelegramSettings();
    const headerSecret = req.headers.get("x-telegram-bot-api-secret-token");

    if (!settings.webhookSecret || !verifyTelegramWebhookSecret(headerSecret, settings.webhookSecret)) {
      return json({ ok: false, error: "Invalid webhook secret" }, { status: 401 });
    }

    if (!settings.enabled || !settings.botToken) {
      return json({ ok: true, ignored: true });
    }

    const update = (await req.json().catch(() => ({}))) as TelegramUpdate;

    // 1. Handle Inline Approve / Reject button taps directly inside chat
    if (update.callback_query) {
      const cq = update.callback_query;
      const chatId = cq.message?.chat?.id;
      const decoded = await decodeCallbackData(cq.data ?? "");
      if (!decoded) {
        await answerTelegramCallbackQuery(settings.botToken, cq.id, "This action link is no longer valid.", true);
        return json({ ok: true });
      }

      const authRes = await authorizeTelegramErpAdmin({
        chatId,
        telegramUserId: cq.from.id,
        telegramUsername: cq.from.username
      });

      if (!authRes.ok) {
        await writeAuditLog({
          action: "approval.rejected",
          entityType: "telegram_security",
          entityId: decoded.sourceId,
          actorId: String(cq.from.id),
          actorRole: "unauthorized_telegram",
          reason: authRes.error,
          newValues: {
            chatId: String(chatId ?? ""),
            telegramUsername: cq.from.username ?? ""
          }
        }).catch(() => undefined);

        await answerTelegramCallbackQuery(settings.botToken, cq.id, `⛔ ${authRes.error}`, true);
        return json({ ok: true });
      }

      if (decoded.stage === "prompt") {
        if (chatId && cq.message?.message_id) {
          const confirmMarkup = await buildApprovalKeyboardMarkup({
            source: decoded.source,
            sourceId: decoded.sourceId,
            confirmAction: decoded.action,
            miniAppUrl: settings.miniAppUrl,
            includeMiniAppButton: Boolean(settings.includeMiniAppButton)
          });
          await editTelegramMessageReplyMarkup(settings.botToken, chatId, cq.message.message_id, confirmMarkup);
        }
        await answerTelegramCallbackQuery(
          settings.botToken,
          cq.id,
          decoded.action === "approved"
            ? "Tap ⚠️ Confirm Approve? to execute, or ↩️ Cancel."
            : "Tap ⚠️ Confirm Reject? to confirm, or ↩️ Cancel."
        );
        return json({ ok: true });
      }

      if (decoded.stage === "cancel") {
        if (chatId && cq.message?.message_id) {
          const initialMarkup = await buildApprovalKeyboardMarkup({
            source: decoded.source,
            sourceId: decoded.sourceId,
            confirmAction: null,
            miniAppUrl: settings.miniAppUrl,
            includeMiniAppButton: Boolean(settings.includeMiniAppButton)
          });
          await editTelegramMessageReplyMarkup(settings.botToken, chatId, cq.message.message_id, initialMarkup);
        }
        await answerTelegramCallbackQuery(settings.botToken, cq.id, "Cancelled — request unchanged.");
        return json({ ok: true });
      }

      const result = await decideTelegramApproval({
        source: decoded.source,
        sourceId: decoded.sourceId,
        decision: decoded.action,
        actor: authRes.actor,
        channel: "telegram_bot"
      });

      const miniAppBtn = settings.includeMiniAppButton ? buildMiniAppButton(settings.miniAppUrl) : null;
      const resolvedMarkup: InlineKeyboardMarkup = { inline_keyboard: miniAppBtn ? [[miniAppBtn]] : [] };

      if (!result.ok) {
        await answerTelegramCallbackQuery(settings.botToken, cq.id, `⚠️ ${result.error}`, true);
        if (result.statusCode === 409 && chatId && cq.message?.message_id) {
          const originalText = cq.message.text || "Approval Request";
          await editTelegramMessageText(
            settings.botToken,
            chatId,
            cq.message.message_id,
            `${escapeHtml(originalText)}\n\nℹ️ <i>${escapeHtml(result.error)}</i>`,
            resolvedMarkup
          );
        }
        return json({ ok: true });
      }

      await answerTelegramCallbackQuery(
        settings.botToken,
        cq.id,
        decoded.action === "approved" ? "✅ Approved" : "❌ Rejected"
      );

      if (chatId && cq.message?.message_id) {
        const badge = decoded.action === "approved" ? "✅ <b>APPROVED</b>" : "❌ <b>REJECTED</b>";
        const actorWithRole = formatRequesterWithRole(authRes.actor.erpName, authRes.actor.erpRole);
        const actorTag = authRes.actor.telegramUsername
          ? `${actorWithRole} (@${authRes.actor.telegramUsername})`
          : actorWithRole;
        const baseText = cq.message.text ? escapeHtml(cq.message.text) : escapeHtml(result.title);

        await editTelegramMessageText(
          settings.botToken,
          chatId,
          cq.message.message_id,
          `${baseText}\n\n${badge} by <b>${escapeHtml(actorTag)}</b>`,
          resolvedMarkup
        );

        await syncTelegramApprovalCards({
          source: decoded.source,
          sourceId: decoded.sourceId,
          decision: decoded.action,
          actorName: actorTag,
          channelLabel: "Telegram",
          skipChatId: String(chatId),
          skipMessageId: cq.message.message_id
        });

        if (result.temporaryPassword) {
          await sendTelegramMessage(
            settings.botToken,
            chatId,
            `🔐 <b>Temporary Password Generated</b>\nFor <b>${escapeHtml(result.title)}</b>:\n<code>${escapeHtml(result.temporaryPassword)}</code>\n<i>Share privately with the user and advise changing after sign-in.</i>`
          );
        }
      }

      return json({ ok: true });
    }

    // 2. Handle Admin Bot Commands (/start, /pending, /myid, category filters)
    if (update.message?.chat?.id && update.message.from) {
      const chatId = update.message.chat.id;
      const cmd = commandCategory(update.message.text ?? "");

      if (cmd === "myid") {
        await sendTelegramMessage(
          settings.botToken,
          chatId,
          [
            `<b>🪪 Your Telegram Identity</b>`,
            `Chat ID: <code>${escapeHtml(String(chatId))}</code>`,
            `User ID: <code>${escapeHtml(String(update.message.from.id))}</code>`,
            `Username: ${update.message.from.username ? `@${escapeHtml(update.message.from.username)}` : "<i>None set</i>"}`
          ].join("\n")
        );
        return json({ ok: true });
      }

      const authRes = await authorizeTelegramErpAdmin({
        chatId,
        telegramUserId: update.message.from.id,
        telegramUsername: update.message.from.username
      });

      if (!authRes.ok) {
        await sendTelegramMessage(
          settings.botToken,
          chatId,
          [
            `⛔ Access restricted to authorized NarayanaOS Admins.`,
            `Reason: ${escapeHtml(authRes.error)}`,
            ``,
            `Your Chat ID: <code>${escapeHtml(String(chatId))}</code>`,
            `Your User ID: <code>${escapeHtml(String(update.message.from.id))}</code>`,
            update.message.from.username ? `Username: <code>@${escapeHtml(update.message.from.username)}</code>` : ""
          ]
            .filter(Boolean)
            .join("\n")
        );
        return json({ ok: true });
      }

      const pending = await listPendingTelegramApprovals(authRes.actor);

      if (cmd === "help") {
        const lines = [
          `<b>🛡️ NarayanaOS Admin Approvals</b>`,
          `Signed in as <b>${escapeHtml(authRes.actor.erpName)}</b> (<code>${escapeHtml(authRes.actor.erpRole)}</code>)`,
          `Pending requests: <b>${pending.length}</b>`,
          ``,
          `<b>Commands:</b>`,
          `/pending — Send actionable Approve/Reject cards for all pending items`,
          `/concessions — Pending fee concessions`,
          `/receipts — Pending receipt cancellations`,
          `/payroll — Pending payroll unlock requests`,
          `/passwords — Pending password override requests`,
          `/attendance — Pending attendance overrides`,
          `/leaves — Pending staff leave requests`,
          `/changes — Pending data edit/delete requests`,
          `/myid — Show your Telegram Chat & User ID`
        ];
        await sendTelegramMessage(settings.botToken, chatId, lines.join("\n"));
        return json({ ok: true });
      }

      const filtered = cmd === "all" ? pending : pending.filter((item) => item.category === cmd);
      if (filtered.length === 0) {
        await sendTelegramMessage(settings.botToken, chatId, `✨ No pending approval requests found for this queue.`);
        return json({ ok: true });
      }

      const cards = filtered.slice(0, 10);
      for (const item of cards) {
        const details: string[] = [];
        if (typeof item.amount === "number") details.push(`Amount: ₹${item.amount.toLocaleString("en-IN")}`);
        if (item.subtitle) details.push(item.subtitle);

        const payload = await buildApprovalCardPayload({
          source: item.source,
          sourceId: item.sourceId,
          category: item.category,
          title: item.title,
          requestedBy: item.requestedBy,
          description: item.description,
          details,
          miniAppUrl: settings.miniAppUrl,
          includeMiniAppButton: Boolean(settings.includeMiniAppButton)
        });
        const sent = await sendTelegramMessage(settings.botToken, chatId, payload.text, payload.replyMarkup);
        if (sent.ok && typeof sent.result?.message_id === "number") {
          await recordSentTelegramAlertMessages({
            source: item.source,
            sourceId: item.sourceId,
            entries: [{ chatId: String(chatId), messageId: sent.result.message_id, text: payload.text }]
          });
        }
      }

      if (filtered.length > 10) {
        await sendTelegramMessage(
          settings.botToken,
          chatId,
          `<i>Showing first 10 of ${filtered.length} pending requests. Tap Approve/Reject above and run /pending again for more.</i>`
        );
      }
    }

    return json({ ok: true });
  } catch (error) {
    console.error("[Telegram Webhook] Error:", error);
    return json({ ok: false, error: "Webhook handler error" }, { status: 500 });
  }
}
