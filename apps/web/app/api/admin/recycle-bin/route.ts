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
import { formatApprovalRequestTitle, formatRequesterWithRole, looksLikeRawId } from "@/lib/telegram/telegramFormatting";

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

  const cancelledPaymentsRaw = serializeDocs(cancelledPaySnap.docs);
  const rejectedExpensesRaw = serializeDocs(rejectedExpSnap.docs);
  const rejectedConcessionsRaw = serializeDocs(rejectedConcSnap.docs);

  // Batch-resolve actor UIDs to "Name (Role)" so raw Firebase UIDs never leak to UI rows.
  const actorUids = new Set<string>();
  const collectActor = (row: Record<string, unknown>) => {
    for (const key of ["actorId", "cancelledBy", "reviewedBy", "rejectedBy", "requestedBy"]) {
      const val = text(row[key]);
      if (val && looksLikeRawId(val)) actorUids.add(val);
    }
  };
  [...cancelledPaymentsRaw, ...rejectedExpensesRaw, ...rejectedConcessionsRaw, ...decidedApprovals, ...deletionAudits].forEach(collectActor);

  const actorMap = new Map<string, string>();
  const uidList = Array.from(actorUids).slice(0, 60);
  if (uidList.length > 0) {
    try {
      const refs = uidList.map((uid) => db.collection("users").doc(uid));
      const userSnaps = await db.getAll(...refs);
      userSnaps.forEach((snap) => {
        if (!snap.exists) return;
        const u = (snap.data() ?? {}) as Record<string, unknown>;
        const name = text(u.displayName) || text(u.fullName) || text(u.name) || text(u.employeeId);
        const role = text(u.role);
        if (name) {
          actorMap.set(snap.id, formatRequesterWithRole(name, role || undefined));
        }
      });
    } catch {
      // Non-fatal fallback: unresolved raw IDs are still masked below.
    }
  }

  const resolveActor = (row: Record<string, unknown>, ...keys: string[]) => {
    for (const k of keys) {
      const v = text(row[k]);
      if (!v) continue;
      if (actorMap.has(v)) return actorMap.get(v)!;
      if (!looksLikeRawId(v)) return v;
    }
    return "Admin";
  };

  const cancelledPayments = cancelledPaymentsRaw.map((d) => ({
    ...d,
    displayTitle: text(d.receiptNumber)
      ? `Receipt #${text(d.receiptNumber)}${text(d.studentName) ? ` — ${text(d.studentName)}` : ""}`
      : text(d.studentName)
        ? `Fee Receipt — ${text(d.studentName)}`
        : "Cancelled Fee Receipt",
    displaySubtitle: [text(d.paymentType) || "Fee Payment", text(d.paymentMethod)].filter(Boolean).join(" · "),
    actorName: resolveActor(d, "cancelledByName", "cancelledBy", "updatedBy", "requestedBy")
  }));

  const rejectedExpenses = rejectedExpensesRaw.map((d) => ({
    ...d,
    displayTitle: text(d.description) || text(d.category) || "Rejected Expense",
    displaySubtitle: [text(d.category), text(d.vendorName)].filter(Boolean).join(" · ") || "Expense Entry",
    actorName: resolveActor(d, "reviewedByName", "reviewedBy", "rejectedBy", "submittedBy")
  }));

  const rejectedConcessions = rejectedConcessionsRaw.map((d) => ({
    ...d,
    displayTitle: `Fee Concession — ${text(d.studentName) || "Student"}`,
    displaySubtitle: [
      text(d.concessionType) || "Concession",
      d.class ? `Class ${text(d.class)}` : "",
      d.concessionPercent ? `${String(d.concessionPercent)}%` : ""
    ]
      .filter(Boolean)
      .join(" · "),
    actorName: resolveActor(d, "reviewedByName", "reviewedBy", "requestedByName", "requestedBy")
  }));

  const formattedApprovals = decidedApprovals.map((d) => {
    const payload = (d.payload && typeof d.payload === "object" ? d.payload : {}) as Record<string, unknown>;
    const reqType = text(d.requestType) || "approval";
    return {
      ...d,
      displayTitle: formatApprovalRequestTitle(d.title, reqType, payload),
      displaySubtitle: reqType.replaceAll("_", " "),
      actorName: resolveActor(d, "reviewedByName", "reviewedBy", "requestedByName", "requestedBy")
    };
  });

  const formattedAudits = deletionAudits.map((d) => {
    const oldVals = (d.oldValues && typeof d.oldValues === "object" ? d.oldValues : {}) as Record<string, unknown>;
    const newVals = (d.newValues && typeof d.newValues === "object" ? d.newValues : {}) as Record<string, unknown>;
    const entityName =
      text(oldVals.studentName) ||
      text(oldVals.fullName) ||
      text(oldVals.name) ||
      text(oldVals.description) ||
      (text(oldVals.receiptNumber) ? `Receipt #${text(oldVals.receiptNumber)}` : "") ||
      (text(newVals.receiptNumber) ? `Receipt #${text(newVals.receiptNumber)}` : "");
    const actionLabel = (text(d.action) || "audit.record").replaceAll(".", " ").replace(/\b\w/g, (m) => m.toUpperCase());
    return {
      ...d,
      displayTitle: entityName ? `${actionLabel} — ${entityName}` : actionLabel,
      displaySubtitle: text(d.entityType) || "audit record",
      actorName: resolveActor(d, "actorName", "actorId")
    };
  });

  const items = normalizeRecycleItems({
    cancelledPayments,
    rejectedExpenses,
    rejectedConcessions,
    decidedApprovals: formattedApprovals,
    deletionAudits: formattedAudits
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
