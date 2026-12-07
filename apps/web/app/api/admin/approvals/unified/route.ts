import { isValidRole, type Role } from "@sri-narayana/shared";
import { adminDb } from "@/lib/firebaseAdmin";
import { json, requireAdminOrPrincipal, resolveRole } from "@/lib/apiUtils";
import { expireStalePayrollAccessRequests } from "@/lib/payrollAccess";
import { roleHasPermission } from "@/lib/rbacAdmin";
import { normalizeAlertCategory } from "@/lib/telegram/telegramBot";
import { formatApprovalRequestTitle, formatRequesterWithRole, looksLikeRawId } from "@/lib/telegram/telegramFormatting";
import type { TelegramAlertCategory, TelegramApprovalSource } from "@/lib/telegram/telegramTypes";

export type UnifiedApprovalEntry = {
  key: string;
  source: TelegramApprovalSource;
  sourceId: string;
  category: TelegramAlertCategory | "other";
  status: "pending" | "approved" | "rejected";
  title: string;
  subtitle: string;
  description: string;
  requestedBy: string;
  requestedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  channel?: string;
  amount?: number;
  requiresSuperAdmin?: boolean;
};

function isoDate(value: unknown): string {
  if (!value) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number") return new Date(value).toISOString();
  if (typeof value === "object" && value !== null && "toDate" in value) {
    try {
      const fn = (value as { toDate?: () => Date }).toDate;
      if (typeof fn === "function") return fn.call(value).toISOString();
    } catch {
      return "";
    }
  }
  return "";
}

function normalizeStatus(raw: unknown): "pending" | "approved" | "rejected" {
  const s = String(raw ?? "pending").toLowerCase();
  if (s === "approved" || s === "resolved" || s === "link_issued" || s === "completed") return "approved";
  if (s === "rejected" || s === "dismissed" || s === "cancelled" || s === "expired") return "rejected";
  return "pending";
}

function safeReviewer(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return looksLikeRawId(trimmed) ? "Admin" : trimmed;
}

function inferChannel(data: Record<string, unknown>): string {
  const ch = String(data.channel ?? "").toLowerCase();
  if (ch.includes("telegram")) return "Telegram";
  const note = String(data.notes ?? data.adminNote ?? data.approvalNotes ?? "");
  if (/via telegram/i.test(note)) return "Telegram";
  if (ch === "web") return "Web / Desktop";
  return "";
}

