import { adminDb } from "@/lib/firebaseAdmin";
import { writeAuditLog } from "@/lib/auditLog";
import { recalculateStudentFeeSummary } from "@/lib/feeRecalculation";
import { applyConcessionToState, resolveFeeState } from "@/lib/feeModel";

export type DecideConcessionParams = {
  concessionId: string;
  status: "approved" | "rejected";
  approvalNotes?: string;
  actorId: string;
  actorRole?: string;
  channel?: "web" | "telegram_bot" | "telegram_mini_app";
  metadata?: Record<string, unknown>;
};

export type DecideConcessionResult =
  | { ok: true; alreadyProcessed: boolean; data: Record<string, unknown> }
  | { ok: false; statusCode: 400 | 404 | 409; error: string };

/**
 * Atomically approves or rejects a pending concession and updates the student's
 * fee state inside a Firestore transaction, followed by audit logging and fee summary sync.
 */
export async function decideConcessionRequest(params: DecideConcessionParams): Promise<DecideConcessionResult> {
  const db = adminDb();
  const docRef = db.collection("concessions").doc(params.concessionId);
  const preSnap = await docRef.get();
  if (!preSnap.exists) {
    return { ok: false, statusCode: 404, error: "Concession not found" };
  }

  const concession = preSnap.data();
  if (!concession) {
    return { ok: false, statusCode: 404, error: "Concession data is unavailable" };
  }

  const studentId = String(concession.studentId || "").trim();
  if (params.status === "approved" && !studentId) {
    return { ok: false, statusCode: 400, error: "Concession has no student assigned." };
  }

  const studentRef = studentId ? db.collection("students").doc(studentId) : null;
  const now = new Date();
  const approvalNotes = params.approvalNotes ?? "";

  const outcome = await db.runTransaction(async (transaction) => {
    const freshSnap = await transaction.get(docRef);
    if (!freshSnap.exists) {
      return { error: "not_found" as const };
    }

    const fresh = freshSnap.data() ?? {};
    const currentStatus = String(fresh.status || "");
    if (currentStatus === "approved" && params.status === "approved" && params.channel === "web") {
      return { alreadyProcessed: true as const, concession: fresh };
    }
    if (currentStatus !== "pending") {
      return { error: "not_pending" as const, currentStatus };
    }

    const studentSnap = params.status === "approved" && studentRef ? await transaction.get(studentRef) : null;
    if (params.status === "approved" && !studentSnap?.exists) {
      return { error: "student_not_found" as const };
    }

    const nextUpdate: Record<string, unknown> = {
      status: params.status,
      approvalNotes,
      approvedBy: params.actorId,
      approvalDate: now,
      isActive: params.status === "approved",
      history: [
        ...(Array.isArray(fresh.history) ? fresh.history : []),
        {
          action: params.status,
          changedBy: params.actorId,
          changedAt: now,
          oldData: { status: currentStatus },
          newData: { status: params.status }
        }
      ],
      updatedAt: now
    };

    transaction.update(docRef, nextUpdate);

    if (params.status === "approved" && studentRef && studentSnap) {
      const student = studentSnap.data() ?? {};
      const applied = applyConcessionToState(resolveFeeState(student as Record<string, unknown>), fresh.concessionAmount);
      transaction.update(studentRef, {
        ...applied,
        activeConcessionCount: Number(student.activeConcessionCount || 0) + 1,
        concessionStatus: "approved",
        feeLastUpdated: now,
        updatedAt: now
      });
    }

    return {
      update: nextUpdate,
      concession: fresh,
      previousStatus: currentStatus
    };
  });

  if ("error" in outcome) {
    if (outcome.error === "not_found") {
      return { ok: false, statusCode: 404, error: "Concession not found" };
    }
    if (outcome.error === "student_not_found") {
      return { ok: false, statusCode: 404, error: "Student not found for this concession." };
    }
    return {
      ok: false,
      statusCode: 409,
      error: `Only pending concessions can be approved or rejected (current status: ${outcome.currentStatus || "unknown"}).`
    };
  }

  if ("alreadyProcessed" in outcome) {
    return { ok: true, alreadyProcessed: true, data: { id: params.concessionId, ...outcome.concession } };
  }

  await writeAuditLog({
    action: params.status === "approved" ? "concession.added" : "concession.updated",
    entityType: "concession",
    entityId: params.concessionId,
    actorId: params.actorId,
    actorRole: params.actorRole || "admin",
    oldValues: { status: outcome.previousStatus } as Record<string, unknown>,
    newValues: {
      status: params.status,
      concessionAmount: outcome.concession.concessionAmount,
      ...(params.channel ? { channel: params.channel } : {}),
      ...(params.metadata ?? {})
    } as Record<string, unknown>,
    reason: approvalNotes || undefined
  });

  if (params.status === "approved" && studentId) {
    try {
      await recalculateStudentFeeSummary(studentId);
    } catch (summaryError) {
      console.error("Student summary recalc failed after concession approval:", summaryError);
    }
  }

  return {
    ok: true,
    alreadyProcessed: false,
    data: { id: params.concessionId, ...outcome.concession, ...outcome.update }
  };
}
