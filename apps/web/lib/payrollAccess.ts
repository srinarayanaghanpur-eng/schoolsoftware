import type { DecodedIdToken } from "firebase-admin/auth";
import { FieldValue } from "firebase-admin/firestore";
import { isValidRole, type Role } from "@sri-narayana/shared";
import { adminDb, verifyStrictBearerToken } from "@/lib/firebaseAdmin";
import { roleHasPermission } from "@/lib/rbacAdmin";
import { resolveRole } from "@/lib/apiUtils";
import { satisfiesMfaPolicy } from "@/lib/security/appCheckAndMfa";

export type PayrollApprovalStatus = "pending" | "approved" | "rejected";

export type PayrollAccessContext = {
  accountantUserId: string;
  sessionId: string;
  sessionAuthTime: number;
  schoolId: string;
  branchId: string;
  academicYearId: string;
  dateKey: string;
};

export type PayrollAccessRequest = PayrollAccessContext & {
  id: string;
  status: PayrollApprovalStatus;
  accountantName?: string;
  accountantEmail?: string;
  requestedAt?: string;
  requestedBy?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  rejectedAt?: string;
  rejectedBy?: string;
  adminNote?: string;
  updatedAt?: string;
};

export type PayrollAccessResult =
  | { ok: true; token: DecodedIdToken; role: Role; mode: "direct" }
  | { ok: true; token: DecodedIdToken; role: "accountant"; mode: "approved"; context: PayrollAccessContext; request: PayrollAccessRequest }
  | { ok: false; status: number; error: string; token?: DecodedIdToken; role?: Role; context?: PayrollAccessContext; request?: PayrollAccessRequest | null };

const REQUEST_COLLECTION = "payroll_access_requests";
const AUDIT_COLLECTION = "payroll_access_audit_logs";

export function getPayrollRole(token: { role?: unknown } | null): Role | undefined {
  const role = token?.role;
  return isValidRole(role) ? role : undefined;
}

/** Canonical role for payroll authorization: resolves through the Firestore
 * role doc. The custom-claim `token.role` (getPayrollRole) goes stale when an
 * account's role changes, so security gates must not read it. */
export async function resolvePayrollRole(token: DecodedIdToken | null): Promise<Role | undefined> {
  if (!token) return undefined;
  return resolveRole(token);
}

export async function canOpenPayrollDirectly(role: Role | undefined) {
  return Boolean(role && (role === "super_admin" || role === "principal") && await roleHasPermission(role, "payroll.view"));
}

export function istDateKey(date = new Date()) {
  return new Date(date.getTime() + 330 * 60 * 1000).toISOString().slice(0, 10);
}

export function payrollAccessRequestId(context: PayrollAccessContext) {
  return [
    context.schoolId,
    context.branchId,
    context.academicYearId,
    context.dateKey,
    context.accountantUserId,
    context.sessionId
  ]
    .map((part) => part.replace(/[^a-zA-Z0-9_-]/g, "_"))
    .join("__");
}

