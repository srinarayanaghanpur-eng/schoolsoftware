import { json } from "@/lib/apiUtils";
import { verifyTelegramInitData } from "@/lib/telegram/telegramAuth";
import { authorizeTelegramErpAdmin, decideTelegramApproval } from "@/lib/telegram/telegramApprovals";
import { syncTelegramApprovalCards } from "@/lib/telegram/telegramBot";
import { formatRequesterWithRole } from "@/lib/telegram/telegramFormatting";
import { getTelegramSettings } from "@/lib/telegram/telegramSettings";
import type { TelegramApprovalSource } from "@/lib/telegram/telegramTypes";

const ALLOWED_SOURCES = new Set<TelegramApprovalSource>([
  "approval",
  "concession",
  "payroll_access",
  "password_reset",
  "leave_request",
  "change_request"
]);

export async function POST(req: Request) {
  try {
    const settings = await getTelegramSettings();
    if (!settings.enabled) {
      return json({ ok: false, error: "Telegram admin approvals are disabled." }, { status: 403 });
    }

    const body = (await req.json().catch(() => ({}))) as {
      initData?: string;
      source?: string;
      sourceId?: string;
      decision?: string;
      notes?: string;
      tempPassword?: string;
    };

    const initData = req.headers.get("x-telegram-init-data") || body.initData || "";
    const verified = verifyTelegramInitData(initData, settings.botToken);
    if (!verified.ok) {
      return json({ ok: false, error: verified.error }, { status: 401 });
    }

    const authRes = await authorizeTelegramErpAdmin({
      telegramUserId: verified.user.id,
      telegramUsername: verified.user.username
    });
    if (!authRes.ok) {
      return json({ ok: false, error: authRes.error }, { status: authRes.statusCode });
    }

    const source = body.source as TelegramApprovalSource;
    const sourceId = String(body.sourceId ?? "").trim();
    const decision = body.decision === "approved" ? "approved" : body.decision === "rejected" ? "rejected" : null;

    if (!ALLOWED_SOURCES.has(source) || !sourceId || !decision) {
      return json({ ok: false, error: "Invalid approval decision payload." }, { status: 400 });
    }

    const result = await decideTelegramApproval({
      source,
      sourceId,
      decision,
      actor: authRes.actor,
      channel: "telegram_mini_app",
      notes: typeof body.notes === "string" ? body.notes : "",
      tempPassword: typeof body.tempPassword === "string" ? body.tempPassword : undefined
    });

    if (!result.ok) {
      return json({ ok: false, error: result.error }, { status: result.statusCode });
    }

    await syncTelegramApprovalCards({
      source,
      sourceId,
      decision,
      actorName: formatRequesterWithRole(authRes.actor.erpName, authRes.actor.erpRole),
      channelLabel: "Telegram Mini App"
    });

    return json({
      ok: true,
      title: result.title,
      message: result.message,
      ...(result.temporaryPassword ? { temporaryPassword: result.temporaryPassword } : {})
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to submit approval decision";
    return json({ ok: false, error: message }, { status: 500 });
  }
}
