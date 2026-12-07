"use client";

import { classifyStaffCategory, staffCategoryLabel, type StaffCategory } from "@/lib/staffCategory";

import { useAdminSession } from "@/components/AdminSessionContext";
import { PageHeader } from "@/components/PageHeader";
import { SalaryAdvancesPanel } from "@/components/SalaryAdvancesPanel";
import { SalarySlipPrint } from "@/components/salary/SalarySlipPrint";
import { auth } from "@sri-narayana/shared/firebase/client";
import {
  DEFAULT_SETTINGS,
  formatLabel,
  getApprovedPaidCLDays,
  getSalaryPaymentBlockedReason,
  getUnpaidAbsentDays,
  isSalaryPaymentBlocked,
  normalizeSalaryReport,
  type SalaryReport,
  type SalaryRules
} from "@sri-narayana/shared";
import {
  AlertCircle,
  Banknote,
  Calendar,
  Check,
  CheckCircle,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  Eye,
  FileText,
  Loader2,
  Percent,
  RotateCw,
  Users,
  X
} from "lucide-react";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import RowContextMenu, { type ContextMenuItem } from "@/components/RowContextMenu";
import { usePopup } from "@/components/CenterPopup";
import OverlayPortal from "@/components/OverlayPortal";
import Link from "next/link";
import { payrollSessionHeaders } from "@/lib/payrollSessionClient";
import { localYearMonth } from "@/lib/utils/localDate";
import { usePortalConfig } from "@/lib/usePortalConfig";

type TabId = "payroll" | "pending" | "paid" | "advances" | "approvals" | "slips" | "settings";

const TABS: { id: TabId; label: string }[] = [
  { id: "payroll", label: "Payroll" },
  { id: "pending", label: "Pending Payments" },
  { id: "paid", label: "Paid Salaries" },
  { id: "advances", label: "Advances" },
  { id: "approvals", label: "Approvals" },
  { id: "slips", label: "Salary Slips" },
  { id: "settings", label: "Settings" }
];

type PayrollAccessRequest = {
  id: string;
  status: "pending" | "approved" | "rejected";
  accountantUserId: string;
  accountantName?: string;
  accountantEmail?: string;
  schoolId?: string;
  branchId?: string;
  academicYearId?: string;
  dateKey?: string;
  requestedAt?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  adminNote?: string;
};

type PayrollAccessState = {
  access: "direct" | "approved" | "locked";
  status?: "none" | "pending" | "approved" | "rejected" | "missing_session";
  request?: PayrollAccessRequest | null;
};

function currentMonth() {
  return localYearMonth();
}

function monthLabel(month: string) {
  const [year, m] = month.split("-").map(Number);
  return new Date(year, m - 1).toLocaleString("en-US", { month: "long", year: "numeric" });
}

