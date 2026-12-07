import { isValidRole, type Role } from "@sri-narayana/shared";
import { json, requireAdminOrPrincipal, resolveRole } from "@/lib/apiUtils";
import { decideTelegramApproval } from "@/lib/telegram/telegramApprovals";
import { syncTelegramApprovalCards } from "@/lib/telegram/telegramBot";
import { formatRequesterWithRole } from "@/lib/telegram/telegramFormatting";
import type { TelegramApprovalSource } from "@/lib/telegram/telegramTypes";
import { notifyManagementUpdate } from "@/lib/push/sendPush";

const VALID_SOURCES = new Set<TelegramApprovalSource>([
  "approval",
  "concession",
  "payroll_access",
  "password_reset",
  "leave_request",
  "change_request"
]);

export async function POST(req: Request) {
  try {
    const token = await requireAdminOrPrincipal(req);
    if (!token) {
      return json({ ok: false, error: "Admin access required" }, { status: 403 });
    }

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const source = String(body.source ?? "") as TelegramApprovalSource;
    const sourceId = String(body.sourceId ?? "").trim();
    const decision = body.decision === "approved" ? "approved" : body.decision === "rejected" ? "rejected" : null;
    const notes = typeof body.notes === "string" ? body.notes.slice(0, 500) : "";

    if (!VALID_SOURCES.has(source) || !sourceId || !decision) {
      return json({ ok: false, error: "Invalid approval source, id, or decision" }, { status: 400 });
    }

    const roleRaw = await resolveRole(token);
    const erpRole: Role = isValidRole(roleRaw) ? roleRaw : "admin";
    const actorName = String(token.name || token.email || token.uid);

    const outcome = await decideTelegramApproval({
      source,
      sourceId,
      decision,
      channel: "web",
      notes,
      actor: {
        erpUid: token.uid,
        erpRole,
        erpName: actorName,
        telegramUserId: "",
        telegramUsername: ""
      }
    });

    if (!outcome.ok) {
      return json({ ok: false, error: outcome.error }, { status: outcome.statusCode });
    }

    await syncTelegramApprovalCards({
      source,
      sourceId,
      decision,
      actorName: formatRequesterWithRole(actorName, erpRole),
      channelLabel: "Web / Desktop ERP"
    });

    if (source !== "leave_request") {
      await notifyManagementUpdate({
        title: `Approval ${decision === "approved" ? "Approved" : "Rejected"}`,
        body: outcome.title || outcome.message,
        category: "approval",
        soundType: "update",
        routeSuffix: "/approvals"
      });
    }

    return json({
      ok: true,
      message: outcome.message,
      title: outcome.title,
      temporaryPassword: outcome.temporaryPassword
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Unable to process decision";
    return json({ ok: false, error: msg }, { status: 400 });
  }
}
