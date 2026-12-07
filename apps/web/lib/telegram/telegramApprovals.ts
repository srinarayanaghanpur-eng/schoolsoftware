import { randomBytes } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { createAttendanceDocumentId, employeeIdToInternalEmail, isValidRole, type Role } from "@sri-narayana/shared";
import { adminAuth, adminDb } from "@/lib/firebaseAdmin";
import { reviewApprovalRequest } from "@/lib/approvalEngine";
import { writeAuditLog } from "@/lib/auditLog";
import { decideChangeRequest } from "@/lib/changeApprovals";
import { decideConcessionRequest } from "@/lib/concessionApproval";
import { reviewLeaveRequest } from "@/lib/leaveReview";
import { decidePayrollAccessRequest, expireStalePayrollAccessRequests, type PayrollAccessRequest } from "@/lib/payrollAccess";
import { notifyManagementUpdate, sendPushToUsers } from "@/lib/push/sendPush";
import { roleHasPermission } from "@/lib/rbacAdmin";
import { matchAuthorizedTelegramMapping } from "./telegramAuth";
import { normalizeAlertCategory, syncTelegramApprovalCards } from "./telegramBot";
import { formatApprovalRequestTitle, formatRequesterWithRole, looksLikeRawId } from "./telegramFormatting";
import { getTelegramSettings } from "./telegramSettings";
import type { TelegramApprovalSource, TelegramPendingApprovalItem } from "./telegramTypes";

export type AuthorizedTelegramActor = {
  erpUid: string;
  erpRole: Role;
  erpName: string;
  telegramUserId: string;
  telegramUsername: string;
};

function generateTempPassword(): string {
  // 12-char readable strong temp password meeting >= 8 char policy.
  return `Snhs@${randomBytes(4).toString("hex").toUpperCase()}9`;
}

function isoDate(value: unknown): string {
  if (!value) return "";
  if (typeof value === "string") return value;
  if (typeof value === "object" && "toDate" in value && typeof value.toDate === "function") {
    return (value.toDate() as Date).toISOString();
  }
  if (value instanceof Date) return value.toISOString();
  return "";
}

export async function authorizeTelegramErpAdmin(params: {
  chatId?: string | number | null;
  telegramUserId?: string | number | null;
  telegramUsername?: string | null;
}): Promise<{ ok: true; actor: AuthorizedTelegramActor } | { ok: false; statusCode: 401 | 403; error: string }> {
  const settings = await getTelegramSettings();
  const mapped = matchAuthorizedTelegramMapping({
    settings,
    chatId: params.chatId,
    telegramUserId: params.telegramUserId,
    telegramUsername: params.telegramUsername
  });
  if (!mapped.ok) {
    return { ok: false, statusCode: 403, error: mapped.error };
  }

  const userSnap = await adminDb().collection("users").doc(mapped.mapping.erpUid).get();
  if (!userSnap.exists) {
    return { ok: false, statusCode: 403, error: "Mapped ERP admin account no longer exists." };
  }
  const userData = (userSnap.data() ?? {}) as Record<string, unknown>;
  const status = String(userData.status ?? "active").toLowerCase();
  if (status !== "active") {
    return { ok: false, statusCode: 403, error: "Mapped ERP admin account is inactive." };
  }

  const role = userData.role;
  if (!isValidRole(role) || !["super_admin", "admin", "principal", "accountant"].includes(role)) {
    return { ok: false, statusCode: 403, error: "Mapped user does not hold an authorized admin role." };
  }

  return {
    ok: true,
    actor: {
      erpUid: userSnap.id,
      erpRole: role,
      erpName: String(userData.displayName || mapped.mapping.erpName || mapped.mapping.erpUid),
      telegramUserId: String(params.telegramUserId ?? mapped.mapping.telegramUserId ?? ""),
      telegramUsername: String(params.telegramUsername ?? mapped.mapping.telegramUsername ?? "")
    }
  };
}

