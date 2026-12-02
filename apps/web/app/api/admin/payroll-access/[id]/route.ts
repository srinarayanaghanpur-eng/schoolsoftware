import { json } from "@/lib/apiUtils";
import { verifyBearerToken } from "@/lib/firebaseAdmin";
import { decidePayrollAccessRequest, resolvePayrollRole } from "@/lib/payrollAccess";
import { syncTelegramApprovalCards } from "@/lib/telegram/telegramBot";

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const token = await verifyBearerToken(req);
  const role = await resolvePayrollRole(token);
  if (!token || role !== "super_admin") {
    return json({ ok: false, error: "Admin access required" }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const action = body?.action === "approve" ? "approve" : body?.action === "reject" ? "reject" : "";
  if (!action) {
    return json({ ok: false, error: "Action must be approve or reject" }, { status: 400 });
  }

  const result = await decidePayrollAccessRequest({
    requestId: params.id,
    action,
    actorUid: token.uid,
    actorRole: role,
    adminNote: typeof body.adminNote === "string" ? body.adminNote : ""
  });

  if (!result.ok) {
    return json({ ok: false, error: result.error }, { status: result.statusCode });
  }

  await syncTelegramApprovalCards({
    source: "payroll_access",
    sourceId: params.id,
    decision: action === "approve" ? "approved" : "rejected",
    actorName: String(token.name || token.email || token.uid),
    channelLabel: "Web / Desktop ERP"
  });

  return json({ ok: true, id: params.id, status: result.status });
}
