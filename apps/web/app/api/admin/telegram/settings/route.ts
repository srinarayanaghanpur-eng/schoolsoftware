import { adminDb } from "@/lib/firebaseAdmin";
import { json, requireAnyPermission, requirePermission } from "@/lib/apiUtils";
import { writeAuditLog } from "@/lib/auditLog";
import { checkRateLimit } from "@/lib/quota/rateLimiter";
import {
  buildMiniAppButton,
  fetchTelegramWebhookInfo,
  registerTelegramWebhook,
  sendTelegramMessage,
  type InlineKeyboardMarkup
} from "@/lib/telegram/telegramBot";
import {
  defaultTelegramMiniAppUrl,
  getTelegramSettings,
  recordTelegramAlertStatus,
  saveTelegramSettings,
  toPublicTelegramSettings
} from "@/lib/telegram/telegramSettings";

const ELIGIBLE_ADMIN_ROLES = new Set(["super_admin", "admin", "principal"]);

export async function GET(req: Request) {
  try {
    const token = await requireAnyPermission(req, ["settings.view", "settings.edit"]);
    if (!token) return json({ ok: false, error: "Access denied" }, { status: 403 });

    const [settings, usersSnap] = await Promise.all([
      getTelegramSettings(),
      adminDb().collection("users").limit(200).get().catch(() => null)
    ]);

    const adminUsers = (usersSnap?.docs ?? [])
      .map((doc) => {
        const d = doc.data() as Record<string, unknown>;
        return {
          uid: doc.id,
          name: String(d.displayName || d.email || d.employeeId || doc.id),
          role: String(d.role ?? ""),
          email: String(d.email ?? d.internalEmail ?? ""),
          status: String(d.status ?? "active")
        };
      })
      .filter((u) => ELIGIBLE_ADMIN_ROLES.has(u.role) && u.status === "active")
      .sort((a, b) => a.name.localeCompare(b.name));

    const publicSettings = toPublicTelegramSettings(settings);
    const baseUrl = publicSettings.miniAppUrl || defaultTelegramMiniAppUrl();

    return json({
      ok: true,
      settings: publicSettings,
      adminUsers,
      endpoints: {
        webhookUrl: `${baseUrl}/api/telegram/webhook`,
        miniAppUrl: `${baseUrl}/telegram/approvals`
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load Telegram settings";
    return json({ ok: false, error: message }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const token = await requirePermission(req, "settings.edit");
    if (!token) return json({ ok: false, error: "Settings edit permission required" }, { status: 403 });

    const limit = await checkRateLimit({ key: `tg_settings_save:${token.uid}`, maxRequests: 30, windowMinutes: 1 });
    if (!limit.allowed) return json({ ok: false, error: "Too many requests" }, { status: 429 });

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const saved = await saveTelegramSettings(
      {
        enabled: typeof body.enabled === "boolean" ? body.enabled : undefined,
        botToken: typeof body.botToken === "string" ? body.botToken : undefined,
        botUsername: typeof body.botUsername === "string" ? body.botUsername : undefined,
        webhookSecret: typeof body.webhookSecret === "string" ? body.webhookSecret : undefined,
        miniAppUrl: typeof body.miniAppUrl === "string" ? body.miniAppUrl : undefined,
        includeMiniAppButton: typeof body.includeMiniAppButton === "boolean" ? body.includeMiniAppButton : undefined,
        adminChatIds: body.adminChatIds,
        usernameMappings: body.usernameMappings,
        alerts: typeof body.alerts === "object" && body.alerts ? (body.alerts as Record<string, boolean>) : undefined,
        clearBotToken: body.clearBotToken === true
      },
      token.uid
    );

    await writeAuditLog({
      action: "settings.updated",
      entityType: "telegram_admin_settings",
      entityId: "default",
      actorId: token.uid,
      actorRole: String(token.role ?? "admin"),
      newValues: {
        enabled: saved.enabled,
        adminChatCount: saved.adminChatIds.length,
        mappingCount: saved.usernameMappings.length,
        alerts: saved.alerts,
        miniAppUrl: saved.miniAppUrl
      }
    });

    const publicSettings = toPublicTelegramSettings(saved);
    return json({
      ok: true,
      settings: publicSettings,
      endpoints: {
        webhookUrl: `${publicSettings.miniAppUrl}/api/telegram/webhook`,
        miniAppUrl: `${publicSettings.miniAppUrl}/telegram/approvals`
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to save Telegram settings";
    return json({ ok: false, error: message }, { status: 400 });
  }
}

export async function POST(req: Request) {
  try {
    const token = await requirePermission(req, "settings.edit");
    if (!token) return json({ ok: false, error: "Settings edit permission required" }, { status: 403 });

    const body = (await req.json().catch(() => ({}))) as { action?: string };
    const settings = await getTelegramSettings();
    if (!settings.botToken) {
      return json({ ok: false, error: "Save a Telegram Bot Token first." }, { status: 400 });
    }

    if (body.action === "webhook_info") {
      const info = await fetchTelegramWebhookInfo(settings.botToken);
      if (!info.ok) {
        return json({ ok: false, error: info.description || "Telegram getWebhookInfo failed" }, { status: 502 });
      }
      return json({ ok: true, webhookInfo: info.result });
    }

    if (body.action === "register_webhook") {
      const baseUrl = (settings.miniAppUrl || defaultTelegramMiniAppUrl()).replace(/\/+$/, "");
      if (!baseUrl.startsWith("https://")) {
        return json(
          { ok: false, error: "Webhook registration requires a public HTTPS URL (e.g. https://snhssoftware.vercel.app)." },
          { status: 400 }
        );
      }
      const webhookUrl = `${baseUrl}/api/telegram/webhook`;
      const updated = settings.webhookSecret
        ? settings
        : await saveTelegramSettings({ enabled: settings.enabled }, token.uid);

      const res = await registerTelegramWebhook(updated.botToken, webhookUrl, updated.webhookSecret);
      if (!res.ok) {
        return json({ ok: false, error: res.description || "Failed to register webhook with Telegram" }, { status: 502 });
      }
      await writeAuditLog({
        action: "settings.updated",
        entityType: "telegram_webhook",
        entityId: "default",
        actorId: token.uid,
        actorRole: String(token.role ?? "admin"),
        newValues: { webhookUrl }
      });
      return json({ ok: true, webhookUrl, message: "Telegram webhook registered successfully." });
    }

    if (body.action === "test_alert") {
      if (settings.adminChatIds.length === 0) {
        return json({ ok: false, error: "Add at least one Authorized Admin Telegram Chat ID first." }, { status: 400 });
      }
      const miniAppBtn = settings.includeMiniAppButton ? buildMiniAppButton(settings.miniAppUrl) : null;
      const replyMarkup: InlineKeyboardMarkup | undefined = miniAppBtn
        ? { inline_keyboard: [[miniAppBtn]] }
        : undefined;
      const text = [
        "<b>✅ NarayanaOS Telegram Admin Alerts Connected</b>",
        "Instant approval cards with <b>Approve / Reject</b> buttons will be sent here for:",
        "• Fee Concessions\n• Receipt Cancellations\n• Payroll Unlock\n• Password Override\n• Attendance Override",
        "Send <code>/pending</code> anytime to inspect pending requests right in chat."
      ].join("\n\n");

      const deliveries = await Promise.all(
        settings.adminChatIds.map(async (chatId) => ({
          chatId,
          result: await sendTelegramMessage(settings.botToken, chatId, text, replyMarkup)
        }))
      );
      const sentCount = deliveries.filter((d) => d.result.ok).length;
      const firstErr = deliveries.find((d) => !d.result.ok)?.result.description || "";
      await recordTelegramAlertStatus({
        status: sentCount > 0 ? "sent" : "failed",
        title: "Test Alert",
        error: sentCount > 0 ? "" : firstErr || "Telegram rejected the test message"
      });
      if (sentCount === 0) {
        return json({ ok: false, error: firstErr || "Telegram rejected the message" }, { status: 502 });
      }
      return json({
        ok: true,
        sentCount,
        totalChats: deliveries.length,
        message: `Test alert sent to ${sentCount}/${deliveries.length} authorized admin chat(s).`
      });
    }

    return json({ ok: false, error: "Unsupported action" }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Telegram action failed";
    return json({ ok: false, error: message }, { status: 500 });
  }
}