export async function listPendingTelegramApprovals(actor: AuthorizedTelegramActor): Promise<TelegramPendingApprovalItem[]> {
  const db = adminDb();
  await expireStalePayrollAccessRequests().catch(() => 0);

  const isApprover = ["super_admin", "admin", "principal"].includes(actor.erpRole);

  const [approvalsSnap, concessionsSnap, payrollSnap, passwordSnap, leaveSnap, changeSnap] = await Promise.all([
    db.collection("approval_requests").where("status", "==", "pending").limit(40).get().catch(() => null),
    db.collection("concessions").where("status", "==", "pending").limit(40).get().catch(() => null),
    actor.erpRole === "super_admin"
      ? db.collection("payroll_access_requests").where("status", "==", "pending").limit(40).get().catch(() => null)
      : Promise.resolve(null),
    actor.erpRole === "super_admin" || actor.erpRole === "admin"
      ? db.collection("password_reset_requests").where("status", "==", "open").limit(40).get().catch(() => null)
      : Promise.resolve(null),
    isApprover
      ? db.collection("leave_requests").where("status", "==", "pending").limit(40).get().catch(() => null)
      : Promise.resolve(null),
    isApprover
      ? db.collection("approvals").where("status", "==", "pending").limit(40).get().catch(() => null)
      : Promise.resolve(null)
  ]);

  const items: TelegramPendingApprovalItem[] = [];

  approvalsSnap?.docs.forEach((doc) => {
    const d = doc.data() as Record<string, unknown>;
    const payload = (d.payload ?? {}) as Record<string, unknown>;
    if (payload.finalStatus) return; // Audit mirror row written after concession already decided.
    const requestType = String(d.requestType ?? "other");
    if (requestType === "promotion" && actor.erpRole !== "super_admin") return;

    const cleanTitle = formatApprovalRequestTitle(d.title, requestType, payload);
    const requesterRole =
      typeof payload.requestedByRole === "string"
        ? payload.requestedByRole
        : typeof payload.role === "string"
          ? payload.role
          : undefined;
    const requestedByLabel = formatRequesterWithRole(d.requestedByName || d.requestedBy || "Staff", requesterRole);

    items.push({
      key: `approval:${doc.id}`,
      source: "approval",
      sourceId: doc.id,
      category: normalizeAlertCategory(requestType),
      title: cleanTitle,
      subtitle: `${requestType.replaceAll("_", " ")} · ${String(d.entityType || "")}`,
      description: String(d.description || ""),
      requestedBy: requestedByLabel,
      requestedAt: isoDate(d.requestedAt),
      amount: typeof payload.amount === "number" ? payload.amount : undefined,
      requiresSuperAdmin: requestType === "promotion" || requestType === "payroll_unlock",
      meta: payload
    });
  });

  if (await roleHasPermission(actor.erpRole, "fees.approve")) {
    concessionsSnap?.docs.forEach((doc) => {
      const d = doc.data() as Record<string, unknown>;
      const studentDisplay =
        String(d.studentName || d.admissionNumber || "").trim() ||
        (!looksLikeRawId(d.studentId) ? String(d.studentId || "").trim() : "") ||
        "Student";
      items.push({
        key: `concession:${doc.id}`,
        source: "concession",
        sourceId: doc.id,
        category: "concession",
        title: `Fee Concession — ${studentDisplay}`,
        subtitle: `${String(d.concessionType || "Concession")}${d.class ? ` · Class ${String(d.class)}` : ""}`,
        description: String(d.reason || ""),
        requestedBy: formatRequesterWithRole(d.requestedByName || "Admin", typeof d.requestedByRole === "string" ? d.requestedByRole : undefined),
        requestedAt: isoDate(d.createdAt),
        amount: Number(d.concessionAmount || 0) || undefined,
        meta: {
          studentId: d.studentId,
          admissionNumber: d.admissionNumber,
          concessionPercent: d.concessionPercent
        }
      });
    });
  }

  payrollSnap?.docs.forEach((doc) => {
    const d = doc.data() as Omit<PayrollAccessRequest, "id">;
    if (d.status !== "pending") return;
    const branchLabel = d.branchId === "default-branch" ? "Main Campus" : d.branchId;
    const accName = String(d.accountantName || d.accountantEmail || "Accountant");
    items.push({
      key: `payroll_access:${doc.id}`,
      source: "payroll_access",
      sourceId: doc.id,
      category: "payroll_unlock",
      title: `Payroll Unlock — ${accName}`,
      subtitle: [branchLabel, d.dateKey].filter(Boolean).join(" · "),
      description: String((d as Record<string, unknown>).reason || "Accountant requested daily payroll access"),
      requestedBy: formatRequesterWithRole(accName, "accountant"),
      requestedAt: isoDate(d.requestedAt),
      requiresSuperAdmin: true
    });
  });

  passwordSnap?.docs.forEach((doc) => {
    const d = doc.data() as Record<string, unknown>;
    const loginId = String(d.loginId || d.employeeId || "User");
    const name = String(d.teacherName || d.userName || loginId);
    const targetRole = String(d.targetType || "") === "teacher" ? "teacher" : typeof d.userRole === "string" ? d.userRole : "staff";
    items.push({
      key: `password_reset:${doc.id}`,
      source: "password_reset",
      sourceId: doc.id,
      category: "password_override",
      title: `Password Override — ${name} (${loginId})`,
      subtitle: `${String(d.targetType || "user")} account reset request`,
      description: `Reset password requested for ${loginId}`,
      requestedBy: formatRequesterWithRole(name, targetRole),
      requestedAt: isoDate(d.requestedAt),
      meta: { loginId, targetType: d.targetType }
    });
  });

  leaveSnap?.docs.forEach((doc) => {
    const d = doc.data() as Record<string, unknown>;
    const teacherName = String(d.teacherName || d.employeeId || "Teacher");
    items.push({
      key: `leave_request:${doc.id}`,
      source: "leave_request",
      sourceId: doc.id,
      category: "leave_request",
      title: `Leave Request — ${teacherName}`,
      subtitle: `${String(d.startDate || "")} to ${String(d.endDate || "")}`,
      description: String(d.reason || "Casual leave application"),
      requestedBy: formatRequesterWithRole(teacherName, "teacher"),
      requestedAt: isoDate(d.requestedAt),
      meta: { teacherId: d.teacherId, startDate: d.startDate, endDate: d.endDate }
    });
  });

  changeSnap?.docs.forEach((doc) => {
    const d = doc.data() as Record<string, unknown>;
    const entity = String(d.entity || "record").replaceAll("_", " ");
    const action = String(d.action || "edit").toUpperCase();
    const targetDisplay = String(d.targetLabel || "").trim() || entity;
    const requestedByLabel = formatRequesterWithRole(
      d.requestedByName || d.requestedBy || "Staff",
      typeof d.requestedByRole === "string" ? d.requestedByRole : undefined
    );
    items.push({
      key: `change_request:${doc.id}`,
      source: "change_request",
      sourceId: doc.id,
      category: "change_request",
      title: `${action} ${entity} — ${targetDisplay}`,
      subtitle: `Requested by ${requestedByLabel}`,
      description: String(d.note || `${action} approval for ${entity}`),
      requestedBy: requestedByLabel,
      requestedAt: isoDate(d.createdAt),
      meta: { entity: d.entity, entityId: d.entityId, action: d.action }
    });
  });

  return items.sort((a, b) => (b.requestedAt || "").localeCompare(a.requestedAt || ""));
}

