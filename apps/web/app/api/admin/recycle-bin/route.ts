import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebaseAdmin";
import { json, requireRole, requireStrictAdmin, resolveRole } from "@/lib/apiUtils";
import { writeAuditLog } from "@/lib/auditLog";
import { recalculateStudentFeeSummary } from "@/lib/feeRecalculation";
import { markSummaryDirty } from "@/lib/markSummaryDirty";
import { getSchoolId } from "@/lib/schoolScope";
import {
  normalizeRecycleItems,
  summarizeRecycleBin,
  validateRestoreInput
} from "@/lib/recycleBinHelpers";
import { formatRequesterWithRole } from "@/lib/telegram/telegramFormatting";

export const dynamic = "force-dynamic";

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function serializeDocs(docs: FirebaseFirestore.QueryDocumentSnapshot[]): Array<Record<string, unknown>> {
  return docs.map((doc) => ({ id: doc.id, ...(doc.data() as Record<string, unknown>) }));
}

function matchesSchool(row: Record<string, unknown>, callerSchoolId: string): boolean {
  const rowSchool = text(row.schoolId ?? row.school_id ?? row.school);
  return !rowSchool || rowSchool === callerSchoolId;
}

// GET /api/admin/recycle-bin — list restorable financial/approval reversals and deletion audit records.
export async function GET(req: Request) {
  const token = await requireRole(req, ["super_admin", "admin"]);
  if (!token) {
    return json({ ok: false, error: "Admin access required" }, { status: 403 });
  }

  const schoolId = getSchoolId(token);
  const db = adminDb();

  let auditsSnap: FirebaseFirestore.QuerySnapshot;
  try {
    auditsSnap = await db.collection("audit_logs").orderBy("createdAt", "desc").limit(200).get();
  } catch {
    auditsSnap = await db.collection("audit_logs").limit(200).get();
  }

  const [cancelledPaySnap, rejectedExpSnap, rejectedConcSnap, rejectedAppSnap] = await Promise.all([
    db.collection("payments").where("status", "==", "cancelled").limit(150).get(),
    db.collection("expenses").where("status", "==", "rejected").limit(150).get(),
    db.collection("concessions").where("status", "==", "rejected").limit(150).get(),
    db.collection("approval_requests").where("status", "==", "rejected").limit(150).get()
  ]);

  const deletionAudits = serializeDocs(auditsSnap.docs).filter((doc) => {
    const action = text(doc.action).toLowerCase();
    return action.includes("deleted") || action.includes("cancelled") || action === "data.erased";
  });

  const decidedApprovals = serializeDocs(rejectedAppSnap.docs).filter((doc) => {
    const requestType = text(doc.requestType);
    return !["promotion", "new_user"].includes(requestType);
  });

  const items = normalizeRecycleItems({
    cancelledPayments: serializeDocs(cancelledPaySnap.docs),
    rejectedExpenses: serializeDocs(rejectedExpSnap.docs),
    rejectedConcessions: serializeDocs(rejectedConcSnap.docs),
    decidedApprovals,
    deletionAudits
  }).filter((item) => !item.schoolId || item.schoolId === schoolId);

  const summary = summarizeRecycleBin(items);
  return json({ ok: true, items, summary });
}

