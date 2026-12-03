import { writeAuditLog } from "@/lib/auditLog";
import { getTelegramSettings } from "@/lib/telegram/telegramSettings";
import { sendTelegramMessage } from "@/lib/telegram/telegramBot";

export type SecurityAlertSeverity = "info" | "medium" | "high" | "critical";

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

/**
 * Records a signed security audit event and, for high/critical severity,
 * dispatches an immediate Telegram notification to configured admin chats.
 * Never throws so security alerting cannot break primary operations.
 */
export async function sendSecurityAlert(params: {
  event: string;
  severity: SecurityAlertSeverity;
  actorId: string;
  actorRole: string;
  entityType?: string;
  entityId?: string;
  ipAddress?: string;
  summary: string;
  details?: Record<string, unknown>;
}): Promise<void> {
  try {
    await writeAuditLog({
      action: params.event,
      entityType: params.entityType ?? "security",
      entityId: params.entityId ?? params.actorId,
      actorId: params.actorId,
      actorRole: params.actorRole,
      ipAddress: params.ipAddress,
      reason: params.summary,
      newValues: {
        severity: params.severity,
        ...(params.details ?? {})
      },
      source: "security-monitor"
    });
  } catch {
    // Non-blocking audit persistence
  }

  if (params.severity !== "high" && params.severity !== "critical") {
    return;
  }

  try {
    const settings = await getTelegramSettings();
    if (!settings.enabled || !settings.botToken || settings.adminChatIds.length === 0) {
      return;
    }
    const badge = params.severity === "critical" ? "🚨 CRITICAL SECURITY ALERT" : "🛡️ Security Alert";
    const lines = [
      `<b>${badge}</b>`,
      `<b>Event:</b> ${escapeHtml(params.event)}`,
      `<b>Summary:</b> ${escapeHtml(params.summary)}`,
      `<b>Actor:</b> ${escapeHtml(params.actorId)} (${escapeHtml(params.actorRole)})`
    ];
    if (params.ipAddress) lines.push(`<b>IP:</b> ${escapeHtml(params.ipAddress)}`);
    const message = lines.join("\n");
    await Promise.all(
      settings.adminChatIds.map((chatId) =>
        sendTelegramMessage(settings.botToken, chatId, message).catch(() => undefined)
      )
    );
  } catch {
    // Non-blocking Telegram alert
  }
}
