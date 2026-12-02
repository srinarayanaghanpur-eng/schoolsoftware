import { json } from "@/lib/apiUtils";
import { verifyTelegramInitData } from "@/lib/telegram/telegramAuth";
import { authorizeTelegramErpAdmin, listPendingTelegramApprovals } from "@/lib/telegram/telegramApprovals";
import { getTelegramSettings } from "@/lib/telegram/telegramSettings";

async function authenticateAndLoad(initData: string) {
  const settings = await getTelegramSettings();
  if (!settings.enabled) {
    return json({ ok: false, error: "Telegram admin approvals are disabled in Settings." }, { status: 403 });
  }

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

  const approvals = await listPendingTelegramApprovals(authRes.actor);
  return json({
    ok: true,
    admin: {
      uid: authRes.actor.erpUid,
      name: authRes.actor.erpName,
      role: authRes.actor.erpRole,
      telegramUsername: authRes.actor.telegramUsername,
      telegramUserId: authRes.actor.telegramUserId
    },
    approvals
  });
}

export async function GET(req: Request) {
  const initData = req.headers.get("x-telegram-init-data") ?? "";
  return authenticateAndLoad(initData);
}

export async function POST(req: Request) {
  const headerInitData = req.headers.get("x-telegram-init-data") ?? "";
  if (headerInitData) return authenticateAndLoad(headerInitData);
  const body = (await req.json().catch(() => ({}))) as { initData?: string };
  return authenticateAndLoad(body.initData ?? "");
}