function stringClaim(token: DecodedIdToken, ...names: string[]) {
  for (const name of names) {
    const value = token[name];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

async function getActiveAcademicYearId() {
  const snapshot = await adminDb()
    .collection("academic_years")
    .where("isActive", "==", true)
    .limit(1)
    .get()
    .catch(() => null);

  return snapshot?.docs[0]?.id ?? "none";
}

export async function buildPayrollAccessContext(req: Request, token: DecodedIdToken): Promise<PayrollAccessContext | null> {
  const sessionId = req.headers.get("x-payroll-session-id")?.trim();
  if (!sessionId) return null;

  return {
    accountantUserId: token.uid,
    sessionId,
    sessionAuthTime: Number(token.auth_time ?? 0),
    schoolId: stringClaim(token, "school_id", "schoolId") || process.env.SCHOOL_ID || "default-school",
    branchId: stringClaim(token, "branch_id", "branchId") || process.env.BRANCH_ID || "default-branch",
    academicYearId: await getActiveAcademicYearId(),
    dateKey: istDateKey()
  };
}

export async function readPayrollAccessRequest(context: PayrollAccessContext): Promise<PayrollAccessRequest | null> {
  const doc = await adminDb().collection(REQUEST_COLLECTION).doc(payrollAccessRequestId(context)).get();
  if (!doc.exists) return null;
  return { id: doc.id, ...(doc.data() as Omit<PayrollAccessRequest, "id">) };
}

export function isApprovedPayrollRequest(context: PayrollAccessContext, request: PayrollAccessRequest | null) {
  return Boolean(
    request &&
      request.status === "approved" &&
      request.accountantUserId === context.accountantUserId &&
      request.sessionId === context.sessionId &&
      request.sessionAuthTime === context.sessionAuthTime &&
      request.schoolId === context.schoolId &&
      request.branchId === context.branchId &&
      request.academicYearId === context.academicYearId &&
      request.dateKey === context.dateKey
  );
}

export async function logPayrollAccessAudit({
  action,
  actor,
  actorRole,
  context,
  requestId,
  metadata
}: {
  action: "accountant_requested_access" | "admin_approved" | "admin_rejected" | "accountant_opened_payroll";
  actor: Pick<DecodedIdToken, "uid"> & { role?: unknown };
  actorRole?: Role;
  context: PayrollAccessContext;
  requestId?: string;
  metadata?: Record<string, unknown>;
}) {
  const now = new Date().toISOString();
  await adminDb().collection(AUDIT_COLLECTION).add({
    action,
    actorUserId: actor.uid,
    actorRole: actorRole ?? getPayrollRole(actor) ?? "",
    requestId: requestId ?? payrollAccessRequestId(context),
    accountantUserId: context.accountantUserId,
    sessionId: context.sessionId,
    sessionAuthTime: context.sessionAuthTime,
    schoolId: context.schoolId,
    school_id: context.schoolId,
    branchId: context.branchId,
    branch_id: context.branchId,
    academicYearId: context.academicYearId,
    academic_year_id: context.academicYearId,
    dateKey: context.dateKey,
    date: context.dateKey,
    metadata: metadata ?? {},
    createdAt: now,
    createdAtServer: FieldValue.serverTimestamp()
  });
}

export async function requirePayrollAccess(req: Request): Promise<PayrollAccessResult> {
  const token = await verifyStrictBearerToken(req);
  const role = await resolvePayrollRole(token);

  if (!token || !role || !satisfiesMfaPolicy(token, role) || !await roleHasPermission(role, "payroll.view")) {
    return { ok: false, status: 403, error: "Payroll access denied", token: token ?? undefined, role };
  }

  if (await canOpenPayrollDirectly(role)) {
    return { ok: true, token, role, mode: "direct" };
  }

  if (role !== "accountant") {
    return { ok: false, status: 403, error: "Payroll access denied", token, role };
  }

  const context = await buildPayrollAccessContext(req, token);
  if (!context) {
    return { ok: false, status: 403, error: "Payroll approval session is required", token, role };
  }

  const request = await readPayrollAccessRequest(context);
  if (!isApprovedPayrollRequest(context, request) || !request) {
    return { ok: false, status: 403, error: "Admin approval is required for this payroll session", token, role, context, request };
  }

  return { ok: true, token, role, mode: "approved", context, request };
}

/**
 * Auto-cleanup of stale payroll access requests.
 *
 * Approvals are only ever valid for the accountant's CURRENT login session on
 * the CURRENT day (isApprovedPayrollRequest checks sessionId + dateKey), so a
 * request from a previous day — or a previous session of the same accountant —
 * is dead weight that clutters the admin approvals list.
 *
 * Deleting them is safe: they can never grant access again.
 */
export async function expireStalePayrollAccessRequests(options?: {
  /** Also delete same-day requests from other sessions of this accountant. */
  accountant?: { userId: string; currentSessionId: string };
}) {
  const db = adminDb();
  const today = istDateKey();

  try {
    // 1. Requests from previous days (any accountant, any status).
    const staleByDate = await db
      .collection(REQUEST_COLLECTION)
      .where("dateKey", "<", today)
      .limit(200)
      .get();

    const batch = db.batch();
    let count = staleByDate.size;
    staleByDate.docs.forEach((doc) => batch.delete(doc.ref));

    // 2. Same-day requests from this accountant's OLD sessions (they signed
    //    in again, so previous-session requests can never be valid).
    if (options?.accountant) {
      const sameDay = await db
        .collection(REQUEST_COLLECTION)
        .where("dateKey", "==", today)
        .where("accountantUserId", "==", options.accountant.userId)
        .limit(50)
        .get();
      sameDay.docs.forEach((doc) => {
        if (doc.data().sessionId !== options.accountant!.currentSessionId) {
          batch.delete(doc.ref);
          count += 1;
        }
      });
    }

    if (count > 0) await batch.commit();
    return count;
  } catch (error) {
    // Cleanup is best-effort — never block the approvals list on it.
    console.error("Payroll access cleanup failed:", error);
    return 0;
  }
}

export { REQUEST_COLLECTION as PAYROLL_ACCESS_REQUEST_COLLECTION };

export function contextFromPayrollRequestData(data: Record<string, unknown>): PayrollAccessContext {
  return {
    accountantUserId: String(data.accountantUserId ?? ""),
    sessionId: String(data.sessionId ?? ""),
    sessionAuthTime: Number(data.sessionAuthTime ?? 0),
    schoolId: String(data.schoolId ?? data.school_id ?? "default-school"),
    branchId: String(data.branchId ?? data.branch_id ?? "default-branch"),
    academicYearId: String(data.academicYearId ?? data.academic_year_id ?? "none"),
    dateKey: String(data.dateKey ?? data.date ?? "")
  };
}

export async function decidePayrollAccessRequest(params: {
  requestId: string;
  action: "approve" | "reject";
  actorUid: string;
  actorRole: Role;
  adminNote?: string;
  onlyIfPending?: boolean;
  metadata?: Record<string, unknown>;
}): Promise<{ ok: true; status: PayrollApprovalStatus } | { ok: false; statusCode: 404 | 409; error: string }> {
  const db = adminDb();
  const docRef = db.collection(REQUEST_COLLECTION).doc(params.requestId);
  const now = new Date().toISOString();
  const nextStatus: PayrollApprovalStatus = params.action === "approve" ? "approved" : "rejected";
  const adminNote = (params.adminNote ?? "").trim();

  const txResult = await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(docRef);
    if (!snapshot.exists) {
      return { error: "not_found" as const };
    }
    const data = (snapshot.data() ?? {}) as Record<string, unknown>;
    if (params.onlyIfPending && data.status !== "pending") {
      return { error: "not_pending" as const, currentStatus: String(data.status || "") };
    }
    transaction.set(
      docRef,
      {
        status: nextStatus,
        adminNote,
        reviewedAt: now,
        reviewedBy: params.actorUid,
        ...(params.action === "approve"
          ? { approvedAt: now, approvedBy: params.actorUid }
          : { rejectedAt: now, rejectedBy: params.actorUid }),
        updatedAt: now,
        updatedAtServer: FieldValue.serverTimestamp()
      },
      { merge: true }
    );
    return { ok: true as const, data };
  });

  if ("error" in txResult) {
    if (txResult.error === "not_found") {
      return { ok: false, statusCode: 404, error: "Payroll approval request not found" };
    }
    return {
      ok: false,
      statusCode: 409,
      error: `Payroll unlock request is already ${txResult.currentStatus || "processed"}`
    };
  }

  const context = contextFromPayrollRequestData(txResult.data);
  await logPayrollAccessAudit({
    action: params.action === "approve" ? "admin_approved" : "admin_rejected",
    actor: { uid: params.actorUid, role: params.actorRole },
    actorRole: params.actorRole,
    context,
    requestId: params.requestId,
    metadata: { adminNote, ...(params.metadata ?? {}) }
  });

  return { ok: true, status: nextStatus };
}