function money(value?: number) {
  return (value ?? 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

function formatDateTime(value?: string) {
  if (!value) return "--";
  return new Date(value).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function statusConfig(report: SalaryReport) {
  if (report.paid) return { label: "Paid", bg: "bg-[#f0fdf4]", text: "text-[#16a34a]" };
  if (report.salaryStatus === "Attendance Missing") return { label: "Draft", bg: "bg-[#f1f5f9]", text: "text-[#64748b]" };
  if (report.salaryStatus === "Invalid") return { label: "Hold", bg: "bg-[#fef2f2]", text: "text-[#dc2626]" };
  if (report.salaryDeduction > 0 || report.bonus > 0) return { label: "Pending Approval", bg: "bg-[#fffbeb]", text: "text-[#d97706]" };
  return { label: "Generated", bg: "bg-[#eff6ff]", text: "text-[#2563eb]" };
}

export default function SalaryPage() {
  const { role } = useAdminSession();
  const { config: portalConfig } = usePortalConfig();
  const payrollPages = portalConfig.payrollPages;
  const visibleTabs = useMemo(
    () =>
      TABS.filter((tab) => {
        if (tab.id === "advances" && !payrollPages.salaryAdvances) return false;
        if (tab.id === "approvals" && !payrollPages.salaryApprovals) return false;
        if (tab.id === "slips" && !payrollPages.salarySlipsPrint) return false;
        return true;
      }),
    [payrollPages.salaryAdvances, payrollPages.salaryApprovals, payrollPages.salarySlipsPrint]
  );
  const popup = usePopup();
  const isAccountant = role === "accountant";
  const hideSalaryFigures = role === "accountant" || role === "principal";
  const canReviewPayrollAccess = role === "super_admin";
  const [month, setMonth] = useState(currentMonth());
  const [activeTab, setActiveTab] = useState<TabId>("payroll");
  const [staffFilter, setStaffFilter] = useState<"all" | StaffCategory>("all");
  const [reports, setReports] = useState<SalaryReport[]>([]);
  const [salaryRules, setSalaryRules] = useState<SalaryRules>(DEFAULT_SETTINGS.salaryRules);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [preview, setPreview] = useState<{
    activeStaff: number;
    totalWorkingDays: number;
    elapsedWorkingDays: number;
    holidays: number;
    holidayNames: string[];
    existingRecords: number;
  } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [slipReport, setSlipReport] = useState<SalaryReport | null>(null);
  // Right-click menu on staff rows (same actions as the buttons).
  const [rowMenu, setRowMenu] = useState<{ x: number; y: number; items: ContextMenuItem[] } | null>(null);

  const openSlip = (report: SalaryReport) => {
    setSlipReport(report);
  };

  const rowMenuFor = (report: SalaryReport): ContextMenuItem[] => {
    const blocked = !report.paid && isSalaryPaymentBlocked(report);
    return [
      {
        label: expandedId === report.teacherId ? "Hide details" : "View details",
        icon: <Eye size={15} />,
        onSelect: () => setExpandedId(expandedId === report.teacherId ? null : report.teacherId)
      },
      {
        label: report.paid ? "Mark unpaid" : "Pay now",
        icon: <CheckCircle size={15} />,
        disabled: loading || blocked,
        onSelect: () => void togglePaid(report)
      },
      {
        label: "Salary slip",
        icon: <FileText size={15} />,
        onSelect: () => openSlip(report)
      }
    ];
  };
  const [payrollAccess, setPayrollAccess] = useState<PayrollAccessState | null>(null);
  const [activeStaffCount, setActiveStaffCount] = useState<number | null>(null);
  const [approvalRequests, setApprovalRequests] = useState<PayrollAccessRequest[]>([]);
  const [accessLoading, setAccessLoading] = useState(false);
  const [approvalLoading, setApprovalLoading] = useState(false);
  const pendingApprovalsRef = useRef(0);

  const apiRequest = async <T,>(path: string, init?: RequestInit, includePayrollSession = false): Promise<T> => {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error("Please sign in as admin again.");
    const payrollHeaders = includePayrollSession ? await payrollSessionHeaders() : {};
    const response = await fetch(path, {
      ...init,
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${token}`,
        ...payrollHeaders,
        ...(init?.headers ?? {})
      }
    });
    const result = await response.json();
    if (!response.ok || result.ok === false) throw new Error(result.error ?? "Request failed");
    return result;
  };

  const loadReports = useCallback(async (targetMonth?: string) => {
    const m = targetMonth ?? month;
    if (isAccountant && payrollAccess?.access !== "approved") return;
    setLoading(true);
    try {
      const result = await apiRequest<{ reports: SalaryReport[]; activeStaffCount?: number }>(
        `/api/admin/salary?month=${encodeURIComponent(m)}`, undefined, isAccountant
      );
      setReports(result.reports.map(normalizeSalaryReport));
      if (typeof result.activeStaffCount === "number") setActiveStaffCount(result.activeStaffCount);
    } catch (err) {
      popup.error("Unable to load salary", err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  }, [month, isAccountant, payrollAccess?.access]);

  const loadPayrollAccess = async () => {
    if (!isAccountant) {
      setPayrollAccess({ access: "direct" });
      return;
    }
    setAccessLoading(true);
    try {
      const result = await apiRequest<PayrollAccessState>("/api/admin/payroll-access", undefined, true);
      setPayrollAccess(result);
    } catch {
      setPayrollAccess({ access: "locked", status: "none" });
    } finally {
      setAccessLoading(false);
    }
  };

  const loadApprovalRequests = async () => {
    if (!canReviewPayrollAccess) return;
    setApprovalLoading(true);
    try {
      const result = await apiRequest<{ requests: PayrollAccessRequest[] }>("/api/admin/payroll-access?scope=requests");
      setApprovalRequests(result.requests);
      pendingApprovalsRef.current = result.requests.filter((r) => r.status === "pending").length;
    } catch {
      // silent
    } finally {
      setApprovalLoading(false);
    }
  };

  useEffect(() => {
    if (!role) return;
    if (isAccountant) void loadPayrollAccess();
    if (canReviewPayrollAccess) void loadApprovalRequests();
    apiRequest<{ salaryRules?: SalaryRules }>("/api/settings/payroll", undefined, true)
      .then((res) => {
        if (res?.salaryRules) setSalaryRules({ ...DEFAULT_SETTINGS.salaryRules, ...res.salaryRules });
      })
      .catch(() => undefined);
  }, [role]);

  useEffect(() => {
    if (!role) return;
    if (isAccountant && payrollAccess?.access !== "approved") return;
    void loadReports();
  }, [month, payrollAccess?.access]);

  const summary = useMemo(() => {
    let staff = 0, gross = 0, deductions = 0, netPayable = 0, pending = 0;
    for (const r of reports) {
      staff++;
      gross += r.baseSalary + (r.bonus || 0);
      deductions += (r.salaryDeduction || 0) + (r.manualDeduction || 0);
      netPayable += r.netPayable;
      if (!r.paid) pending += r.netPayable;
    }
    return { staff, gross, deductions, netPayable, pending };
  }, [reports]);

  const getAdvanceDeduction = (report: SalaryReport): number =>
    Number((report as SalaryReport & { advanceDeduction?: number }).advanceDeduction ?? report.manualDeduction ?? 0);

  const handleExport = () => {
    if (!filteredReports.length) return;
    const esc = (v: unknown) => `"${String(v ?? "").replaceAll('"', '""')}"`;
    const headers = [
      "Staff Name",
      "Employee ID",
      "Department",
      "Month",
      ...(!hideSalaryFigures ? ["Base Salary", "Daily Rate"] : []),
      "Present Days",
      "Paid CL",
      "Unpaid Absent",
      "Attendance Deduction",
      "Advance Deduction",
      "Bonus",
      "Net Payable",
      "Status",
      "Paid At"
    ];
    const rows = filteredReports.map((r) => [
      r.teacherName,
      r.employeeId,
      r.subject || "",
      r.month,
      ...(!hideSalaryFigures ? [r.baseSalary, r.perDaySalary] : []),
      r.presentDays,
      getApprovedPaidCLDays(r),
      getUnpaidAbsentDays(r),
      r.salaryDeduction || 0,
      getAdvanceDeduction(r),
      r.bonus || 0,
      r.netPayable,
      r.paid ? "Paid" : "Pending",
      r.paidAt || ""
    ]);
    const csv = [headers.map(esc).join(","), ...rows.map((row) => row.map(esc).join(","))].join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `salary-payroll-${month}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    popup.success(`Exported ${filteredReports.length} payroll row${filteredReports.length === 1 ? "" : "s"}.`);
  };

  const getReportStaffCategory = (report: SalaryReport): StaffCategory => {
    if (report.staffCategory === "teacher" || report.staffCategory === "driver" || report.staffCategory === "support") {
      return report.staffCategory;
    }
    return classifyStaffCategory({ role: report.staffRole, subject: report.subject });
  };

  const tabBaseReports = useMemo(() => {
    if (activeTab === "pending") return reports.filter((r) => !r.paid);
    if (activeTab === "paid") return reports.filter((r) => r.paid);
    return reports;
  }, [reports, activeTab]);

  const staffCounts = useMemo(() => {
    const counts = { all: tabBaseReports.length, teacher: 0, driver: 0, support: 0 };
    for (const report of tabBaseReports) {
      counts[getReportStaffCategory(report)]++;
    }
    return counts;
  }, [tabBaseReports]);

  const filteredReports = useMemo(() => {
    if (staffFilter === "all") return tabBaseReports;
    return tabBaseReports.filter((report) => getReportStaffCategory(report) === staffFilter);
  }, [tabBaseReports, staffFilter]);

  const pendingApprovalsCount = approvalRequests.filter((r) => r.status === "pending").length;

  const isFutureMonth = useMemo(() => {
    const now = new Date();
    const [y, m] = month.split("-").map(Number);
    return y > now.getFullYear() || (y === now.getFullYear() && m > now.getMonth() + 1);
  }, [month]);

  // Short query first: preview numbers for the popup. The heavy per-teacher
  // generation (long query) runs only when Generate is confirmed.
  const openGenerateModal = async () => {
    if (isAccountant && payrollAccess?.access !== "approved") return;
    setShowGenerateModal(true);
    setPreview(null);
    setPreviewLoading(true);
    try {
      const result = await apiRequest<{ preview: {
        activeStaff: number;
        totalWorkingDays: number;
        elapsedWorkingDays: number;
        holidays: number;
        holidayNames: string[];
        existingRecords: number;
      } }>(
        `/api/admin/salary?month=${encodeURIComponent(month)}&preview=1`, undefined, isAccountant
      );
      setPreview(result.preview);
    } catch (err) {
      popup.error("Unable to load payroll preview", err instanceof Error ? err.message : undefined);
      setShowGenerateModal(false);
    } finally {
      setPreviewLoading(false);
    }
  };

  const generateSalary = async () => {
    if (isAccountant && payrollAccess?.access !== "approved") return;
    setShowGenerateModal(false);
    setGenerating(true);
    try {
      const result = await apiRequest<{ reports: SalaryReport[]; message?: string }>(
        "/api/admin/salary", { method: "POST", body: JSON.stringify({ month }) }, isAccountant
      );
      setReports(result.reports.map(normalizeSalaryReport));
      popup.success(result.message ?? "Salary generated successfully.");
    } catch (err) {
      popup.error("Unable to generate salary", err instanceof Error ? err.message : undefined);
    } finally {
      setGenerating(false);
    }
  };

  const togglePaid = async (report: SalaryReport) => {
    if (isAccountant && payrollAccess?.access !== "approved") return;
    if (!report.paid && isSalaryPaymentBlocked(report)) {
      popup.error(getSalaryPaymentBlockedReason(report) ?? "Salary payment is blocked.");
      return;
    }
    setLoading(true);
    try {
      const nextPaid = !report.paid;
      await apiRequest<{ message?: string }>(
        "/api/admin/salary", {
          method: "PATCH",
          body: JSON.stringify({ month: report.month, teacherId: report.teacherId, paid: nextPaid })
        }, isAccountant
      );
      setReports((items) => items.map((item) =>
        item.teacherId === report.teacherId ? { ...item, paid: nextPaid, paidAt: nextPaid ? new Date().toISOString() : "" } : item
      ));
      popup.success(nextPaid ? "Marked as paid." : "Marked as unpaid.");
    } catch (err) {
      popup.error("Unable to update salary", err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  };

  const requestPayrollApproval = async () => {
    setAccessLoading(true);
    try {
      const result = await apiRequest<PayrollAccessState>(
        "/api/admin/payroll-access", { method: "POST", body: JSON.stringify({ reason: "Payroll access requested" }) }, true
      );
      setPayrollAccess(result);
      popup.success("Approval request sent to admin.");
    } catch (err) {
      popup.error("Unable to request approval", err instanceof Error ? err.message : undefined);
    } finally {
      setAccessLoading(false);
    }
  };

  const reviewPayrollRequest = async (request: PayrollAccessRequest, action: "approve" | "reject") => {
    setApprovalLoading(true);
    try {
      await apiRequest(`/api/admin/payroll-access/${encodeURIComponent(request.id)}`, {
        method: "PATCH", body: JSON.stringify({ action })
      });
      popup.success(action === "approve" ? "Payroll access approved." : "Payroll access rejected.");
      await loadApprovalRequests();
    } catch (err) {
      popup.error("Unable to review", err instanceof Error ? err.message : undefined);
    } finally {
      setApprovalLoading(false);
    }
  };

  if (isAccountant && payrollAccess?.access !== "approved") {
    return (
      <>
        <PageHeader title="Salary & Payroll" description="Payroll requires admin approval for accountant sessions." />
        <section className="space-y-5 p-4 md:p-7">
          <div className="max-w-2xl rounded-2xl border border-[#e2e8f0] bg-white p-5 shadow-sm md:p-6">
            <div className="flex items-start gap-4">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[#fff4df] text-[#d79418]"><Clock size={24} /></span>
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-extrabold text-[#1e293b]">Payroll locked</h2>
                <p className="mt-1 text-sm font-medium text-[#64748b]">Accountant payroll access requires admin approval for this session.</p>
                {payrollAccess?.status === "pending" && (
                  <div className="mt-4 rounded-xl border border-[#ffe1ab] bg-[#fff8ea] px-4 py-3 text-sm font-semibold text-[#9f7116]">
                    Request pending since {formatDateTime(payrollAccess.request?.requestedAt)}.
                  </div>
                )}
                {payrollAccess?.status === "rejected" && (
                  <div className="mt-4 rounded-xl border border-[#ffd5da] bg-[#ffebed] px-4 py-3 text-sm font-semibold text-[#c83f4d]">
                    Last request was rejected. Request again.
                  </div>
                )}
                <button className="btn-primary mt-5" onClick={requestPayrollApproval} disabled={accessLoading || payrollAccess?.status === "pending"}>
                  <AlertCircle size={16} /> {accessLoading ? "Requesting..." : "Request Admin Approval"}
                </button>
              </div>
            </div>
          </div>
        </section>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Salary & Payroll"
        description="Generate salary, review deductions, approve payments, and print salary slips."
      />

      <section className="space-y-5 p-4 md:p-7">

        {/* Summary Cards */}
        <div className={`grid gap-4 sm:grid-cols-2 ${hideSalaryFigures ? "lg:grid-cols-2" : "lg:grid-cols-5"}`}>
          <div className="rounded-2xl border border-[#dbeafe] bg-white p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#eff6ff] text-[#2563eb]"><Users size={20} /></span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748b]">Total Staff</p>
                <p className="min-w-0 text-xl font-extrabold leading-tight text-[#1e293b] [overflow-wrap:anywhere]">
                  {summary.staff > 0 ? summary.staff : activeStaffCount ?? 0}
                </p>
                {summary.staff === 0 && activeStaffCount !== null && activeStaffCount > 0 && (
                  <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                    0 generated for {monthLabel(month)}
                  </p>
                )}
              </div>
            </div>
          </div>
          {!hideSalaryFigures && (
          <>
          <div className="rounded-2xl border border-[#dcfce7] bg-white p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#f0fdf4] text-[#16a34a]"><Banknote size={20} /></span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748b]">Gross Salary</p>
                <p className="min-w-0 text-xl font-extrabold leading-tight text-[#1e293b] [overflow-wrap:anywhere]">₹{money(summary.gross)}</p>
              </div>
            </div>
          </div>
          <div className="rounded-2xl border border-[#fef3c7] bg-white p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#fffbeb] text-[#d97706]"><Percent size={20} /></span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748b]">Deductions</p>
                <p className="min-w-0 text-xl font-extrabold leading-tight text-[#1e293b] [overflow-wrap:anywhere]">₹{money(summary.deductions)}</p>
              </div>
            </div>
          </div>
          <div className="rounded-2xl border border-[#dbeafe] bg-white p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#eff6ff] text-[#2563eb]"><CheckCircle size={20} /></span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748b]">Net Payable</p>
                <p className="min-w-0 text-xl font-extrabold leading-tight text-[#1e293b] [overflow-wrap:anywhere]">₹{money(summary.netPayable)}</p>
              </div>
            </div>
          </div>
          <div className="rounded-2xl border border-[#fef2f2] bg-white p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#fef2f2] text-[#dc2626]"><Clock size={20} /></span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748b]">Pending</p>
                <p className="min-w-0 text-xl font-extrabold leading-tight text-[#1e293b] [overflow-wrap:anywhere]">₹{money(summary.pending)}</p>
              </div>
            </div>
          </div>
          </>
          )}
        </div>

        {/* Month Control + Generate */}
        <div className="flex flex-col gap-3 rounded-2xl border border-[#e2e8f0] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <Calendar size={16} className="text-[#64748b]" />
              <input
                type="month"
                className="field w-44"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
              />
            </div>
            {isFutureMonth && (
              <span className="rounded-full bg-[#fef2f2] px-2 py-0.5 text-xs font-bold text-[#dc2626]">
                Future month
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button className="btn-secondary" onClick={() => loadReports()} disabled={loading}>
              <RotateCw size={15} /> Refresh
            </button>
            <button className="btn-secondary" onClick={handleExport} disabled={loading || !filteredReports.length}>
              <Download size={15} /> Export
            </button>
            {payrollPages.salaryGeneration && (
              <button
                className="btn-primary"
                onClick={() => void openGenerateModal()}
                disabled={generating || isFutureMonth}
                title={isFutureMonth ? "Cannot generate payroll for a future month." : ""}
              >
                {generating ? <Loader2 size={16} className="animate-spin" /> : <RotateCw size={16} />}
                {generating ? "Generating..." : "Generate Monthly Salary"}
              </button>
            )}
          </div>
        </div>

        {/* Active Synced Payroll Policy Banner */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#e2e8f0] bg-[#f8fafc] px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-extrabold uppercase tracking-wider text-[#475569]">Active Payroll Rules:</span>
            <span className="rounded-full bg-white px-2.5 py-0.5 font-bold text-[#1e293b] border border-[#e2e8f0]">
              {(salaryRules.payrollCalculationMode ?? "standard_monthly") === "standard_monthly"
                ? "Option A: Base Salary − Deductions"
                : "Option B: Elapsed Till Date"}
            </span>
            <span className="rounded-full bg-white px-2.5 py-0.5 font-bold text-[#1e293b] border border-[#e2e8f0]">
              Unmarked Days: {salaryRules.deductOnlyMarkedAbsent !== false ? "No Deduction" : "Deducted"}
            </span>
            <span className="rounded-full bg-white px-2.5 py-0.5 font-bold text-[#1e293b] border border-[#e2e8f0]">
              CL @ 0 Present: {salaryRules.blockPaidClWhenZeroPresent !== false ? "Unpaid" : "Paid"}
            </span>
            {salaryRules.sandwichLeaveRule && (
              <span className="rounded-full bg-amber-50 px-2.5 py-0.5 font-bold text-amber-800 border border-amber-200">
                Sandwich Rule: ON
              </span>
            )}
          </div>
          {role === "settings_manager" ? (
            <Link href="/admin/portal#payroll-switches" className="font-bold text-[#2563eb] hover:underline">
              Edit Switches →
            </Link>
          ) : (
            <span className="font-semibold text-[#64748b]">Managed by Settings Manager</span>
          )}
        </div>

        {/* Approval Alert */}
        {pendingApprovalsCount > 0 && (
          <div className="flex items-center justify-between rounded-2xl border border-[#fef3c7] bg-[#fffbeb] px-4 py-3">
            <div className="flex items-center gap-2 text-sm font-bold text-[#d97706]">
              <AlertCircle size={16} />
              {pendingApprovalsCount} payroll approval request{pendingApprovalsCount > 1 ? "s" : ""} pending
            </div>
            <button className="btn-secondary text-xs" onClick={() => setActiveTab("approvals")}>
              Review
            </button>
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-1 overflow-x-auto border-b border-[#e2e8f0]">
          {visibleTabs.map((tab) => (
            <button
              key={tab.id}
              className={`whitespace-nowrap px-4 py-2.5 text-sm font-bold transition border-b-2 -mb-px ${
                activeTab === tab.id
                  ? "border-[#2563eb] text-[#2563eb]"
                  : "border-transparent text-[#64748b] hover:text-[#1e293b]"
              }`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
              {(tab.id === "pending" || tab.id === "payroll") && reports.filter((r) => tab.id === "pending" ? !r.paid : false).length > 0 && tab.id === "pending" && (
                <span className="ml-1.5 rounded-full bg-[#fef2f2] px-1.5 py-0.5 text-xs font-bold text-[#dc2626]">
                  {reports.filter((r) => !r.paid).length}
                </span>
              )}
            </button>
          ))}
        </div>

        {(activeTab === "payroll" || activeTab === "pending" || activeTab === "paid") && reports.length > 0 && (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter payroll by staff category">
            {([
              { id: "all", label: "All Staff", count: staffCounts.all },
              { id: "teacher", label: "Teachers", count: staffCounts.teacher },
              { id: "driver", label: "Drivers", count: staffCounts.driver },
              { id: "support", label: "Support Staff", count: staffCounts.support }
            ] as const).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setStaffFilter(chip.id)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold transition ${
                  staffFilter === chip.id
                    ? "border-[#2563eb] bg-[#eff6ff] text-[#2563eb]"
                    : "border-[#e2e8f0] bg-white text-[#64748b] hover:border-[#cbd5e1] hover:text-[#1e293b]"
                }`}
              >
                <span>{chip.label}</span>
                <span className="rounded-full bg-black/5 px-1.5 py-0.5 text-[10px] font-extrabold">{chip.count}</span>
              </button>
            ))}
          </div>
        )}

        {/* Tab Content */}
        {activeTab === "advances" ? (
          <SalaryAdvancesPanel />
        ) : activeTab === "approvals" ? (
          <div className="rounded-2xl border border-[#e2e8f0] bg-white p-4 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-extrabold text-[#1e293b]">Accountant Payroll Approvals</h2>
              <button className="btn-secondary" onClick={loadApprovalRequests} disabled={approvalLoading}>
                <RotateCw size={15} /> Refresh
              </button>
            </div>
            {!canReviewPayrollAccess ? (
              <p className="text-sm font-medium text-[#64748b]">Only super admins can review payroll access requests.</p>
            ) : approvalRequests.length === 0 ? (
              <p className="text-sm font-medium text-[#64748b]">No payroll approval requests.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead className="bg-[#f8fafc] text-xs font-bold uppercase text-[#64748b]">
                    <tr>
                      <th className="px-4 py-3">Accountant</th>
                      <th className="px-4 py-3">Context</th>
                      <th className="px-4 py-3">Requested</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {approvalRequests.map((req) => (
                      <tr key={req.id} className="border-t border-[#f1f5f9]">
                        <td className="px-4 py-3">
                          <span className="block font-bold text-[#1e293b]">{req.accountantName || req.accountantEmail || "Accountant"}</span>
                          <span className="block text-xs font-medium text-[#64748b]">{req.accountantEmail || ""}</span>
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold text-[#64748b]">
                          {req.dateKey ? `Payroll day ${req.dateKey}` : "Payroll approval"}
                        </td>
                        <td className="px-4 py-3 font-medium text-[#64748b]">{formatDateTime(req.requestedAt)}</td>
                        <td className="px-4 py-3">
                          <span className={`rounded-full px-3 py-1 text-xs font-extrabold ${
                            req.status === "approved" ? "bg-[#f0fdf4] text-[#16a34a]" :
                            req.status === "rejected" ? "bg-[#fef2f2] text-[#dc2626]" :
                            "bg-[#fffbeb] text-[#d97706]"
                          }`}>{formatLabel(req.status)}</span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-2">
                            <button className="btn-secondary" onClick={() => reviewPayrollRequest(req, "approve")}
                              disabled={approvalLoading || req.status === "approved"}>
                              <Check size={15} /> Approve
                            </button>
                            <button className="btn-secondary" onClick={() => reviewPayrollRequest(req, "reject")}
                              disabled={approvalLoading || req.status === "rejected"}>
                              <X size={15} /> Reject
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : activeTab === "slips" ? (
          reports.length === 0 && !loading ? (
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-[#e2e8f0] bg-white p-10 text-center shadow-sm">
              <FileText size={40} className="text-[#cbd5e1]" />
              <h3 className="text-base font-extrabold text-[#1e293b]">No salary slips for {monthLabel(month)}</h3>
              <p className="text-sm font-medium text-[#64748b]">Generate salary first to view and print staff salary slips.</p>
            </div>
          ) : (
            <div className="rounded-2xl border border-[#e2e8f0] bg-white p-4 shadow-sm">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-extrabold text-[#1e293b]">Salary Slips · {monthLabel(month)}</h3>
                  <p className="text-xs font-medium text-[#64748b]">Open printable A4 salary slips for any staff member below.</p>
                </div>
                <span className="text-xs font-bold text-[#64748b]">{filteredReports.length} slip{filteredReports.length === 1 ? "" : "s"}</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {filteredReports.map((report) => {
                  const status = statusConfig(report);
                  return (
                    <div key={`slip-${report.teacherId}`} className="flex items-center justify-between gap-3 rounded-xl border border-[#e2e8f0] p-3.5">
                      <div className="min-w-0">
                        <p className="truncate font-bold text-[#1e293b]">{report.teacherName}</p>
                        <p className="truncate text-xs text-[#64748b]">
                          {report.employeeId} · {report.subject || staffCategoryLabel(getReportStaffCategory(report))}
                        </p>
                        <div className="mt-1.5 flex items-center gap-2">
                          <span className="text-sm font-extrabold text-[#1e293b]">₹{money(report.netPayable)}</span>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${status.bg} ${status.text}`}>{status.label}</span>
                        </div>
                      </div>
                      <button className="btn-secondary shrink-0 text-xs" onClick={() => openSlip(report)}>
                        <FileText size={14} /> View Slip
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )
        ) : activeTab === "settings" ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-[#e2e8f0] bg-white p-10 text-center shadow-sm">
            <FileText size={40} className="text-[#cbd5e1]" />
            <h3 className="text-base font-extrabold text-[#1e293b]">Payroll Rules &amp; Switches</h3>
            <p className="text-sm font-medium text-[#64748b]">
              Payroll calculation mode, unmarked-day rules, zero-present CL rule, and payroll page toggles are managed exclusively by the Settings Manager.
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {role === "settings_manager" ? (
                <Link href="/admin/portal#payroll-switches" className="btn-primary mt-1">
                  Open Settings Manager Payroll Switches
                </Link>
              ) : (
                <Link href="/admin/settings" className="btn-secondary mt-1">
                  Open main Settings
                </Link>
              )}
            </div>
          </div>
        ) : filteredReports.length === 0 && !loading ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-[#e2e8f0] bg-white p-10 text-center shadow-sm">
            <FileText size={40} className="text-[#cbd5e1]" />
            <h3 className="text-base font-extrabold text-[#1e293b]">No salary generated for {monthLabel(month)}</h3>
            <p className="text-sm font-medium text-[#64748b]">Generate salary to view payroll records.</p>
            <button className="btn-primary mt-2" onClick={() => void openGenerateModal()} disabled={isFutureMonth}>
              <RotateCw size={16} /> Generate Monthly Salary
            </button>
            {isFutureMonth && (
              <p className="text-xs font-semibold text-[#dc2626]">Cannot generate payroll for a future month.</p>
            )}
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="space-y-3 md:hidden">
              {filteredReports.map((report) => {
                const paidCL = getApprovedPaidCLDays(report);
                const unpaid = getUnpaidAbsentDays(report);
                const isExpanded = expandedId === report.teacherId;
                const status = statusConfig(report);
                return (
                  <div
                    key={report.teacherId}
                    className="rounded-2xl border border-[#e2e8f0] bg-white p-4 shadow-sm"
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setRowMenu({ x: e.clientX, y: e.clientY, items: rowMenuFor(report) });
                    }}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate font-extrabold text-[#1e293b]">{report.teacherName}</p>
                          {(() => {
                            const cat = getReportStaffCategory(report);
                            const badgeStyle =
                              cat === "driver"
                                ? "bg-amber-50 text-amber-700 border-amber-200"
                                : cat === "support"
                                  ? "bg-slate-100 text-slate-700 border-slate-200"
                                  : "bg-indigo-50 text-indigo-700 border-indigo-200";
                            return (
                              <span className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${badgeStyle}`}>
                                {staffCategoryLabel(cat)}
                              </span>
                            );
                          })()}
                        </div>
                        <p className="mt-0.5 truncate text-xs font-medium text-[#64748b]">{report.subject || report.employeeId}</p>
                      </div>
                      <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-extrabold ${status.bg} ${status.text}`}>
                        {status.label}
                      </span>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                      <div><span className="font-semibold text-[#64748b]">Net:</span> <span className="font-bold">₹{money(report.netPayable)}</span></div>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-3 text-xs font-semibold">
                      <span className="text-[#16a34a]">P: {report.presentDays}</span>
                      {paidCL > 0 && <span className="text-[#d97706]">CL: {paidCL}</span>}
                      {unpaid > 0 && <span className="text-[#dc2626]">A: {unpaid}</span>}
                      {(report.unmarkedDays ?? 0) > 0 && (
                        <span className="text-[#475569]">Unmarked: {report.unmarkedDays}</span>
                      )}
                      {report.lateEntries > 0 && <span className="text-[#64748b]">Late: {report.lateEntries}</span>}
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button className="btn-secondary text-xs" onClick={() => setExpandedId(isExpanded ? null : report.teacherId)}>
                        {isExpanded ? "Hide" : "View"} Details
                      </button>
                      <button className="btn-secondary text-xs" disabled={loading} onClick={() => togglePaid(report)}>
                        <CheckCircle size={14} /> {report.paid ? "Paid" : "Mark Paid"}
                      </button>
                      <button className="btn-secondary text-xs" onClick={() => openSlip(report)}>
                        <FileText size={14} /> Slip
                      </button>
                    </div>
                    {isExpanded && (
                      <div className="mt-3 rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-3 text-xs">
                        <p className="mb-2 border-b border-[#e2e8f0] pb-1.5 text-xs font-extrabold text-[#1e293b]">
                          Salary Breakdown for: {report.teacherName} ({report.employeeId})
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                          <span>Working days: <b>{report.totalWorkingDaysInMonth ?? report.workingDays}</b></span>
                          <span>Elapsed: <b>{report.workingDaysElapsed ?? report.workingDays}</b></span>
                          <span>Present: <b>{report.presentDays}</b></span>
                          <span>Paid CL: <b>{paidCL}</b></span>
                          <span>Unpaid absent (LOP): <b className="text-[#dc2626]">{unpaid}</b></span>
                          <span>Unmarked days: <b>{report.unmarkedDays ?? 0}</b></span>
                          <span>Late entries: <b>{report.lateEntries}</b></span>
                          {!hideSalaryFigures && (
                            <span>Daily rate: <b>₹{money(report.perDaySalary)}</b></span>
                          )}
                          <span>Deduction: <b className="text-[#dc2626]">₹{money(report.salaryDeduction)}</b></span>
                          <span>Bonus: <b className="text-[#16a34a]">₹{money(report.bonus)}</b></span>
                          <span>Net payable: <b>₹{money(report.netPayable)}</b></span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop Table — min-width + horizontal scroll so action
                buttons are never squeezed or cut off on narrow screens.
                Right-click any row for the same actions in a menu. */}
            <div className="hidden overflow-x-auto rounded-2xl border border-[#e2e8f0] bg-white shadow-sm md:block">
              <table className="w-full min-w-[1060px] text-left text-sm">
                <thead className="bg-[#f8fafc] text-xs font-bold uppercase text-[#64748b]">
                  <tr>
                    <th className="w-8 px-4 py-3"></th>
                    <th className="px-4 py-3">Staff</th>
                    <th className="px-4 py-3">Department</th>
                    {!hideSalaryFigures && <th className="px-4 py-3">Base Salary</th>}
                    <th className="px-4 py-3">Attendance</th>
                    <th className="px-4 py-3">Deductions</th>
                    <th className="px-4 py-3">Advances</th>
                    <th className="px-4 py-3">Net Payable</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredReports.map((report) => {
                    const paidCL = getApprovedPaidCLDays(report);
                    const unpaid = getUnpaidAbsentDays(report);
                    const isExpanded = expandedId === report.teacherId;
                    const status = statusConfig(report);
                    const isBlocked = !report.paid && isSalaryPaymentBlocked(report);
                    return (
                      <Fragment key={report.teacherId}>
                        <tr
                          className="border-t border-[#f1f5f9]"
                          onContextMenu={(e) => {
                            e.preventDefault();
                            setRowMenu({ x: e.clientX, y: e.clientY, items: rowMenuFor(report) });
                          }}
                        >
                          <td className="px-4 py-3">
                            <button
                              className="rounded p-1 hover:bg-[#f1f5f9]"
                              onClick={() => setExpandedId(isExpanded ? null : report.teacherId)}
                            >
                              {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                            </button>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="font-bold text-[#1e293b]">{report.teacherName}</p>
                              {(() => {
                                const cat = getReportStaffCategory(report);
                                const badgeStyle =
                                  cat === "driver"
                                    ? "bg-amber-50 text-amber-700 border-amber-200"
                                    : cat === "support"
                                      ? "bg-slate-100 text-slate-700 border-slate-200"
                                      : "bg-indigo-50 text-indigo-700 border-indigo-200";
                                return (
                                  <span className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${badgeStyle}`}>
                                    {staffCategoryLabel(cat)}
                                  </span>
                                );
                              })()}
                            </div>
                            <p className="text-xs text-[#64748b]">{report.employeeId}</p>
                          </td>
                          <td className="px-4 py-3 text-[#64748b]">{report.subject || "--"}</td>
                          {!hideSalaryFigures && <td className="px-4 py-3 font-semibold">₹{money(report.baseSalary)}</td>}
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap gap-1.5 text-xs">
                              <span className="rounded-md bg-[#f0fdf4] px-2 py-0.5 font-bold text-[#16a34a]">P: {report.presentDays}</span>
                              {paidCL > 0 && (
                                <span className="rounded-md bg-[#fffbeb] px-2 py-0.5 font-bold text-[#d97706]">CL: {paidCL}</span>
                              )}
                              <span className={`rounded-md px-2 py-0.5 font-bold ${unpaid > 0 ? "bg-[#fef2f2] text-[#dc2626]" : "bg-[#f1f5f9] text-[#64748b]"}`}>
                                A: {unpaid}
                              </span>
                              {(report.unmarkedDays ?? 0) > 0 && (
                                <span className="rounded-md bg-[#eef2ff] px-2 py-0.5 font-bold text-[#4338ca]">
                                  Unmarked: {report.unmarkedDays}
                                </span>
                              )}
                              {report.lateEntries > 0 && (
                                <span className="rounded-md bg-[#f1f5f9] px-2 py-0.5 font-bold text-[#64748b]">Late: {report.lateEntries}</span>
                              )}
                            </div>
                          </td>
                          <td className={`px-4 py-3 font-semibold ${report.salaryDeduction > 0 ? "text-[#dc2626]" : "text-[#64748b]"}`}>
                            ₹{money(report.salaryDeduction)}
                          </td>
                          <td className="px-4 py-3 text-[#64748b]">
                            {getAdvanceDeduction(report) > 0 ? (
                              <span className="font-semibold text-[#dc2626]">-₹{money(getAdvanceDeduction(report))}</span>
                            ) : (
                              "--"
                            )}
                          </td>
                          <td className="px-4 py-3 font-extrabold text-[#1e293b]">{hideSalaryFigures ? "Restricted" : `₹${money(report.netPayable)}`}</td>
                          <td className="px-4 py-3">
                            <span className={`rounded-full px-2.5 py-1 text-xs font-extrabold ${status.bg} ${status.text}`}>
                              {status.label}
                            </span>
                            {isBlocked && (
                              <p className="mt-1 text-[11px] font-semibold text-[#dc2626]">
                                {report.salaryStatus === "Attendance Missing" ? "Missing data" : "Invalid calc"}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex justify-end gap-1.5">
                              <button
                                className="btn-secondary text-xs"
                                onClick={() => setExpandedId(isExpanded ? null : report.teacherId)}
                              >
                                {isExpanded ? "Hide" : "View"}
                              </button>
                              <button
                                className="btn-secondary text-xs"
                                disabled={loading || isBlocked}
                                onClick={() => togglePaid(report)}
                              >
                                <CheckCircle size={13} /> {report.paid ? "Paid" : "Pay"}
                              </button>
                              <button className="btn-secondary text-xs" onClick={() => openSlip(report)}>
                                <FileText size={13} /> Slip
                              </button>
                            </div>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr key={`detail-${report.teacherId}`} className="border-t border-[#e2e8f0] bg-[#f8fafc]">
                            <td colSpan={hideSalaryFigures ? 9 : 10} className="px-6 py-4">
                              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#e2e8f0] pb-2">
                                <p className="text-sm font-extrabold text-[#1e293b]">
                                  Salary Breakdown for: {report.teacherName} ({report.employeeId})
                                </p>
                                {!hideSalaryFigures && (
                                  <p className="text-xs font-semibold text-[#475569]">
                                    Formula: Base ₹{money(report.baseSalary)} − Deductions ₹{money(report.salaryDeduction)}
                                    {getAdvanceDeduction(report) > 0 ? ` − Advances ₹${money(getAdvanceDeduction(report))}` : ""}
                                    {report.bonus > 0 ? ` + Bonus ₹${money(report.bonus)}` : ""} = <b>₹{money(report.netPayable)}</b>
                                  </p>
                                )}
                              </div>
                              <div className="grid gap-x-8 gap-y-2 sm:grid-cols-2 lg:grid-cols-4">
                                <div>
                                  <p className="text-[11px] font-semibold uppercase text-[#64748b]">Total Working Days</p>
                                  <p className="font-bold text-[#1e293b]">{report.totalWorkingDaysInMonth ?? report.workingDays}</p>
                                </div>
                                <div>
                                  <p className="text-[11px] font-semibold uppercase text-[#64748b]">Elapsed Working Days</p>
                                  <p className="font-bold text-[#1e293b]">{report.workingDaysElapsed ?? report.workingDays}</p>
                                </div>
                                <div>
                                  <p className="text-[11px] font-semibold uppercase text-[#64748b]">Present Days</p>
                                  <p className="font-bold text-[#16a34a]">{report.presentDays}</p>
                                </div>
                                <div>
                                  <p className="text-[11px] font-semibold uppercase text-[#64748b]">Approved Paid Leave / CL</p>
                                  <p className="font-bold text-[#d97706]">{paidCL}</p>
                                </div>
                                <div>
                                  <p className="text-[11px] font-semibold uppercase text-[#64748b]">Unpaid Absent Days</p>
                                  <p className={`font-bold ${unpaid > 0 ? "text-[#dc2626]" : "text-[#16a34a]"}`}>{unpaid}</p>
                                </div>
                                <div>
                                  <p className="text-[11px] font-semibold uppercase text-[#64748b]">Unmarked Days</p>
                                  <p className="font-bold text-[#4338ca]">{report.unmarkedDays ?? 0}</p>
                                </div>
                                <div>
                                  <p className="text-[11px] font-semibold uppercase text-[#64748b]">Late Count</p>
                                  <p className="font-bold text-[#1e293b]">{report.lateEntries}</p>
                                </div>
                                {!hideSalaryFigures && (
                                  <div>
                                    <p className="text-[11px] font-semibold uppercase text-[#64748b]">Daily Rate</p>
                                    <p className="font-bold text-[#1e293b]">₹{money(report.perDaySalary)}</p>
                                  </div>
                                )}
                                <div>
                                  <p className="text-[11px] font-semibold uppercase text-[#64748b]">Attendance Deduction</p>
                                  <p className={`font-bold ${report.salaryDeduction > 0 ? "text-[#dc2626]" : "text-[#16a34a]"}`}>
                                    -₹{money(report.salaryDeduction)}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-[11px] font-semibold uppercase text-[#64748b]">Bonus</p>
                                  <p className="font-bold text-[#16a34a]">+₹{money(report.bonus)}</p>
                                </div>
                                <div>
                                  <p className="text-[11px] font-semibold uppercase text-[#64748b]">Advance Deduction</p>
                                  <p className={`font-bold ${getAdvanceDeduction(report) > 0 ? "text-[#dc2626]" : "text-[#64748b]"}`}>
                                    {getAdvanceDeduction(report) > 0 ? `-₹${money(getAdvanceDeduction(report))}` : "₹0"}
                                  </p>
                                </div>
                                <div className="sm:col-span-2 lg:col-span-2">
                                  <p className="text-[11px] font-semibold uppercase text-[#64748b]">Final Net Payable</p>
                                  <p className="text-2xl font-extrabold text-[#1e293b]">{hideSalaryFigures ? "Restricted" : `₹${money(report.netPayable)}`}</p>
                                </div>
                              </div>
                              {report.absentDates && report.absentDates.length > 0 && (
                                <p className="mt-3 text-xs font-medium text-[#64748b]">
                                  Absent dates: {report.absentDates.join(", ")}
                                </p>
                              )}
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <RowContextMenu menu={rowMenu} onClose={() => setRowMenu(null)} />

      {/* Generate Salary Modal (portaled: paints above sidebars) */}
      {showGenerateModal && (
        <OverlayPortal>
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-card p-6 text-card-foreground shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-[#1e293b]">Generate Salary for {monthLabel(month)}?</h2>
              <button className="rounded p-1 hover:bg-[#f1f5f9]" onClick={() => setShowGenerateModal(false)}>
                <X size={20} />
              </button>
            </div>
            <div className="space-y-3 rounded-xl bg-[#f8fafc] p-4 text-sm">
              {previewLoading ? (
                <p className="flex items-center gap-2 py-4 text-sm font-semibold text-[#64748b]">
                  <Loader2 size={16} className="animate-spin" /> Loading payroll summary…
                </p>
              ) : preview ? (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-[#64748b]">Active staff members</span>
                    <span className="font-bold">{preview.activeStaff}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#64748b]">Total working days (month)</span>
                    <span className="font-bold">{preview.totalWorkingDays} days</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#64748b]">Elapsed working days</span>
                    <span className="font-bold">{preview.elapsedWorkingDays} days</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#64748b]">Holidays excluded</span>
                    <span className="font-bold" title={preview.holidayNames.join(", ") || undefined}>
                      {preview.holidays}{preview.holidayNames.length > 0 ? ` (${preview.holidayNames.slice(0, 3).join(", ")}${preview.holidayNames.length > 3 ? "…" : ""})` : ""}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#64748b]">Existing records</span>
                    <span className="font-bold">{preview.existingRecords}</span>
                  </div>
                </>
              ) : (
                <p className="py-2 text-sm font-semibold text-[#dc2626]">Preview unavailable — you can still generate, or cancel and retry.</p>
              )}
              <hr className="border-[#e2e8f0]" />
              <div className="space-y-1">
                <p className="flex items-center gap-2 text-xs font-medium text-[#16a34a]">
                  <CheckCircle size={14} /> Future days will not be counted as absent
                </p>
                <p className="flex items-center gap-2 text-xs font-medium text-[#64748b]">
                  <CheckCircle size={14} /> Only working days up to today are considered
                </p>
                <p className="flex items-center gap-2 text-xs font-medium text-[#64748b]">
                  <CheckCircle size={14} /> Existing generated salaries will not be duplicated
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-3">
              <button className="btn-secondary" onClick={() => setShowGenerateModal(false)}>Cancel</button>
              <button
                className="btn-primary"
                onClick={generateSalary}
                disabled={generating || previewLoading}
              >
                {generating ? <Loader2 size={16} className="animate-spin" /> : <RotateCw size={16} />}
                {generating ? "Generating..." : "Generate Salary"}
              </button>
            </div>
          </div>
        </div>
        </OverlayPortal>
      )}

      {slipReport && (
        <SalarySlipPrint
          report={slipReport}
          monthLabel={monthLabel(slipReport.month)}
          hideSalaryFigures={hideSalaryFigures}
          onClose={() => setSlipReport(null)}
        />
      )}
    </>
  );
}
