import { adminDb } from "@/lib/firebaseAdmin";
import { requirePermission, resolveRole, json } from "@/lib/apiUtils";
import { createApprovalRequest } from "@/lib/approvalEngine";
import { writeAuditLog } from "@/lib/auditLog";
import { formatRequesterWithRole } from "@/lib/telegram/telegramFormatting";
import { notifyManagementUpdate } from "@/lib/push/sendPush";

// POST /api/admin/finance/receipt/[paymentId]/cancel
// Creates an approval request to cancel a receipt.
// On approval (handled separately), the receipt status is updated and student balance reversed.
export async function POST(req: Request, { params }: { params: { paymentId: string } }) {
  const token = await requirePermission(req, "fees.create");
  if (!token) return json({ ok: false, error: "Access denied" }, { status: 403 });

  try {
    const { reason } = await req.json();
    if (!reason || typeof reason !== "string" || !reason.trim()) {
      return json({ ok: false, error: "Cancellation reason is required" }, { status: 400 });
    }

    const db = adminDb();
    const paySnap = await db.collection("payments").doc(params.paymentId).get();
    if (!paySnap.exists) {
      return json({ ok: false, error: "Payment not found" }, { status: 404 });
    }

    const payment = paySnap.data() as Record<string, unknown>;
    if (payment.status === "cancelled") {
      return json({ ok: false, error: "Payment is already cancelled" }, { status: 400 });
    }
    if (payment.status === "cancellation_requested") {
      return json({ ok: false, error: "A cancellation request is already pending approval for this receipt." }, { status: 409 });
    }

    const role = (await resolveRole(token)) ?? token.role ?? "admin";
    const requesterLabel = formatRequesterWithRole(token.name || token.email || "Staff", role);

    let receiptNumber = typeof payment.receiptNumber === "string" ? payment.receiptNumber.trim() : "";
    if (!receiptNumber) {
      const receiptSnap = await db
        .collection("receipts")
        .where("paymentId", "==", params.paymentId)
        .limit(1)
        .get()
        .catch(() => null);
      const rData = receiptSnap?.docs[0]?.data() as Record<string, unknown> | undefined;
      receiptNumber = String(rData?.receiptNo ?? rData?.receiptNumber ?? "").trim();
    }

    let studentName = typeof payment.studentName === "string" ? payment.studentName.trim() : "";
    let className = String(payment.classId ?? payment.class ?? "").trim();
    const studentId = typeof payment.studentId === "string" ? payment.studentId.trim() : "";
    if ((!studentName || !className) && studentId) {
      const stuSnap = await db.collection("students").doc(studentId).get().catch(() => null);
      const stu = (stuSnap?.data() ?? {}) as Record<string, unknown>;
      if (!studentName) studentName = String(stu.studentName ?? stu.name ?? "").trim();
      if (!className) className = String(stu.class ?? stu.className ?? "").trim();
    }

    const studentLabel = studentName
      ? `${studentName}${className ? ` (Class ${className})` : ""}`
      : "Student Fee Payment";
    const approvalTitle = receiptNumber
      ? `Cancel Receipt #${receiptNumber} — ${studentLabel}`
      : `Cancel Fee Receipt — ${studentLabel}`;

    // Store cancellation reason on payment
    await db.collection("payments").doc(params.paymentId).update({
      cancellationReason: reason.trim(),
      cancellationRequestedBy: token.uid,
      cancellationRequestedByName: requesterLabel,
      cancellationRequestedAt: new Date().toISOString(),
      status: "cancellation_requested",
    });

    // Create approval request
    const approvalId = await createApprovalRequest({
      requestType: "receipt_cancel",
      entityType: "payment",
      entityId: params.paymentId,
      title: approvalTitle,
      description: reason.trim(),
      requestedBy: token.uid,
      requestedByName: token.name || token.email || "Staff",
      requestedByRole: role,
      payload: {
        paymentId: params.paymentId,
        receiptNumber: receiptNumber || undefined,
        amount: payment.amountPaid,
        studentId: payment.studentId,
        studentName: studentName || undefined,
        reason: reason.trim(),
      },
    });

    await writeAuditLog({
      action: "receipt.cancelled",
      entityType: "payment",
      entityId: params.paymentId,
      actorId: token.uid,
      actorRole: role,
      oldValues: { status: payment.status },
      newValues: { status: "cancellation_requested", cancellationReason: reason.trim() },
      reason: reason.trim(),
      approvalId,
    });

    await notifyManagementUpdate({
      title: "Receipt cancellation requested",
      body: approvalTitle,
      category: "approval",
      soundType: "update",
      routeSuffix: "/approvals"
    });

    return json({
      ok: true,
      approvalId,
      message: "Cancellation request submitted for approval.",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to process cancellation request";
    return json({ ok: false, error: message }, { status: 500 });
  }
}