async function resolvePasswordResetUid(data: Record<string, unknown>): Promise<{ uid: string; role?: string; loginId: string }> {
  const db = adminDb();
  const teacherId = String(data.teacherId ?? "").trim();
  const loginId = String(data.loginId ?? data.employeeId ?? "").trim().toUpperCase();

  if (teacherId) {
    const tSnap = await db.collection("teachers").doc(teacherId).get();
    const uid = String(tSnap.data()?.uid ?? "").trim();
    if (!uid) throw new Error("Teacher Auth user not found.");
    return { uid, role: "teacher", loginId };
  }

  const userId = String(data.userId ?? data.uid ?? "").trim();
  if (userId) {
    const uSnap = await db.collection("users").doc(userId).get();
    const uData = uSnap.data() as Record<string, unknown> | undefined;
    return {
      uid: String(uData?.uid || uSnap.id || userId),
      role: isValidRole(uData?.role) ? uData?.role : undefined,
      loginId
    };
  }

  if (!loginId) throw new Error("Missing login ID on password request.");
  const authUser = await adminAuth().getUserByEmail(employeeIdToInternalEmail(loginId));
  return {
    uid: authUser.uid,
    role: isValidRole(authUser.customClaims?.role) ? (authUser.customClaims?.role as string) : undefined,
    loginId
  };
}

