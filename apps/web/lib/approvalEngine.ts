import { FieldValue } from "firebase-admin/firestore";
import { isValidRole } from "@sri-narayana/shared";
import { adminAuth, adminDb } from "@/lib/firebaseAdmin";
import { removeUndefinedFields } from "@/lib/firestoreSanitize";
import { writeAuditLog } from "@/lib/auditLog";
import { buildTeacherAuthProfile, makeTeacherDocumentId } from "@/lib/teacherAdmin";
import { normalizeAlertCategory, sendTelegramApprovalAlert } from "@/lib/telegram/telegramBot";
import { formatRequesterWithRole, looksLikeRawId } from "@/lib/telegram/telegramFormatting";
import type { ApprovalRequest, ApprovalStatus } from "@sri-narayana/shared";

type CreateApprovalParams = {
  requestType: string;
  entityType: string;
  entityId: string;
  title: string;
  description?: string;
  requestedBy: string;
  requestedByName?: string;
  requestedByRole?: string;
  payload?: Record<string, unknown>;
  branch?: string;
  academicYearId?: string;
  skipTelegramAlert?: boolean;
};

async function resolveRequesterDisplay(params: CreateApprovalParams): Promise<{ nameWithRole: string; role: string }> {
  const db = adminDb();
  let rawName = (params.requestedByName ?? "").trim();
  let role = (params.requestedByRole ?? "").trim();

  const payloadRole = typeof params.payload?.requestedByRole === "string"
    ? params.payload.requestedByRole
    : typeof params.payload?.role === "string"
      ? params.payload.role
      : "";
  if (!role && payloadRole) role = payloadRole.trim();

  if (params.requestedBy && params.requestedBy !== "public" && (!rawName || looksLikeRawId(rawName) || !role)) {
    const userSnap = await db.collection("users").doc(params.requestedBy).get().catch(() => null);
    if (userSnap?.exists) {
      const userData = (userSnap.data() ?? {}) as Record<string, unknown>;
      if (!rawName || looksLikeRawId(rawName)) {
        rawName = String(userData.displayName || userData.name || userData.employeeId || "").trim();
      }
      if (!role && typeof userData.role === "string") {
        role = userData.role.trim();
      }
    }
  }

  return {
    nameWithRole: formatRequesterWithRole(rawName || (params.requestedBy === "public" ? "Applicant" : "Staff"), role || "admin"),
    role: role || "admin"
  };
}

export async function createApprovalRequest(params: CreateApprovalParams): Promise<string> {
  const db = adminDb();
  const docRef = db.collection("approval_requests").doc();
  const now = new Date().toISOString();
  const resolved = await resolveRequesterDisplay(params);

  const request: ApprovalRequest = {
    requestType: params.requestType,
    entityType: params.entityType,
    entityId: params.entityId,
    title: params.title,
    description: params.description,
    requestedBy: params.requestedBy,
    requestedByName: resolved.nameWithRole,
    requestedAt: now,
    status: "pending",
    payload: {
      ...(params.payload ?? {}),
      ...(resolved.role ? { requestedByRole: resolved.role } : {})
    },
    branch: params.branch,
    academicYearId: params.academicYearId
  };

  // Firestore rejects `undefined` field values, so omit any that weren't provided
  // (e.g. the receipt-cancel flow doesn't set branch/academicYearId).
  const cleanRequest = removeUndefinedFields(request);

  await docRef.set(cleanRequest);

  await writeAuditLog({
    action: "approval.created",
    entityType: params.entityType,
    entityId: params.entityId,
    actorId: params.requestedBy,
    actorRole: resolved.role,
    newValues: cleanRequest as unknown as Record<string, unknown>,
    approvalId: docRef.id,
    branch: params.branch,
    academicYearId: params.academicYearId
  });

  if (!params.skipTelegramAlert && !params.payload?.finalStatus) {
    const payload = params.payload ?? {};
    const details: string[] = [];
    if (typeof payload.amount === "number") details.push(`Amount: ₹${payload.amount.toLocaleString("en-IN")}`);
    if (typeof payload.date === "string" && payload.date) details.push(`Date: ${payload.date}`);
    if (typeof payload.status === "string" && payload.status) details.push(`Requested Status: ${payload.status}`);
    await sendTelegramApprovalAlert({
      source: "approval",
      sourceId: docRef.id,
      category: normalizeAlertCategory(params.requestType),
      title: params.title,
      requestedBy: resolved.nameWithRole,
      description: params.description,
      details
    });
  }

  return docRef.id;
}