export async function GET(req: Request) {
  try {
    const token = await requireAdminOrPrincipal(req);
    if (!token) {
      return json({ ok: false, error: "Admin access required" }, { status: 403 });
    }
    const roleRaw = await resolveRole(token);
    const role: Role = isValidRole(roleRaw) ? roleRaw : "admin";

    const url = new URL(req.url);
    const statusFilter = (url.searchParams.get("status") ?? "pending").toLowerCase();
    const categoryFilter = (url.searchParams.get("category") ?? "").toLowerCase();

    const db = adminDb();
    await expireStalePayrollAccessRequests().catch(() => 0);
    const canApproveFees = (await roleHasPermission(role, "fees.approve")) || role === "super_admin" || role === "admin";
    const isApprover = ["super_admin", "admin", "principal"].includes(role);

    const pendingOnly = statusFilter === "pending";
    const [approvalsSnap, concessionsSnap, payrollSnap, passwordSnap, leaveSnap, changeSnap, cancelPendingPaymentsSnap] = await Promise.all([
      (pendingOnly
        ? db.collection("approval_requests").where("status", "==", "pending").limit(300).get()
        : db.collection("approval_requests").orderBy("requestedAt", "desc").limit(300).get()
      ).catch(() => db.collection("approval_requests").limit(400).get().catch(() => null)),
      canApproveFees
        ? (pendingOnly
            ? db.collection("concessions").where("status", "==", "pending").limit(200).get()
            : db.collection("concessions").limit(200).get()
          ).catch(() => null)
        : Promise.resolve(null),
      role === "super_admin"
        ? (pendingOnly
            ? db.collection("payroll_access_requests").where("status", "==", "pending").limit(100).get()
            : db.collection("payroll_access_requests").limit(100).get()
          ).catch(() => null)
        : Promise.resolve(null),
      role === "super_admin" || role === "admin"
        ? (pendingOnly
            ? db.collection("password_reset_requests").where("status", "==", "pending").limit(120).get()
            : db.collection("password_reset_requests").limit(120).get()
          ).catch(() => null)
        : Promise.resolve(null),
      isApprover
        ? (pendingOnly
            ? db.collection("leave_requests").where("status", "==", "pending").limit(150).get()
            : db.collection("leave_requests").limit(150).get()
          ).catch(() => null)
        : Promise.resolve(null),
      isApprover
        ? (pendingOnly
            ? db.collection("approvals").where("status", "==", "pending").limit(150).get()
            : db.collection("approvals").limit(150).get()
          ).catch(() => null)
        : Promise.resolve(null),
      canApproveFees ? db.collection("payments").where("status", "==", "cancellation_requested").limit(100).get().catch(() => null) : Promise.resolve(null)
    ]);

    const items: UnifiedApprovalEntry[] = [];
    const seenPendingReceiptCancelIds = new Set<string>();

    approvalsSnap?.docs.forEach((doc) => {
      const d = doc.data() as Record<string, unknown>;
      const payload = (d.payload ?? {}) as Record<string, unknown>;
      if (payload.finalStatus) return;
      const reqType = String(d.requestType ?? "other");
      if (reqType === "promotion" && role !== "super_admin") return;
      const normStatus = normalizeStatus(d.status);
      if (reqType === "receipt_cancel" && normStatus === "pending" && typeof d.entityId === "string" && d.entityId) {
        seenPendingReceiptCancelIds.add(d.entityId);
      }

      const cleanTitle = formatApprovalRequestTitle(d.title, reqType, payload);
      const reqRole =
        typeof payload.requestedByRole === "string"
          ? payload.requestedByRole
          : typeof payload.role === "string"
            ? payload.role
            : undefined;

      items.push({
        key: `approval:${doc.id}`,
        source: "approval",
        sourceId: doc.id,
        category: normalizeAlertCategory(reqType),
        status: normStatus,
        title: cleanTitle,
        subtitle: `${reqType.replaceAll("_", " ")} · ${String(d.entityType || "")}`,
        description: String(d.description || d.notes || ""),
        requestedBy: formatRequesterWithRole(d.requestedByName || d.requestedBy || "Staff", reqRole),
        requestedAt: isoDate(d.requestedAt),
        reviewedBy: typeof d.reviewedByName === "string" ? d.reviewedByName : typeof d.reviewedBy === "string" ? d.reviewedBy : undefined,
        reviewedAt: isoDate(d.reviewedAt),
        channel: inferChannel(d),
        amount: typeof payload.amount === "number" ? payload.amount : undefined,
        requiresSuperAdmin: reqType === "promotion" || reqType === "payroll_unlock"
      });
    });

    // Ensure any receipt marked "cancellation_requested" never disappears from /admin/approvals
    cancelPendingPaymentsSnap?.docs.forEach((doc) => {
      if (seenPendingReceiptCancelIds.has(doc.id)) return;
      const d = doc.data() as Record<string, unknown>;
      const receiptNo = String(d.receiptNumber || "").trim();
      const studentName = String(d.studentName || "Student").trim();
      items.push({
        key: `receipt_cancel_payment:${doc.id}`,
        source: "approval",
        sourceId: doc.id,
        category: "receipt_cancel",
        status: "pending",
        title: receiptNo ? `Cancel Receipt #${receiptNo} — ${studentName}` : `Cancel Fee Receipt — ${studentName}`,
        subtitle: "receipt cancel · payment (awaiting decision)",
        description: String(d.cancellationReason || "Receipt cancellation requested from Fee Collection."),
        requestedBy: formatRequesterWithRole(d.cancellationRequestedByName || "Staff", undefined),
        requestedAt: isoDate(d.cancellationRequestedAt || d.updatedAt || d.createdAt),
        channel: "Web / Desktop",
        amount: Number(d.amountPaid || 0) || undefined
      });
    });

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
        status: normalizeStatus(d.status),
        title: `Fee Concession — ${studentDisplay}`,
        subtitle: `${String(d.concessionType || "Concession")}${d.class ? ` · Class ${String(d.class)}` : ""}`,
        description: String(d.reason || d.approvalNotes || ""),
        requestedBy: formatRequesterWithRole(d.requestedByName || "Admin", typeof d.requestedByRole === "string" ? d.requestedByRole : undefined),
        requestedAt: isoDate(d.createdAt),
        reviewedBy: typeof d.approvedBy === "string" ? d.approvedBy : undefined,
        reviewedAt: isoDate(d.approvalDate),
        channel: inferChannel(d),
        amount: Number(d.concessionAmount || 0) || undefined
      });
    });

    payrollSnap?.docs.forEach((doc) => {
      const d = doc.data() as Record<string, unknown>;
      const branchLabel = d.branchId === "default-branch" ? "Main Campus" : d.branchId;
      const accName = String(d.accountantName || d.accountantEmail || "Accountant");
      items.push({
        key: `payroll_access:${doc.id}`,
        source: "payroll_access",
        sourceId: doc.id,
        category: "payroll_unlock",
        status: normalizeStatus(d.status),
        title: `Payroll Unlock — ${accName}`,
        subtitle: [branchLabel, d.dateKey].filter(Boolean).join(" · "),
        description: String(d.reason || d.adminNote || "Daily payroll unlock request"),
        requestedBy: formatRequesterWithRole(accName, "accountant"),
        requestedAt: isoDate(d.requestedAt),
        reviewedBy: typeof d.decidedBy === "string" ? d.decidedBy : undefined,
        reviewedAt: isoDate(d.decidedAt),
        channel: inferChannel(d),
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
        status: normalizeStatus(d.status),
        title: `Password Override — ${name} (${loginId})`,
        subtitle: `${String(d.targetType || "user")} account reset`,
        description: String(d.adminNote || `Reset requested for ${loginId}`),
        requestedBy: formatRequesterWithRole(name, targetRole),
        requestedAt: isoDate(d.requestedAt),
        reviewedBy: safeReviewer(d.resolvedBy ?? d.linkIssuedBy),
        reviewedAt: isoDate(d.resolvedAt || d.linkIssuedAt),
        channel: inferChannel(d)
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
        status: normalizeStatus(d.status),
        title: `Leave Request — ${teacherName}`,
        subtitle: `${String(d.startDate || "")} to ${String(d.endDate || "")}`,
        description: String(d.reason || d.adminNote || ""),
        requestedBy: formatRequesterWithRole(teacherName, "teacher"),
        requestedAt: isoDate(d.requestedAt),
        reviewedBy: typeof d.reviewedBy === "string" ? d.reviewedBy : undefined,
        reviewedAt: isoDate(d.reviewedAt),
        channel: inferChannel(d)
      });
    });

    changeSnap?.docs.forEach((doc) => {
      const d = doc.data() as Record<string, unknown>;
      const entity = String(d.entity || "record").replaceAll("_", " ");
      const action = String(d.action || "edit").toUpperCase();
      const targetDisplay = String(d.targetLabel || "").trim() || entity;
      const requesterLabel = formatRequesterWithRole(
        d.requestedByName || d.requestedBy || "Staff",
        typeof d.requestedByRole === "string" ? d.requestedByRole : undefined
      );
      items.push({
        key: `change_request:${doc.id}`,
        source: "change_request",
        sourceId: doc.id,
        category: "change_request",
        status: normalizeStatus(d.status),
        title: `${action} ${entity} — ${targetDisplay}`,
        subtitle: `Requested by ${requesterLabel}`,
        description: String(d.note || `${action} approval for ${entity}`),
        requestedBy: requesterLabel,
        requestedAt: isoDate(d.createdAt),
        reviewedBy: typeof d.decidedByName === "string" ? d.decidedByName : typeof d.decidedBy === "string" ? d.decidedBy : undefined,
        reviewedAt: isoDate(d.decidedAt),
        channel: inferChannel(d)
      });
    });

    const filtered = items
      .filter((item) => {
        if (statusFilter !== "all" && item.status !== statusFilter) return false;
        if (categoryFilter && item.category !== categoryFilter) return false;
        return true;
      })
      .sort((a, b) => (b.requestedAt || "").localeCompare(a.requestedAt || ""));

    const counts = {
      pending: items.filter((i) => i.status === "pending").length,
      approved: items.filter((i) => i.status === "approved").length,
      rejected: items.filter((i) => i.status === "rejected").length,
      total: items.length
    };

    return json({ ok: true, requests: filtered, counts });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Unable to load unified approvals";
    return json({ ok: false, error: msg }, { status: 400 });
  }
}
