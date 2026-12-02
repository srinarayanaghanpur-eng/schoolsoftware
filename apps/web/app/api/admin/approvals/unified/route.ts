import { isValidRole, type Role } from "@sri-narayana/shared";
import { adminDb } from "@/lib/firebaseAdmin";
import { json, requireAdminOrPrincipal, resolveRole } from "@/lib/apiUtils";
import { expireStalePayrollAccessRequests } from "@/lib/payrollAccess";
import { roleHasPermission } from "@/lib/rbacAdmin";
import { normalizeAlertCategory } from "@/lib/telegram/telegramBot";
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
  if (s === "approved" || s === "resolved") return "approved";
  if (s === "rejected" || s === "dismissed" || s === "cancelled" || s === "expired") return "rejected";
  return "pending";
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

    const [approvalsSnap, concessionsSnap, payrollSnap, passwordSnap, leaveSnap, changeSnap] = await Promise.all([
      db.collection("approval_requests").limit(120).get().catch(() => null),
      canApproveFees ? db.collection("concessions").limit(120).get().catch(() => null) : Promise.resolve(null),
      role === "super_admin" ? db.collection("payroll_access_requests").limit(80).get().catch(() => null) : Promise.resolve(null),
      role === "super_admin" || role === "admin"
        ? db.collection("password_reset_requests").limit(80).get().catch(() => null)
        : Promise.resolve(null),
      isApprover ? db.collection("leave_requests").limit(100).get().catch(() => null) : Promise.resolve(null),
      isApprover ? db.collection("approvals").limit(100).get().catch(() => null) : Promise.resolve(null)
    ]);

    const items: UnifiedApprovalEntry[] = [];

    approvalsSnap?.docs.forEach((doc) => {
      const d = doc.data() as Record<string, unknown>;
      const payload = (d.payload ?? {}) as Record<string, unknown>;
      if (payload.finalStatus) return;
      const reqType = String(d.requestType ?? "other");
      if (reqType === "promotion" && role !== "super_admin") return;

      items.push({
        key: `approval:${doc.id}`,
        source: "approval",
        sourceId: doc.id,
        category: normalizeAlertCategory(reqType),
        status: normalizeStatus(d.status),
        title: String(d.title || "Approval Request"),
        subtitle: `${reqType.replaceAll("_", " ")} · ${String(d.entityType || "")}`,
        description: String(d.description || d.notes || ""),
        requestedBy: String(d.requestedByName || d.requestedBy || "Staff"),
        requestedAt: isoDate(d.requestedAt),
        reviewedBy: typeof d.reviewedByName === "string" ? d.reviewedByName : typeof d.reviewedBy === "string" ? d.reviewedBy : undefined,
        reviewedAt: isoDate(d.reviewedAt),
        channel: inferChannel(d),
        amount: typeof payload.amount === "number" ? payload.amount : undefined,
        requiresSuperAdmin: reqType === "promotion" || reqType === "payroll_unlock"
      });
    });

    concessionsSnap?.docs.forEach((doc) => {
      const d = doc.data() as Record<string, unknown>;
      items.push({
        key: `concession:${doc.id}`,
        source: "concession",
        sourceId: doc.id,
        category: "concession",
        status: normalizeStatus(d.status),
        title: `Fee Concession — ${String(d.studentName || d.admissionNumber || d.studentId || "Student")}`,
        subtitle: `${String(d.concessionType || "Concession")}${d.class ? ` · Class ${String(d.class)}` : ""}`,
        description: String(d.reason || d.approvalNotes || ""),
        requestedBy: String(d.requestedByName || d.userId || "Admin"),
        requestedAt: isoDate(d.createdAt),
        reviewedBy: typeof d.approvedBy === "string" ? d.approvedBy : undefined,
        reviewedAt: isoDate(d.approvalDate),
        channel: inferChannel(d),
        amount: Number(d.concessionAmount || 0) || undefined
      });
    });

    payrollSnap?.docs.forEach((doc) => {
      const d = doc.data() as Record<string, unknown>;
      items.push({
        key: `payroll_access:${doc.id}`,
        source: "payroll_access",
        sourceId: doc.id,
        category: "payroll_unlock",
        status: normalizeStatus(d.status),
        title: `Payroll Unlock — ${String(d.accountantName || d.accountantEmail || d.accountantUserId || "Accountant")}`,
        subtitle: [d.schoolId, d.branchId, d.dateKey].filter(Boolean).join(" · "),
        description: String(d.reason || d.adminNote || "Daily payroll unlock request"),
        requestedBy: String(d.accountantName || d.accountantEmail || "Accountant"),
        requestedAt: isoDate(d.requestedAt),
        reviewedBy: typeof d.decidedBy === "string" ? d.decidedBy : undefined,
        reviewedAt: isoDate(d.decidedAt),
        channel: inferChannel(d),
        requiresSuperAdmin: true
      });
    });

    passwordSnap?.docs.forEach((doc) => {
      const d = doc.data() as Record<string, unknown>;
      const loginId = String(d.loginId || d.employeeId || doc.id);
      const name = String(d.teacherName || d.userName || loginId);
      items.push({
        key: `password_reset:${doc.id}`,
        source: "password_reset",
        sourceId: doc.id,
        category: "password_override",
        status: normalizeStatus(d.status),
        title: `Password Override — ${name} (${loginId})`,
        subtitle: `${String(d.targetType || "user")} account reset`,
        description: String(d.adminNote || `Reset requested for ${loginId}`),
        requestedBy: name,
        requestedAt: isoDate(d.requestedAt),
        reviewedBy: typeof d.resolvedBy === "string" ? d.resolvedBy : undefined,
        reviewedAt: isoDate(d.resolvedAt),
        channel: inferChannel(d)
      });
    });

    leaveSnap?.docs.forEach((doc) => {
      const d = doc.data() as Record<string, unknown>;
      const teacherName = String(d.teacherName || d.employeeId || d.teacherId || "Staff");
      items.push({
        key: `leave_request:${doc.id}`,
        source: "leave_request",
        sourceId: doc.id,
        category: "leave_request",
        status: normalizeStatus(d.status),
        title: `Leave Request — ${teacherName}`,
        subtitle: `${String(d.startDate || "")} to ${String(d.endDate || "")}`,
        description: String(d.reason || d.adminNote || ""),
        requestedBy: teacherName,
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
      items.push({
        key: `change_request:${doc.id}`,
        source: "change_request",
        sourceId: doc.id,
        category: "change_request",
        status: normalizeStatus(d.status),
        title: `${action} ${entity} — ${String(d.entityId || "").slice(0, 12)}`,
        subtitle: `Requested by ${String(d.requestedByName || d.requestedBy || "Staff")}`,
        description: String(d.note || `${action} approval for ${entity}`),
        requestedBy: String(d.requestedByName || d.requestedBy || "Staff"),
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