type ReviewApprovalParams = {
  approvalId: string;
  status: ApprovalStatus;
  notes?: string;
  reviewedBy: string;
  reviewedByName?: string;
};

export async function reviewApprovalRequest(params: ReviewApprovalParams): Promise<void> {
  if (params.status === "pending") {
    throw new Error("Invalid approval status");
  }
  const db = adminDb();
  const ref = db.collection("approval_requests").doc(params.approvalId);

  const now = new Date().toISOString();
  let existing: ApprovalRequest;

  // Atomic pending→decided transition. Without the transaction two concurrent
  // reviewers could both pass the pending check and BOTH run
  // applyApprovalEffect — double-applying side effects (e.g. a receipt cancel
  // decrementing financeSummaries twice). Firestore transactions serialize on
  // the doc, so only the first reviewer wins; the loser gets
  // "already {status}" and applies nothing.
  await db.runTransaction(async (transaction) => {
    const snap = await transaction.get(ref);
    if (!snap.exists) {
      throw new Error("Approval request not found");
    }
    const data = snap.data() as ApprovalRequest;
    if (data.status !== "pending") {
      throw new Error(`Approval request is already ${data.status}`);
    }
    existing = data;
    transaction.update(ref, {
      status: params.status,
      reviewedBy: params.reviewedBy,
      reviewedByName: params.reviewedByName,
      reviewedAt: now,
      notes: params.notes ?? ""
    });
  });

  const reviewed = existing!;

  await writeAuditLog({
    action: params.status === "approved" ? "approval.approved" : "approval.rejected",
    entityType: reviewed.entityType,
    entityId: reviewed.entityId,
    actorId: params.reviewedBy,
    actorRole: "admin",
    oldValues: { status: reviewed.status },
    newValues: { status: params.status, notes: params.notes },
    reason: params.notes,
    approvalId: params.approvalId,
    branch: reviewed.branch,
    academicYearId: reviewed.academicYearId
  });

  // Apply the real side-effect once a request is decided — only reached by
  // the single transaction winner.
  await applyApprovalEffect(reviewed, params.status, params.reviewedBy);
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

async function applyNewUserEffect(requestId: string, status: ApprovalStatus): Promise<void> {
  const db = adminDb();
  const requestRef = db.collection("new_user_requests").doc(requestId);
  const snapshot = await requestRef.get();
  if (!snapshot.exists) {
    throw new Error("New-user request details not found");
  }

  const request = snapshot.data() as Record<string, unknown>;
  const authUid = text(request.authUid);
  if (!authUid) {
    throw new Error("New-user request has no pending login account");
  }

  const now = new Date().toISOString();

  if (status === "rejected") {
    await adminAuth().deleteUser(authUid).catch(() => undefined);
    await requestRef.set(
      { status: "rejected", rejectedAt: now, updatedAt: now },
      { merge: true }
    );
    return;
  }

  if (status !== "approved") return;

  const role = request.role;
  if (!isValidRole(role) || role === "super_admin" || role === "admin") {
    throw new Error("New-user request has an invalid role");
  }

  const fullName = text(request.fullName);
  const loginId = text(request.loginId);
  const internalEmail = text(request.internalEmail);
  const phone = text(request.phone);
  const email = text(request.email);
  const subject = text(request.subject) || "Not assigned";
  const address = text(request.address);
  const teacherId = role === "teacher" ? makeTeacherDocumentId(loginId) : "";

  const batch = db.batch();
  const userRef = db.collection("users").doc(authUid);
  batch.set(
    userRef,
    removeUndefinedFields({
      uid: authUid,
      role,
      employeeId: loginId,
      internalEmail,
      displayName: fullName,
      phone,
      email,
      status: "active",
      teacherId,
      studentIds: role === "parent" ? [] : undefined,
      source: "self_registration",
      approvedAt: now,
      createdAt: now,
      updatedAt: now
    }),
    { merge: true }
  );

  if (role === "teacher") {
    const teacherRef = db.collection("teachers").doc(teacherId);
    const teacherProfile = buildTeacherAuthProfile({
      fullName,
      employeeId: loginId,
      subject,
      phone,
      baseSalary: 0,
      status: "active"
    });
    batch.set(
      teacherRef,
      removeUndefinedFields({
        ...teacherProfile,
        id: teacherId,
        uid: authUid,
        email,
        address,
        profilePhotoUrl: "",
        source: "self_registration",
        createdAt: now,
        updatedAt: now
      }),
      { merge: true }
    );
  }

  batch.set(
    requestRef,
    { status: "approved", approvedAt: now, updatedAt: now },
    { merge: true }
  );

  await batch.commit();

  await adminAuth().updateUser(authUid, { disabled: false, displayName: fullName });
  await adminAuth().setCustomUserClaims(authUid, {
    role,
    employeeId: loginId,
    status: "active",
    ...(teacherId ? { teacherId } : {})
  });
}

/**
 * Performs the concrete action tied to an approval request after it is decided.
 * Only handles request types whose effect isn't already applied elsewhere.
 */
async function applyApprovalEffect(
  request: ApprovalRequest,
  status: ApprovalStatus,
  reviewerUid: string
): Promise<void> {
  const db = adminDb();

  switch (request.requestType) {
    case "new_user": {
      await applyNewUserEffect(request.entityId, status);
      break;
    }
    case "admission": {
      // Activate (or reject) the student admission.
      await db.collection("students").doc(request.entityId).set(
        {
          admissionStatus: status === "approved" ? "approved" : "rejected",
          updatedAt: new Date()
        },
        { merge: true }
      );
      break;
    }
    case "receipt_cancel": {
      // The cancel route only flags the payment "cancellation_requested";
      // the real effect happens here once an admin decides.
      const paymentId = request.entityId;
      const payRef = db.collection("payments").doc(paymentId);
      const paySnap = await payRef.get();
      if (!paySnap.exists) break;
      const payment = paySnap.data() as Record<string, unknown>;

      if (status === "approved") {
        await payRef.update({ status: "cancelled", cancelledAt: new Date().toISOString() });
        // Cancelled receipts must disappear from lists/print automatically —
        // stamp every receipt issued for this payment as cancelled.
        const receiptSnap = await db.collection("receipts").where("paymentId", "==", paymentId).get().catch(() => null);
        if (receiptSnap && !receiptSnap.empty) {
          const receiptBatch = db.batch();
          receiptSnap.docs.forEach((d) => {
            receiptBatch.set(d.ref, { status: "cancelled", cancelledAt: new Date().toISOString() }, { merge: true });
          });
          await receiptBatch.commit().catch(() => undefined);
        }
        // Reverse the monthly rollup written at payment time, so financeSummaries
        // never stays inflated for a cancelled receipt. The summary doc id is
        // {branchId}_{academicYearId}_{YYYY-MM} of the original payment month.
        const cancelledAmount = Number(payment.amountPaid || 0);
        if (cancelledAmount > 0) {
          const rawDate = payment.createdAt ?? payment.paymentDate ?? null;
          const paidAt =
            rawDate && typeof (rawDate as { toDate?: unknown }).toDate === "function"
              ? (rawDate as { toDate: () => Date }).toDate()
              : rawDate
                ? new Date(String(rawDate))
                : new Date();
          const paidTime = Number.isNaN(paidAt.getTime()) ? new Date() : paidAt;
          const cancelMonthKey = `${paidTime.getFullYear()}-${String(paidTime.getMonth() + 1).padStart(2, "0")}`;
          const branchId = String(payment.branchId || "default-branch");
          const yearId = String(payment.academicYearId || "default");
          await db.collection("financeSummaries").doc(`${branchId}_${yearId}_${cancelMonthKey}`).set(
            {
              branchId,
              academicYearId: yearId,
              month: cancelMonthKey,
              totalIncome: FieldValue.increment(-cancelledAmount),
              totalReceipts: FieldValue.increment(-1),
              updatedAt: new Date()
            },
            { merge: true }
          );
          const bankAccountId = String(payment.bankAccountId || "").trim();
          if (bankAccountId) {
            const bankRef = db.collection("bank_accounts").doc(bankAccountId);
            const bankSnap = await bankRef.get().catch(() => null);
            if (bankSnap?.exists) {
              await db.runTransaction(async (tx) => {
                const fresh = await tx.get(bankRef);
                if (!fresh.exists) return;
                const bal = Number(fresh.data()?.currentBalance ?? 0);
                tx.update(bankRef, {
                  currentBalance: bal - cancelledAmount,
                  updatedAt: FieldValue.serverTimestamp()
                });
                const revRef = db.collection("bank_transactions").doc();
                tx.set(revRef, {
                  accountId: bankAccountId,
                  accountName: String(fresh.data()?.name || fresh.data()?.bankName || ""),
                  type: "withdrawal",
                  amount: cancelledAmount,
                  date: new Date().toISOString().slice(0, 10),
                  description: `Cancelled Receipt ${String(payment.receiptNumber || paymentId)}`,
                  paymentId,
                  source: "receipt_cancel",
                  createdBy: reviewerUid,
                  createdAt: FieldValue.serverTimestamp()
                });
              });
            }
          }
          const { invalidateFinanceDashboardCache } = await import("@/lib/financeDashboardCache");
          invalidateFinanceDashboardCache();
        }
        // Recompute the student's fee state from remaining completed payments.
        // This restores totalFeesPaid, totalFeesDue, feeStatus AND the
        // studentFeeSummaries read-model in one canonical pass (the previous
        // implementation only decremented totalFeesPaid, leaving dues/status/
        // summaries stale after a cancellation).
        const studentId = (payment.studentId as string) || (request.payload?.studentId as string);
        if (studentId) {
          const { recalculateStudentFeeSummary } = await import("@/lib/feeRecalculation");
          const { markSummaryDirty } = await import("@/lib/markSummaryDirty");
          await recalculateStudentFeeSummary(studentId, String(payment.academicYearId ?? ""));
          await markSummaryDirty("receipt_cancel");
        }
      } else {
        // Rejected → restore the payment to completed.
        await payRef.update({ status: "completed", cancellationReason: FieldValue.delete() });
      }
      break;
    }
    case "promotion": {
      // Class promotion / demotion applies ONLY here, on super-admin approve.
      // The POST route only stages pending records — students keep their old
      // class until this effect runs. On reject, records close as rejected.
      const payload = (request.payload ?? {}) as Record<string, unknown>;
      const promotionIds = Array.isArray(payload.promotionIds)
        ? (payload.promotionIds as string[])
        : String(request.entityId || "").split(",").map((s) => s.trim()).filter(Boolean);
      const now = new Date();
      const batch = db.batch();
      let touched = 0;
      const targetIds = promotionIds.slice(0, 500);

      // Bulk-read promotions (and only the students whose fee balance must be
      // carried forward) instead of one round-trip per record.
      const promotionRefs = targetIds.map((id) => db.collection("promotions").doc(id));
      const promotionSnaps: FirebaseFirestore.DocumentSnapshot[] = [];
      for (let i = 0; i < promotionRefs.length; i += 100) {
        promotionSnaps.push(...(await db.getAll(...promotionRefs.slice(i, i + 100))));
      }

      const studentSnapsById = new Map<string, FirebaseFirestore.DocumentSnapshot>();
      if (status === "approved") {
        const studentRefs: FirebaseFirestore.DocumentReference[] = [];
        for (const snap of promotionSnaps) {
          if (!snap.exists) continue;
          const promo = snap.data() as Record<string, unknown>;
          const studentId = String(promo.studentId || "");
          if (studentId && promo.feeBalanceCarriedForward) {
            studentRefs.push(db.collection("students").doc(studentId));
          }
        }
        const uniqueRefs = [...new Map(studentRefs.map((ref) => [ref.id, ref])).values()];
        for (let i = 0; i < uniqueRefs.length; i += 100) {
          const snaps = await db.getAll(...uniqueRefs.slice(i, i + 100));
          for (const snap of snaps) studentSnapsById.set(snap.id, snap);
        }
      }

      for (let idx = 0; idx < promotionSnaps.length; idx++) {
        const promoSnap = promotionSnaps[idx];
        if (!promoSnap.exists) continue;
        const promo = promoSnap.data() as Record<string, unknown>;
        if (status === "approved") {
          const studentId = String(promo.studentId || "");
          if (studentId) {
            const updateData: Record<string, unknown> = {
              class: promo.toClass,
              section: promo.toSection,
              academicYearId: promo.academicYearId,
              updatedAt: now
            };
            if (promo.feeBalanceCarriedForward) {
              const student = (studentSnapsById.get(studentId)?.data() ?? {}) as Record<string, unknown>;
              const existingDue = Number(student.totalFeesDue || 0);
              const existingPaid = Number(student.totalFeesPaid || 0);
              updateData.totalFeesDue = existingDue;
              updateData.totalFeesPaid = existingPaid;
              updateData.feeStatus = existingDue <= 0 ? "paid" : existingPaid > 0 ? "partial" : "pending";
            }
            batch.update(db.collection("students").doc(studentId), updateData);
            touched++;
          }
          batch.update(db.collection("promotions").doc(promoSnap.id), { status: "completed", updatedAt: now });
        } else {
          batch.update(db.collection("promotions").doc(promoSnap.id), { status: "rejected", updatedAt: now });
        }
      }
      await batch.commit();
      if (touched > 0) {
        const { markSummaryDirty } = await import("@/lib/markSummaryDirty");
        await markSummaryDirty("promotion");
      }
      break;
    }
    case "profile_update": {
      // Parent/student profile update: write the new mobile/address to the doc.
      if (status === "approved") {
        const payload = request.payload ?? {};
        const entityType = request.entityType; // "parent" or "student"
        const collection = entityType === "student" ? "students" : "users";
        const updateData: Record<string, unknown> = { updatedAt: new Date() };
        if (payload.mobile) updateData.phone = payload.mobile;
        if (payload.address) updateData.address = payload.address;
        if (payload.email) updateData.email = payload.email;
        await db.collection(collection).doc(request.entityId).set(updateData, { merge: true });
      }
      // On reject, no-op — the request is simply closed.
      break;
    }
    case "attendance_override": {
      if (status === "approved") {
        const { applyAttendanceOverrideEffect } = await import("@/lib/telegram/telegramApprovals");
        const { markSummaryDirty } = await import("@/lib/markSummaryDirty");
        await applyAttendanceOverrideEffect({
          entityId: request.entityId,
          payload: request.payload,
          reviewedBy: request.reviewedBy,
          notes: request.notes
        });
        await markSummaryDirty("attendance_override").catch(() => undefined);
      }
      break;
    }
    default:
      // Other request types apply their effect in their own flow.
      break;
  }
}

export async function getApprovalRequests(options: {
  status?: ApprovalStatus;
  requestType?: string;
  requestedBy?: string;
  limit?: number;
} = {}): Promise<ApprovalRequest[]> {
  let query: FirebaseFirestore.Query = adminDb().collection("approval_requests");

  if (options.status) query = query.where("status", "==", options.status);
  if (options.requestType) query = query.where("requestType", "==", options.requestType);
  if (options.requestedBy) query = query.where("requestedBy", "==", options.requestedBy);

  const snapshot = await query
    .orderBy("requestedAt", "desc")
    .limit(options.limit ?? 100)
    .get();

  return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() } as ApprovalRequest));
}

export async function getPendingApprovalCount(): Promise<number> {
  return getApprovalRequestCount({ status: "pending" });
}

export async function getApprovalRequestCount(options: {
  status?: ApprovalStatus;
  requestType?: string;
  requestedBy?: string;
} = {}): Promise<number> {
  let query: FirebaseFirestore.Query = adminDb().collection("approval_requests");

  if (options.status) query = query.where("status", "==", options.status);
  if (options.requestType) query = query.where("requestType", "==", options.requestType);
  if (options.requestedBy) query = query.where("requestedBy", "==", options.requestedBy);

  const snapshot = await query.count().get();

  return snapshot.data().count;
}