export async function decideTelegramApproval(params: {
  source: TelegramApprovalSource;
  sourceId: string;
  decision: "approved" | "rejected";
  actor: AuthorizedTelegramActor;
  channel: "telegram_bot" | "telegram_mini_app" | "web";
  notes?: string;
  tempPassword?: string;
}): Promise<
  | { ok: true; message: string; title: string; temporaryPassword?: string }
  | { ok: false; statusCode: 400 | 403 | 404 | 409; error: string }
> {
  const { actor, channel, decision, source, sourceId } = params;
  const cleanNotes = (params.notes ?? "").trim();
  const isTelegram = channel === "telegram_bot" || channel === "telegram_mini_app";
  const auditLabel = isTelegram
    ? `${actor.erpName}${actor.telegramUsername ? ` (@${actor.telegramUsername})` : ""} via Telegram`
    : `${actor.erpName} via Web / Desktop ERP`;

  if (source === "approval") {
    const snap = await adminDb().collection("approval_requests").doc(sourceId).get();
    if (!snap.exists) return { ok: false, statusCode: 404, error: "Approval request not found." };
    const reqData = snap.data() as Record<string, unknown>;
    const reqType = String(reqData.requestType ?? "");
    const title = String(reqData.title || sourceId);

    if ((reqType === "promotion" || reqType === "payroll_unlock") && actor.erpRole !== "super_admin") {
      return { ok: false, statusCode: 403, error: "Only super_admin can decide this approval type." };
    }
    if (reqType === "receipt_cancel" || reqType === "concession") {
      if (!(await roleHasPermission(actor.erpRole, "fees.approve")) && actor.erpRole !== "super_admin" && actor.erpRole !== "admin") {
        return { ok: false, statusCode: 403, error: "Your ERP role lacks fee approval permission." };
      }
    } else if (actor.erpRole !== "super_admin" && actor.erpRole !== "admin" && actor.erpRole !== "principal") {
      return { ok: false, statusCode: 403, error: "Admin or Principal role required." };
    }

    try {
      await reviewApprovalRequest({
        approvalId: sourceId,
        status: decision,
        notes: cleanNotes ? `${cleanNotes} (${auditLabel})` : auditLabel,
        reviewedBy: actor.erpUid,
        reviewedByName: actor.erpName
      });

      await writeAuditLog({
        action: decision === "approved" ? "approval.approved" : "approval.rejected",
        entityType: String(reqData.entityType || "approval_request"),
        entityId: String(reqData.entityId || sourceId),
        actorId: actor.erpUid,
        actorRole: actor.erpRole,
        approvalId: sourceId,
        reason: cleanNotes || undefined,
        newValues: {
          status: decision,
          channel,
          telegramUserId: actor.telegramUserId,
          telegramUsername: actor.telegramUsername
        }
      });

      return { ok: true, title, message: `${title} has been ${decision}.` };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to process approval";
      const isConflict = /already/i.test(msg);
      return { ok: false, statusCode: isConflict ? 409 : 400, error: msg };
    }
  }

  if (source === "concession") {
    if (!(await roleHasPermission(actor.erpRole, "fees.approve")) && actor.erpRole !== "super_admin" && actor.erpRole !== "admin") {
      return { ok: false, statusCode: 403, error: "Concession approval requires fees.approve permission." };
    }

    const res = await decideConcessionRequest({
      concessionId: sourceId,
      status: decision,
      approvalNotes: cleanNotes || auditLabel,
      actorId: actor.erpUid,
      actorRole: actor.erpRole,
      channel,
      metadata: {
        telegramUserId: actor.telegramUserId,
        telegramUsername: actor.telegramUsername
      }
    });

    if (!res.ok) return res;
    const title = `Fee Concession (${String(res.data.studentName || res.data.studentId || sourceId)})`;
    return { ok: true, title, message: `${title} ${decision}.` };
  }

  if (source === "payroll_access") {
    if (actor.erpRole !== "super_admin") {
      return { ok: false, statusCode: 403, error: "Only super_admin can approve or reject payroll unlock requests." };
    }
    const res = await decidePayrollAccessRequest({
      requestId: sourceId,
      action: decision === "approved" ? "approve" : "reject",
      actorUid: actor.erpUid,
      actorRole: actor.erpRole,
      adminNote: cleanNotes || auditLabel,
      onlyIfPending: true,
      metadata: {
        channel,
        telegramUserId: actor.telegramUserId,
        telegramUsername: actor.telegramUsername
      }
    });

    if (!res.ok) return res;
    const title = "Payroll Unlock Request";
    return { ok: true, title, message: `Payroll access ${res.status}.` };
  }

  if (source === "password_reset") {
    if (actor.erpRole !== "super_admin" && actor.erpRole !== "admin") {
      return { ok: false, statusCode: 403, error: "Only admin or super_admin can approve password overrides." };
    }

    const db = adminDb();
    const requestRef = db.collection("password_reset_requests").doc(sourceId);

    const claimTx = await db.runTransaction(async (tx) => {
      const snap = await tx.get(requestRef);
      if (!snap.exists) return { error: "not_found" as const };
      const d = snap.data() as Record<string, unknown>;
      if (String(d.status ?? "").toLowerCase() !== "open") {
        return { error: "not_pending" as const, status: String(d.status || "resolved") };
      }
      return { ok: true as const, data: d };
    });

    if ("error" in claimTx) {
      if (claimTx.error === "not_found") {
        return { ok: false, statusCode: 404, error: "Password reset request not found." };
      }
      if (String(claimTx.status ?? "").toLowerCase() === "link_issued") {
        return { ok: false, statusCode: 409, error: "A one-time password reset link has already been issued for this request." };
      }
      return { ok: false, statusCode: 409, error: `Password request is already ${claimTx.status}.` };
    }

    const reqData = claimTx.data;
    const loginId = String(reqData.loginId || reqData.employeeId || sourceId);
    const now = new Date().toISOString();

    if (decision === "rejected") {
      await requestRef.set(
        {
          status: "dismissed",
          adminNote: cleanNotes || auditLabel,
          resolvedAt: now,
          resolvedBy: actor.erpUid,
          updatedAt: now
        },
        { merge: true }
      );

      await writeAuditLog({
        action: "user.updated",
        entityType: "password_reset_request",
        entityId: sourceId,
        actorId: actor.erpUid,
        actorRole: actor.erpRole,
        reason: cleanNotes || "Password override rejected via Telegram",
        newValues: {
          status: "dismissed",
          loginId,
          channel,
          telegramUserId: actor.telegramUserId,
          telegramUsername: actor.telegramUsername
        }
      });

      return { ok: true, title: `Password Override (${loginId})`, message: `Password override for ${loginId} rejected.` };
    }

    const target = await resolvePasswordResetUid(reqData);
    if (target.role === "super_admin" && actor.erpRole !== "super_admin") {
      return { ok: false, statusCode: 403, error: "Only super_admin can override a super_admin password." };
    }

    const chosenPass =
      params.tempPassword && params.tempPassword.trim().length >= 8
        ? params.tempPassword.trim()
        : generateTempPassword();

    await adminAuth().updateUser(target.uid, { password: chosenPass });

    const finalCheck = await db.runTransaction(async (tx) => {
      const freshSnap = await tx.get(requestRef);
      if (!freshSnap.exists) return false;
      const freshStatus = String(freshSnap.data()?.status ?? "").toLowerCase();
      if (freshStatus !== "open") return false;
      tx.set(
        requestRef,
        {
          status: "resolved",
          adminNote: cleanNotes || auditLabel,
          resolvedAt: now,
          resolvedBy: actor.erpUid,
          targetUid: target.uid,
          updatedAt: now,
          updatedBy: actor.erpUid
        },
        { merge: true }
      );
      return true;
    });

    if (!finalCheck) {
      return { ok: false, statusCode: 409, error: "Password request was already processed concurrently." };
    }

    await db.collection("password_reset_history").add({
      targetType: String(reqData.targetType || "user"),
      targetUid: target.uid,
      teacherId: String(reqData.teacherId || ""),
      employeeId: target.loginId,
      resetBy: actor.erpUid,
      resetAt: now,
      requestId: sourceId,
      note: cleanNotes || auditLabel,
      channel
    });

    await writeAuditLog({
      action: "user.updated",
      entityType: "password_reset_request",
      entityId: sourceId,
      actorId: actor.erpUid,
      actorRole: actor.erpRole,
      reason: cleanNotes || "Password override approved via Telegram",
      newValues: {
        status: "resolved",
        targetUid: target.uid,
        loginId: target.loginId,
        channel,
        telegramUserId: actor.telegramUserId,
        telegramUsername: actor.telegramUsername
      }
    });

    return {
      ok: true,
      title: `Password Override (${target.loginId})`,
      message: `Password reset approved for ${target.loginId}.`,
      temporaryPassword: chosenPass
    };
  }

  if (source === "leave_request") {
    if (!["super_admin", "admin", "principal"].includes(actor.erpRole)) {
      return { ok: false, statusCode: 403, error: "Admin or Principal role required for leave approvals." };
    }
    const db = adminDb();
    const snap = await db.collection("leave_requests").doc(sourceId).get();
    if (!snap.exists) {
      return { ok: false, statusCode: 404, error: "Leave request not found." };
    }
    const data = snap.data() as Record<string, unknown>;
    if (String(data.status ?? "").toLowerCase() !== "pending") {
      return { ok: false, statusCode: 409, error: `Leave request is already ${String(data.status || "processed")}.` };
    }
    const reviewRes = await reviewLeaveRequest(
      db,
      sourceId,
      decision,
      cleanNotes || auditLabel,
      actor.erpUid
    );
    if (!reviewRes.ok) {
      return { ok: false, statusCode: 400, error: reviewRes.error || "Unable to review leave request." };
    }
    await writeAuditLog({
      action: decision === "approved" ? "approval.approved" : "approval.rejected",
      entityType: "leave_request",
      entityId: sourceId,
      actorId: actor.erpUid,
      actorRole: actor.erpRole,
      reason: cleanNotes || undefined,
      newValues: {
        status: decision,
        channel,
        telegramUserId: actor.telegramUserId,
        telegramUsername: actor.telegramUsername
      }
    });
    const title = `Leave Request (${String(data.teacherName || data.employeeId || "Staff")})`;
    const dateSummary =
      reviewRes.startDate && reviewRes.endDate ? ` (${reviewRes.startDate} to ${reviewRes.endDate})` : "";
    if (reviewRes.teacherUid) {
      await sendPushToUsers([reviewRes.teacherUid], {
        title: `Leave ${decision === "approved" ? "Approved" : "Rejected"}`,
        body: `Your leave request${dateSummary} was ${decision}.`,
        category: "approval",
        soundType: "alert",
        route: reviewRes.staffRole === "driver" ? "/driver/logs" : "/teacher/leaves"
      });
    }
    await notifyManagementUpdate({
      title: `Leave ${decision === "approved" ? "Approved" : "Rejected"}`,
      body: `${title}${dateSummary} was ${decision}.`,
      category: "approval",
      soundType: "update",
      routeSuffix: "/approvals"
    });
    return { ok: true, title, message: `${title} ${decision}.` };
  }

  if (source === "change_request") {
    if (!["super_admin", "admin", "principal"].includes(actor.erpRole)) {
      return { ok: false, statusCode: 403, error: "Admin or Principal role required for change approvals." };
    }
    const snap = await adminDb().collection("approvals").doc(sourceId).get();
    if (!snap.exists) {
      return { ok: false, statusCode: 404, error: "Change request not found." };
    }
    const data = snap.data() as Record<string, unknown>;
    if (String(data.status ?? "").toLowerCase() !== "pending") {
      return { ok: false, statusCode: 409, error: `Change request is already ${String(data.status || "processed")}.` };
    }
    try {
      const updated = await decideChangeRequest(sourceId, decision, actor.erpUid, actor.erpRole);
      await adminDb()
        .collection("approvals")
        .doc(sourceId)
        .set({ channel, decidedByName: actor.erpName }, { merge: true })
        .catch(() => undefined);
      await writeAuditLog({
        action: decision === "approved" ? "approval.approved" : "approval.rejected",
        entityType: String(updated.entity || "change_request"),
        entityId: String(updated.entityId || sourceId),
        actorId: actor.erpUid,
        actorRole: actor.erpRole,
        reason: cleanNotes || undefined,
        newValues: {
          status: decision,
          channel,
          telegramUserId: actor.telegramUserId,
          telegramUsername: actor.telegramUsername
        }
      });
      const title = `${String(updated.action || "Edit").toUpperCase()} ${String(updated.entity || "record")}`;
      return { ok: true, title, message: `${title} ${decision}.` };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unable to process change request";
      return { ok: false, statusCode: /already/i.test(msg) ? 409 : 400, error: msg };
    }
  }

  return { ok: false, statusCode: 400, error: "Unsupported approval source." };
}