// POST /api/admin/recycle-bin — strict admin-only reversal/restore with mandatory audit reason.
export async function POST(req: Request) {
  const token = await requireStrictAdmin(req);
  if (!token) {
    return json({ ok: false, error: "Strict admin authentication required" }, { status: 403 });
  }

  const callerRole = (await resolveRole(token)) ?? token.role;
  if (callerRole !== "super_admin" && callerRole !== "admin") {
    return json({ ok: false, error: "Only Super Admin or Admin can restore records." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: "Invalid JSON payload" }, { status: 400 });
  }

  const validated = validateRestoreInput(body);
  if (!validated.ok) {
    return json({ ok: false, error: validated.error }, { status: 400 });
  }

  const { itemType, itemId, reason } = validated;
  const schoolId = getSchoolId(token);
  const actorLabel = formatRequesterWithRole(token.name || token.email || "Admin", callerRole);
  const nowIso = new Date().toISOString();
  const db = adminDb();

  if (itemType === "cancelled_payment") {
    const payRef = db.collection("payments").doc(itemId);
    const paySnap = await payRef.get();
    if (!paySnap.exists) return json({ ok: false, error: "Payment record not found" }, { status: 404 });
    const payment = (paySnap.data() ?? {}) as Record<string, unknown>;
    if (!matchesSchool(payment, schoolId)) return json({ ok: false, error: "Cross-school restore denied" }, { status: 403 });
    if (payment.status !== "cancelled") return json({ ok: false, error: "Payment is not in cancelled state" }, { status: 409 });

    await payRef.update({
      status: "completed",
      cancelledAt: FieldValue.delete(),
      cancelledBy: FieldValue.delete(),
      cancellationReason: FieldValue.delete(),
      restoredAt: nowIso,
      restoredBy: token.uid,
      restoredByName: actorLabel,
      restoreReason: reason
    });

    const receiptSnap = await db.collection("receipts").where("paymentId", "==", itemId).get().catch(() => null);
    if (receiptSnap && !receiptSnap.empty) {
      const batch = db.batch();
      receiptSnap.docs.forEach((doc) => {
        batch.set(
          doc.ref,
          { status: "issued", cancelledAt: FieldValue.delete(), restoredAt: nowIso },
          { merge: true }
        );
      });
      await batch.commit().catch(() => undefined);
    }

    const amountPaid = Number(payment.amountPaid || 0);
    if (amountPaid > 0) {
      const rawDate = payment.createdAt ?? payment.paymentDate ?? null;
      const paidAt =
        rawDate && typeof (rawDate as { toDate?: unknown }).toDate === "function"
          ? (rawDate as { toDate: () => Date }).toDate()
          : rawDate
            ? new Date(String(rawDate))
            : new Date();
      const paidTime = Number.isNaN(paidAt.getTime()) ? new Date() : paidAt;
      const monthKey = `${paidTime.getFullYear()}-${String(paidTime.getMonth() + 1).padStart(2, "0")}`;
      const branchId = String(payment.branchId || "default-branch");
      const yearId = String(payment.academicYearId || "default");
      await db.collection("financeSummaries").doc(`${branchId}_${yearId}_${monthKey}`).set(
        {
          branchId,
          academicYearId: yearId,
          month: monthKey,
          totalIncome: FieldValue.increment(amountPaid),
          totalReceipts: FieldValue.increment(1),
          updatedAt: new Date()
        },
        { merge: true }
      );
    }

    const studentId = text(payment.studentId);
    if (studentId) {
      await recalculateStudentFeeSummary(studentId, text(payment.academicYearId));
      await markSummaryDirty("recycle_restore");
    }

    await writeAuditLog({
      action: "recycle.restored",
      entityType: "payment",
      entityId: itemId,
      actorId: token.uid,
      actorRole: String(callerRole),
      reason,
      oldValues: { status: "cancelled" },
      newValues: { status: "completed", amountPaid }
    });

    return json({ ok: true, message: "Cancelled payment receipt restored and fee ledger recalculated." });
  }

  if (itemType === "rejected_expense") {
    const expRef = db.collection("expenses").doc(itemId);
    const expSnap = await expRef.get();
    if (!expSnap.exists) return json({ ok: false, error: "Expense record not found" }, { status: 404 });
    const expense = (expSnap.data() ?? {}) as Record<string, unknown>;
    if (!matchesSchool(expense, schoolId)) return json({ ok: false, error: "Cross-school restore denied" }, { status: 403 });
    if (expense.status !== "rejected") return json({ ok: false, error: "Expense is not in rejected state" }, { status: 409 });

    await expRef.update({
      status: "pending",
      reviewedBy: FieldValue.delete(),
      reviewedAt: FieldValue.delete(),
      restoredAt: nowIso,
      restoredBy: token.uid,
      restoreReason: reason
    });

    await writeAuditLog({
      action: "recycle.restored",
      entityType: "expense",
      entityId: itemId,
      actorId: token.uid,
      actorRole: String(callerRole),
      reason,
      oldValues: { status: "rejected" },
      newValues: { status: "pending" }
    });

    return json({ ok: true, message: "Rejected expense moved back to Pending Approval." });
  }

  if (itemType === "rejected_concession") {
    const concRef = db.collection("concessions").doc(itemId);
    const concSnap = await concRef.get();
    if (!concSnap.exists) return json({ ok: false, error: "Concession record not found" }, { status: 404 });
    const concession = (concSnap.data() ?? {}) as Record<string, unknown>;
    if (!matchesSchool(concession, schoolId)) return json({ ok: false, error: "Cross-school restore denied" }, { status: 403 });
    if (concession.status !== "rejected") return json({ ok: false, error: "Concession is not in rejected state" }, { status: 409 });

    await concRef.update({
      status: "pending",
      reviewedBy: FieldValue.delete(),
      reviewedAt: FieldValue.delete(),
      restoredAt: nowIso,
      restoredBy: token.uid,
      restoreReason: reason
    });

    await writeAuditLog({
      action: "recycle.restored",
      entityType: "concession",
      entityId: itemId,
      actorId: token.uid,
      actorRole: String(callerRole),
      reason,
      oldValues: { status: "rejected" },
      newValues: { status: "pending" }
    });

    return json({ ok: true, message: "Rejected concession moved back to Pending Approval." });
  }

  // decided_approval (safely re-opening mistakenly rejected approval requests only)
  const appRef = db.collection("approval_requests").doc(itemId);
  const appSnap = await appRef.get();
  if (!appSnap.exists) return json({ ok: false, error: "Approval request not found" }, { status: 404 });
  const appData = (appSnap.data() ?? {}) as Record<string, unknown>;
  if (!matchesSchool(appData, schoolId)) return json({ ok: false, error: "Cross-school restore denied" }, { status: 403 });
  if (appData.status !== "rejected") {
    return json({ ok: false, error: "Only mistakenly rejected approval requests can be reopened." }, { status: 409 });
  }
  const requestType = text(appData.requestType);
  if (["promotion", "new_user"].includes(requestType)) {
    return json({ ok: false, error: "Promotions and user-account approvals cannot be reopened here." }, { status: 400 });
  }

  await appRef.update({
    status: "pending",
    reviewedBy: FieldValue.delete(),
    reviewedByName: FieldValue.delete(),
    reviewedAt: FieldValue.delete(),
    reviewNotes: FieldValue.delete(),
    reopenedAt: nowIso,
    reopenedBy: token.uid,
    reopenReason: reason
  });

  if (requestType === "receipt_cancel" && text(appData.entityId)) {
    const payRef = db.collection("payments").doc(text(appData.entityId));
    const paySnap = await payRef.get();
    if (paySnap.exists && paySnap.data()?.status === "completed") {
      await payRef.update({ status: "cancellation_requested", cancellationReason: reason });
    }
  }

  await writeAuditLog({
    action: "recycle.restored",
    entityType: "approval_request",
    entityId: itemId,
    actorId: token.uid,
    actorRole: String(callerRole),
    reason,
    oldValues: { status: "rejected", requestType },
    newValues: { status: "pending" }
  });

  return json({ ok: true, message: "Approval request reopened to Pending." });
}
