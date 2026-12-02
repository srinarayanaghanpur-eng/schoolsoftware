import { json } from "@/lib/apiUtils";
import { writeAuditLog } from "@/lib/auditLog";
import { verifyTelegramWebhookSecret } from "@/lib/telegram/telegramAuth";
import { authorizeTelegramErpAdmin, decideTelegramApproval, listPendingTelegramApprovals } from "@/lib/telegram/telegramApprovals";
import {
  answerTelegramCallbackQuery,
  buildMiniAppButton,
  decodeCallbackData,
  editTelegramMessageText,
  sendTelegramMessage,
  type InlineKeyboardMarkup
} from "@/lib/telegram/telegramBot";
import { getTelegramSettings } from "@/lib/telegram/telegramSettings";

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

    // 1. Handle Inline Approve / Reject button taps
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

      const result = await decideTelegramApproval({
        source: decoded.source,
        sourceId: decoded.sourceId,
        decision: decoded.action,
        actor: authRes.actor,
        channel: "telegram_bot"
      });

      if (!result.ok) {
        await answerTelegramCallbackQuery(settings.botToken, cq.id, `⚠️ ${result.error}`, true);
        if (result.statusCode === 409 && chatId && cq.message?.message_id) {
          const miniAppBtn = buildMiniAppButton(settings.miniAppUrl);
          const originalText = cq.message.text || decoded.sourceId;
          await editTelegramMessageText(
            settings.botToken,
            chatId,
            cq.message.message_id,
            `${escapeHtml(originalText)}\n\nℹ️ <i>${escapeHtml(result.error)}</i>`,
            miniAppBtn ? { inline_keyboard: [[miniAppBtn]] } : { inline_keyboard: [] }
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
        const actorTag = authRes.actor.telegramUsername
          ? `${authRes.actor.erpName} (@${authRes.actor.telegramUsername})`
          : authRes.actor.erpName;
        const miniAppBtn = buildMiniAppButton(settings.miniAppUrl);
        const replyMarkup: InlineKeyboardMarkup = { inline_keyboard: miniAppBtn ? [[miniAppBtn]] : [] };
        const baseText = cq.message.text ? escapeHtml(cq.message.text) : escapeHtml(result.title);

        await editTelegramMessageText(
          settings.botToken,
          chatId,
          cq.message.message_id,
          `${baseText}\n\n${badge} by <b>${escapeHtml(actorTag)}</b>`,
          replyMarkup
        );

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

    // 2. Handle Admin Bot Commands (/start, /pending, /help)
    if (update.message?.chat?.id && update.message.from) {
      const chatId = update.message.chat.id;
      const authRes = await authorizeTelegramErpAdmin({
        chatId,
        telegramUserId: update.message.from.id,
        telegramUsername: update.message.from.username
      });

      if (!authRes.ok) {
        await sendTelegramMessage(
          settings.botToken,
          chatId,
          `⛔ Access restricted to authorized NarayanaOS Admins.\nReason: ${escapeHtml(authRes.error)}`
        );
        return json({ ok: true });
      }

      const pending = await listPendingTelegramApprovals(authRes.actor);
      const miniAppBtn = buildMiniAppButton(settings.miniAppUrl);
      const replyMarkup: InlineKeyboardMarkup | undefined = miniAppBtn
        ? { inline_keyboard: [[miniAppBtn]] }
        : undefined;

      const topLines = pending.slice(0, 5).map((item, idx) => `${idx + 1}. <b>${escapeHtml(item.title)}</b> (${escapeHtml(item.requestedBy)})`);
      const text = [
        `<b>🛡️ NarayanaOS Admin Approvals</b>`,
        `Signed in as <b>${escapeHtml(authRes.actor.erpName)}</b> (<code>${escapeHtml(authRes.actor.erpRole)}</code>)`,
        `Pending requests: <b>${pending.length}</b>`,
        ...(topLines.length > 0 ? ["", ...topLines] : ["", "✨ All caught up — no pending admin approvals."])
      ].join("\n");

      await sendTelegramMessage(settings.botToken, chatId, text, replyMarkup);
    }

    return json({ ok: true });
  } catch (error) {
    console.error("[Telegram Webhook] Error:", error);
    return json({ ok: false, error: "Webhook handler error" }, { status: 500 });
  }
}