/**
 * Helper to apply attendance override from an `attendance_override` approval request.
 * Kept exported for direct verification/reuse.
 */
export async function applyAttendanceOverrideEffect(request: {
  entityId: string;
  payload?: Record<string, unknown>;
  reviewedBy?: string;
  notes?: string;
}) {
  const payload = request.payload ?? {};
  const teacherId = String(payload.teacherId || "").trim();
  const date = String(payload.date || "").trim().slice(0, 10);
  const nextStatus = String(payload.status || "present").trim();
  if (!teacherId || !date) return;

  const attendanceId = String(payload.attendanceId || createAttendanceDocumentId(teacherId, date));
  const db = adminDb();
  const attendanceRef = db.collection("attendance").doc(attendanceId);
  const existing = await attendanceRef.get();
  const now = new Date().toISOString();

  await db.runTransaction(async (tx) => {
    tx.set(
      attendanceRef,
      {
        teacherId,
        date,
        month: date.slice(0, 7),
        year: Number(date.slice(0, 4)),
        status: nextStatus,
        source: "admin",
        sourcesUsed: Array.from(
          new Set([...(Array.isArray(existing.data()?.sourcesUsed) ? existing.data()?.sourcesUsed : []), "admin"])
        ),
        remarks: String(payload.remarks || request.notes || "Attendance override approved"),
        adminEdited: true,
        editedBy: request.reviewedBy || "admin",
        editReason: String(payload.reason || request.notes || "Attendance override"),
        updatedAt: now
      },
      { merge: true }
    );
    tx.set(db.collection("attendance_edit_audit_logs").doc(), {
      attendanceId,
      teacherId,
      date,
      previousStatus: String(existing.data()?.status ?? ""),
      newStatus: nextStatus,
      reason: String(payload.reason || request.notes || "Attendance override approved"),
      editedBy: request.reviewedBy || "admin",
      editedAt: now
    });
    tx.set(db.collection("admin_audit_logs").doc(), {
      action: "attendance_override",
      attendanceId,
      teacherId,
      date,
      createdAt: now,
      createdBy: request.reviewedBy || "admin",
      updatedAtServer: FieldValue.serverTimestamp()
    });
  });
}
