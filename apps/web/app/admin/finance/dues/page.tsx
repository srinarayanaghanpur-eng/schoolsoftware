"use client";

import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { DataExportBar, type ExportColumn } from "@/components/DataExportBar";
import OverlayPortal from "@/components/OverlayPortal";
import { usePopup } from "@/components/CenterPopup";
import { useAcademicYears } from "@/components/AcademicYearContext";
import { useAdminSession } from "@/components/AdminSessionContext";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";
import { numberToIndianWords } from "@/lib/amountInWords";
import {
  MESSAGE_PRESET_TEMPLATES,
  groupRecipientsByParentPhone,
  renderCommunicationTemplate
} from "@/lib/communications";
import {
  buildFeeReminderMessage,
  openGoogleMessagesReminder,
  openWhatsAppReminder
} from "@/lib/feeReminderHelpers";
import { CLASS_SELECTOR_CLASSES } from "@/lib/studentClasses";
import { SCHOOL_CONTACT } from "@sri-narayana/shared";
import {
  Bell,
  ChevronDown,
  ChevronRight,
  Eye,
  FileStack,
  FlaskConical,
  Loader2,
  MessageCircle,
  MessageSquare,
  Play,
  Printer,
  RefreshCw,
  Send,
  Settings2,
  Square,
  Users,
  X
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

type DueBasis = "current_month" | "till_this_month" | "full_outstanding";
type DuesTab = "dues" | "slips" | "auto";
type QuickSendMethod = "openwa" | "whatsapp_web" | "google_messages";

type DueStudent = {
  id: string;
  name: string;
  phone?: string;
  parentName?: string;
  due: number;
  fullDue?: number;
};

type ClassDues = {
  className: string;
  studentCount: number;
  totalDue: number;
  students: DueStudent[];
};

type DueSlip = {
  id: string;
  slipNumber: string;
  studentName: string;
  admissionNumber: string;
  className: string;
  section: string;
  amount: number;
  dueDate: string;
  status: string;
};

type FeeTypeDue = {
  id: string;
  feeType: string;
  totalFee: number;
  paidAmount: number;
  concessionAmount: number;
  dueAmount: number;
  dueDate: string | null;
};

type StudentFeeDetail = {
  id: string;
  studentName: string;
  admissionNumber: string;
  rollNumber: string;
  parentName: string;
  parentMobile: string;
  className: string;
  sectionName: string;
  totalDue: number;
  totalFee: number;
  paidAmount: number;
  concessionAmount: number;
  lastPaymentDate: string | null;
  feeTypes: FeeTypeDue[];
};

type AutoDashboardData = {
  totalDueStudents: number;
  totalDueAmount: number;
  remindersSentToday: number;
  remindersFailedToday: number;
  remindersPending: number;
  remindersProcessing: number;
  channelWiseReport: { whatsapp: { sent: number; failed: number }; sms: { sent: number; failed: number } };
  deliveryStatusReport: { sent: number; failed: number; pending: number; skipped: number; duplicate: number };
};

function inr(n: number) {
  return `₹${(n || 0).toLocaleString("en-IN")}`;
}

function isoDate(offsetDays = 7) {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

function sanitizePhone(phone: string): string {
  return phone.replace(/\D/g, "").replace(/^0+/, "");
}

export default function DuesPage() {
  const { hasPermission: dynamicHasPermission } = useAdminSession();
  const { selectedYear } = useAcademicYears();
  const popup = usePopup();

  const [tab, setTab] = useState<DuesTab>("dues");
  const [classes, setClasses] = useState<ClassDues[]>([]);
  const [grand, setGrand] = useState(0);
  const [dueBasis, setDueBasis] = useState<DueBasis>("full_outstanding");
  const [hasLoadedDues, setHasLoadedDues] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const [classFilter, setClassFilter] = useState("");
  const [search, setSearch] = useState("");
  const [combineSiblings, setCombineSiblings] = useState(false);
  const [sendMethod, setSendMethod] = useState<QuickSendMethod>("openwa");
  const [template, setTemplate] = useState<string>(MESSAGE_PRESET_TEMPLATES[0].body);
  const [showTemplateEditor, setShowTemplateEditor] = useState(false);
  const [sendingKey, setSendingKey] = useState<string | null>(null);

  // Due slips state (loaded on demand)
  const [slips, setSlips] = useState<DueSlip[]>([]);
  const [slipsLoaded, setSlipsLoaded] = useState(false);
  const [slipsLoading, setSlipsLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [slipClassId, setSlipClassId] = useState("");
  const [slipDueDate, setSlipDueDate] = useState(isoDate());

  // Fee breakdown modal state
  const [detailLoading, setDetailLoading] = useState(false);
  const [studentDetail, setStudentDetail] = useState<StudentFeeDetail | null>(null);
  const [selectedFeeId, setSelectedFeeId] = useState("all");
  const [customModalMessage, setCustomModalMessage] = useState("");

  // Auto reminder dashboard state (loaded on demand)
  const [autoData, setAutoData] = useState<AutoDashboardData | null>(null);
  const [autoLoading, setAutoLoading] = useState(false);
  const [autoActionLoading, setAutoActionLoading] = useState("");

  const canGenerate = dynamicHasPermission("fees.create");
  const canSendComms = dynamicHasPermission("communication.create") || canGenerate;
  const canViewAuto = dynamicHasPermission("fee_reminders.view");
  const canEditAuto = dynamicHasPermission("fee_reminders.create") || canGenerate;

  useEffect(() => {
    if (typeof window === "undefined") return;
    const param = new URLSearchParams(window.location.search).get("tab");
    if (param === "slips" || param === "auto" || param === "dues") {
      setTab(param);
    }
  }, []);

  // Reset loaded flags when academic year switches so no stale reads happen automatically
  useEffect(() => {
    setHasLoadedDues(false);
    setClasses([]);
    setGrand(0);
    setAutoData(null);
  }, [selectedYear?.id]);

  const loadDues = async (overrideBasis?: DueBasis) => {
    if (!selectedYear?.id) {
      setError("Select an academic year first.");
      return;
    }
    const targetBasis = overrideBasis ?? dueBasis;
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        academicYearId: selectedYear.id,
        pageSize: "200",
        dueBasis: targetBasis
      });
      if (classFilter) params.set("classId", classFilter);
      const r = await adminApiRequest<{ classes: ClassDues[]; grandTotalDue: number }>(
        `/api/admin/finance/dues?${params}`,
        undefined,
        { fresh: true }
      );
      setClasses(r.classes ?? []);
      setGrand(r.grandTotalDue ?? 0);
      setHasLoadedDues(true);
    } catch (e) {
      setError(e instanceof AdminApiError ? e.message : "Failed to load dues");
    } finally {
      setLoading(false);
    }
  };

  const handleBasisChange = (basis: DueBasis) => {
    setDueBasis(basis);
    if (hasLoadedDues) {
      void loadDues(basis);
    }
  };

  const loadSlips = async () => {
    setSlipsLoading(true);
    try {
      const data = await adminApiRequest<{ slips: DueSlip[] }>("/api/admin/finance/due-slips", undefined, {
        fresh: true
      });
      setSlips(data.slips ?? []);
      setSlipsLoaded(true);
    } catch (err) {
      popup.error("Could not load slips", err instanceof AdminApiError ? err.message : "Please try again.");
    } finally {
      setSlipsLoading(false);
    }
  };

  const generateSlips = async () => {
    if (!selectedYear?.id) {
      popup.error("Select an academic year");
      return;
    }
    setGenerating(true);
    try {
      const result = await adminApiRequest<{ generated: number }>("/api/admin/finance/due-slips", {
        method: "POST",
        body: JSON.stringify({ academicYearId: selectedYear.id, classId: slipClassId, dueDate: slipDueDate })
      });
      if (result.generated === 0) popup.info("No outstanding students", "Nothing to generate for this selection.");
      else popup.success("Due slips generated", `${result.generated} slip(s) ready.`);
      await loadSlips();
    } catch (err) {
      popup.error("Could not generate", err instanceof AdminApiError ? err.message : "Please try again.");
    } finally {
      setGenerating(false);
    }
  };

  const filteredClasses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return classes
      .filter((c) => !classFilter || c.className.toLowerCase() === classFilter.toLowerCase())
      .map((c) => {
        if (!q) return c;
        const students = c.students.filter(
          (s) =>
            s.name.toLowerCase().includes(q) ||
            (s.parentName || "").toLowerCase().includes(q) ||
            (s.phone || "").includes(q)
        );
        return {
          ...c,
          students,
          studentCount: students.length,
          totalDue: students.reduce((sum, s) => sum + (Number(s.due) || 0), 0)
        };
      })
      .filter((c) => c.students.length > 0);
  }, [classes, classFilter, search]);

  const flatExportRows = useMemo(
    () =>
      filteredClasses.flatMap((c) =>
        c.students.map((s) => ({
          className: c.className,
          studentName: s.name,
          parentName: s.parentName || "",
          phone: s.phone || "",
          basisDue: s.due,
          fullDue: s.fullDue ?? s.due
        }))
      ),
    [filteredClasses]
  );

  const exportColumns: ExportColumn<(typeof flatExportRows)[number]>[] = [
    { header: "Class", accessor: (r) => r.className },
    { header: "Student Name", accessor: (r) => r.studentName },
    { header: "Parent Name", accessor: (r) => r.parentName },
    { header: "Mobile", accessor: (r) => r.phone },
    { header: "Basis Due (INR)", accessor: (r) => r.basisDue },
    { header: "Full Outstanding (INR)", accessor: (r) => r.fullDue }
  ];

  const sendToTargets = async (
    targetStudents: Array<{ className: string; student: DueStudent }>,
    key: string,
    overrideMethod?: QuickSendMethod
  ) => {
    const method = overrideMethod ?? sendMethod;
    const withPhone = targetStudents.filter((item) => Boolean(sanitizePhone(item.student.phone || "")));
    if (withPhone.length === 0) {
      popup.error("No phone numbers", "Selected students do not have a valid mobile number.");
      return;
    }

    const rawRecipients = withPhone.map(({ className, student }) => ({
      studentId: student.id,
      studentName: student.name,
      parentName: student.parentName || "Parent",
      className,
      dueAmount: student.due,
      phone: student.phone || ""
    }));

    const prepared = combineSiblings ? groupRecipientsByParentPhone(rawRecipients) : rawRecipients;

    if (method === "whatsapp_web" || method === "google_messages") {
      if (prepared.length > 1) {
        popup.info(
          "Single-recipient browser launch",
          "Opening message for the first student. Switch method to OpenWA for 1-click class batches."
        );
      }
      const first = prepared[0];
      const msgText = renderCommunicationTemplate(template, {
        studentName: first.studentName,
        parentName: first.parentName,
        className: first.className,
        dueAmount: first.dueAmount
      });
      if (method === "whatsapp_web") {
        openWhatsAppReminder(first.phone, msgText);
        popup.success("WhatsApp opened", `Draft opened for ${first.studentName}.`);
      } else {
        await openGoogleMessagesReminder(first.phone, msgText);
        popup.success("Copied to clipboard", `Message copied for ${first.studentName}; paste into Google Messages.`);
      }
      return;
    }

    setSendingKey(key);
    try {
      const res = await adminApiRequest<{ ok: boolean; sentCount: number; failedCount: number }>(
        "/api/admin/openwa/send",
        {
          method: "POST",
          body: JSON.stringify({
            message: template,
            recipients: prepared.slice(0, 100).map((r) => ({
              studentId: r.studentId,
              name: r.studentName,
              parentName: r.parentName || "Parent",
              className: r.className || "",
              dueAmount: r.dueAmount ?? 0,
              phone: r.phone
            }))
          })
        }
      );
      popup.success(
        "OpenWA Reminders Processed",
        `Sent: ${res.sentCount ?? 0} · Failed: ${res.failedCount ?? 0}${
          combineSiblings ? " (Siblings merged by parent phone)" : ""
        }`
      );
    } catch (err) {
      popup.error("OpenWA Send Failed", err instanceof AdminApiError ? err.message : "Could not reach OpenWA Gateway.");
    } finally {
      setSendingKey(null);
    }
  };

  const openBreakdownModal = async (studentId: string) => {
    if (!selectedYear?.id) return;
    setDetailLoading(true);
    setStudentDetail(null);
    try {
      const params = new URLSearchParams({ academicYearId: selectedYear.id, studentId });
      const res = await adminApiRequest<{ student: StudentFeeDetail }>(
        `/api/admin/finance/reminders?${params}`,
        undefined,
        { fresh: true }
      );
      setStudentDetail(res.student);
      const firstFee = res.student.feeTypes[0];
      setSelectedFeeId(firstFee?.id ?? "all");
      const feeObj = firstFee
        ? { feeType: firstFee.feeType, dueAmount: firstFee.dueAmount }
        : { feeType: "All Pending Fees", dueAmount: res.student.totalDue };
      setCustomModalMessage(
        buildFeeReminderMessage(
          {
            studentName: res.student.studentName,
            parentName: res.student.parentName,
            className: res.student.className,
            sectionName: res.student.sectionName
          },
          feeObj
        )
      );
    } catch (err) {
      popup.error("Failed to load breakdown", err instanceof AdminApiError ? err.message : "Try again.");
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSelectBreakdownFee = (feeId: string) => {
    setSelectedFeeId(feeId);
    if (!studentDetail) return;
    const chosen =
      feeId === "all"
        ? { feeType: "All Pending Fees", dueAmount: studentDetail.totalDue }
        : studentDetail.feeTypes.find((f) => f.id === feeId) || {
            feeType: "All Pending Fees",
            dueAmount: studentDetail.totalDue
          };
    setCustomModalMessage(
      buildFeeReminderMessage(
        {
          studentName: studentDetail.studentName,
          parentName: studentDetail.parentName,
          className: studentDetail.className,
          sectionName: studentDetail.sectionName
        },
        chosen
      )
    );
  };

  const loadAutoDashboard = async () => {
    if (!selectedYear?.id) return;
    setAutoLoading(true);
    try {
      const params = new URLSearchParams({ academicYearId: selectedYear.id });
      const res = await adminApiRequest<AutoDashboardData>(`/api/admin/fee-reminder-dashboard?${params}`, undefined, {
        fresh: true
      });
      setAutoData(res);
    } catch (err) {
      popup.error("Auto-Reminder load failed", err instanceof AdminApiError ? err.message : "Try again.");
    } finally {
      setAutoLoading(false);
    }
  };

  const runAutoAction = async (action: string) => {
    if (!selectedYear?.id) return;
    setAutoActionLoading(action);
    try {
      let studentId: string | undefined;
      if (action === "test_reminder") {
        const list = await adminApiRequest<{ data?: Array<{ id: string }> }>(
          `/api/admin/students?academicYearId=${encodeURIComponent(selectedYear.id)}&pageSize=1`
        );
        studentId = list.data?.[0]?.id;
        if (!studentId) throw new Error("No active student found in this year.");
      }
      await adminApiRequest("/api/admin/fee-reminder-action", {
        method: "POST",
        body: JSON.stringify({ academicYearId: selectedYear.id, action, ...(studentId ? { studentId } : {}) })
      });
      popup.success("Action completed", `Auto-reminder action "${action}" finished.`);
      await loadAutoDashboard();
    } catch (err) {
      popup.error(
        "Action failed",
        err instanceof AdminApiError || err instanceof Error ? err.message : "Could not complete action."
      );
    } finally {
      setAutoActionLoading("");
    }
  };

  if (!dynamicHasPermission("fees.view")) {
    return (
      <section className="p-7">
        <div className="card p-5 font-semibold text-[#ed515d]">Access denied.</div>
      </section>
    );
  }

  return (
    <>
      <style>{`
        .due-slip-print { width: 210mm; min-height: 148mm; padding: 12mm 14mm; background: #fff; color: #000; font-size: 11.5pt; font-family: Arial, Helvetica, sans-serif; }
        .due-slip-print + .due-slip-print { page-break-before: always; }
        .due-slip-print table { width: 100%; border-collapse: collapse; }
        .due-slip-print th, .due-slip-print td { border: 1px solid #000; padding: 2mm 3mm; text-align: left; }
        .due-slip-print .due-slip-amount { text-align: right; }
        @media print {
          @page { size: A4 portrait; margin: 0; }
          body * { visibility: hidden; }
          .due-slip-print-area, .due-slip-print-area * { visibility: visible; }
          .due-slip-print-area { position: absolute; left: 0; top: 0; width: 100%; }
        }
      `}</style>

      <PageHeader
        title="Dues, Due Slips & Reminders"
        description="Class-wise fee dues, fee-head breakdown, printable due slips, and instant OpenWA / SMS / wa.me reminders."
        action={
          <Link
            href="/admin/communications?tab=openwa"
            className="btn-secondary inline-flex items-center gap-2 text-xs font-bold"
          >
            <Settings2 size={15} /> OpenWA & SMS Gateway Config
          </Link>
        }
      />

      <div className="due-slip-print-area hidden print:block">
        {slips.map((slip) => (
          <article key={slip.id} className="due-slip-print">
            <div className="flex items-center gap-4 border-b-2 border-black pb-3">
              <img src="/sri-narayana-high-school-logo.jpg" alt="" className="h-16 w-16 shrink-0 object-contain" />
              <div className="min-w-0 flex-1 text-center">
                <h1 className="text-[17pt] font-bold leading-tight">{SCHOOL_CONTACT.name.toUpperCase()}</h1>
                <p className="text-[10pt]">{SCHOOL_CONTACT.address}</p>
                <p className="text-[10pt]">Ph: {SCHOOL_CONTACT.phone}</p>
              </div>
            </div>

            <h2 className="mt-4 text-center text-[13pt] font-bold tracking-wide">FEE DUE SLIP</h2>

            <div className="mt-3 grid grid-cols-2 gap-x-8 gap-y-1.5">
              <div>Slip No.: <b>{slip.slipNumber}</b></div>
              <div>Due Date: <b>{slip.dueDate || "—"}</b></div>
              <div>Student Name: <b>{slip.studentName}</b></div>
              <div>Class: <b>{slip.className}{slip.section ? `-${slip.section}` : ""}</b></div>
              <div>Admission No.: <b>{slip.admissionNumber}</b></div>
              <div>Status: <b>{slip.status || "Pending"}</b></div>
            </div>

            <table className="mt-3">
              <thead>
                <tr>
                  <th>Fee Particulars</th>
                  <th className="due-slip-amount">Total (₹)</th>
                  <th className="due-slip-amount">Paid (₹)</th>
                  <th className="due-slip-amount">Due (₹)</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Outstanding fees</td>
                  <td className="due-slip-amount">{inr(Number(slip.amount) || 0)}</td>
                  <td className="due-slip-amount">{inr(0)}</td>
                  <td className="due-slip-amount">{inr(Number(slip.amount) || 0)}</td>
                </tr>
                <tr>
                  <td className="font-bold">TOTAL DUE</td>
                  <td className="due-slip-amount font-bold">{inr(Number(slip.amount) || 0)}</td>
                  <td className="due-slip-amount font-bold">{inr(0)}</td>
                  <td className="due-slip-amount font-bold">{inr(Number(slip.amount) || 0)}</td>
                </tr>
              </tbody>
            </table>

            <p className="mt-3">Amount due in words: <b>{numberToIndianWords(Number(slip.amount) || 0)}</b></p>
            <p className="mt-1">Please pay the due amount on or before <b>{slip.dueDate || "the due date"}</b>.</p>

            <div className="mt-10 flex justify-between gap-6 text-center text-[10pt]">
              <div className="flex-1 border-t border-black pt-1.5">Parent Signature</div>
              <div className="flex-1 border-t border-black pt-1.5">Accountant</div>
            </div>

            <p className="mt-6 text-center text-[9pt]">Computer-generated Fee Due Slip · Please pay at office counter or Parent Portal.</p>
          </article>
        ))}
      </div>

      <section className="space-y-4 p-4 md:p-7">
        {!selectedYear?.id && (
          <div className="card p-5 text-sm font-semibold text-[#7d86a8]">
            Select an academic year in the top bar before loading dues.
          </div>
        )}
        {error && (
          <div className="card border-l-4 border-l-[#ed515d] p-4 text-sm font-semibold text-[#ed515d]">{error}</div>
        )}

        {/* Section Tabs */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab("dues")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition ${
              tab === "dues"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "border border-border bg-card text-muted-foreground hover:text-foreground"
            }`}
          >
            <Users size={15} /> Class-Wise Dues & Send
          </button>
          <button
            type="button"
            onClick={() => setTab("slips")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition ${
              tab === "slips"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "border border-border bg-card text-muted-foreground hover:text-foreground"
            }`}
          >
            <FileStack size={15} /> Due Slips & Printing
          </button>
          {canViewAuto && (
            <button
              type="button"
              onClick={() => setTab("auto")}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition ${
                tab === "auto"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "border border-border bg-card text-muted-foreground hover:text-foreground"
              }`}
            >
              <Bell size={15} /> Auto Rules & Queue
            </button>
          )}
        </div>

        {/* TAB 1: CLASS-WISE DUES & REMINDERS */}
        {tab === "dues" && (
          <>
            <div className="card space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    {dueBasis === "current_month"
                      ? "Current Month Due Estimate"
                      : dueBasis === "till_this_month"
                        ? "Till This Month Accrued Due"
                        : "Full Academic Year Outstanding"}
                  </span>
                  <span className="mt-1 block text-2xl font-extrabold text-[#e29813]">
                    {hasLoadedDues ? inr(grand) : "Not loaded"}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-xl border border-border bg-muted/40 p-1">
                    {(
                      [
                        { id: "current_month", label: "Current Month" },
                        { id: "till_this_month", label: "Till This Month" },
                        { id: "full_outstanding", label: "Full Outstanding" }
                      ] as const
                    ).map((basis) => (
                      <button
                        key={basis.id}
                        type="button"
                        onClick={() => handleBasisChange(basis.id)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                          dueBasis === basis.id
                            ? "bg-primary text-primary-foreground shadow-xs"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {basis.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="btn-primary inline-flex items-center gap-2"
                    onClick={() => void loadDues()}
                    disabled={loading || !selectedYear?.id}
                  >
                    <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
                    {loading ? "Loading Dues…" : hasLoadedDues ? "Refresh Dues" : "Load Dues"}
                  </button>
                  {hasLoadedDues && (
                    <DataExportBar
                      rows={flatExportRows}
                      columns={exportColumns}
                      filename={`fee-dues-${dueBasis}`}
                      sheetName="Outstanding Dues"
                    />
                  )}
                </div>
              </div>

              {/* Filter + Send Channel Controls */}
              <div className="grid gap-3 border-t border-border/60 pt-4 sm:grid-cols-2 lg:grid-cols-4">
                <label className="text-xs font-bold text-muted-foreground">
                  Filter Class
                  <select
                    className="field mt-1"
                    value={classFilter}
                    onChange={(e) => setClassFilter(e.target.value)}
                  >
                    <option value="">All Classes</option>
                    {CLASS_SELECTOR_CLASSES.map((c) => (
                      <option key={c.id} value={c.label}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-bold text-muted-foreground">
                  Search Student / Parent / Phone
                  <input
                    className="field mt-1"
                    placeholder="Type name or mobile…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </label>
                <label className="text-xs font-bold text-muted-foreground">
                  Quick Send Method (Class / Row)
                  <select
                    className="field mt-1"
                    value={sendMethod}
                    onChange={(e) => setSendMethod(e.target.value as QuickSendMethod)}
                  >
                    <option value="openwa">OpenWA Bot (Direct Batch)</option>
                    <option value="whatsapp_web">WhatsApp Web (wa.me)</option>
                    <option value="google_messages">Google Messages SMS</option>
                  </select>
                </label>
                <div className="flex flex-col justify-end gap-1.5">
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-bold text-foreground">
                    <input
                      type="checkbox"
                      checked={combineSiblings}
                      onChange={(e) => setCombineSiblings(e.target.checked)}
                    />
                    Combine Siblings (1 msg per parent)
                  </label>
                  <button
                    type="button"
                    className="text-left text-xs font-bold text-primary hover:underline"
                    onClick={() => setShowTemplateEditor((v) => !v)}
                  >
                    {showTemplateEditor ? "Hide Reminder Template ▲" : "Edit Auto-Generated Template ▼"}
                  </button>
                </div>
              </div>

              {showTemplateEditor && (
                <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold text-muted-foreground">Presets:</span>
                    {MESSAGE_PRESET_TEMPLATES.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setTemplate(preset.body)}
                        className="rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-semibold hover:bg-muted"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  <textarea
                    rows={3}
                    className="field w-full text-xs"
                    value={template}
                    onChange={(e) => setTemplate(e.target.value)}
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Supported merge tags: [parent_name], [student_name], [class], [due_amount], [school_name], [date]
                  </p>
                </div>
              )}
            </div>

            {!hasLoadedDues && !loading && (
              <div className="card p-8 text-center">
                <p className="text-sm font-semibold text-foreground">
                  Dues list is paused until you click Load Dues (saves Firestore reads).
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Choose Due Basis or Class filter above, then click Load Dues to inspect class-wise dues and send reminders.
                </p>
                <button
                  type="button"
                  className="btn-primary mt-4 inline-flex items-center gap-2"
                  onClick={() => void loadDues()}
                  disabled={!selectedYear?.id}
                >
                  <RefreshCw size={15} /> Load Class-Wise Dues
                </button>
              </div>
            )}

            {hasLoadedDues && (
              <div className="space-y-3">
                {loading ? (
                  <div className="card p-8 text-center text-muted-foreground">Loading class-wise dues…</div>
                ) : filteredClasses.length === 0 ? (
                  <div className="card p-8 text-center text-muted-foreground">No outstanding dues match your filter 🎉</div>
                ) : (
                  filteredClasses.map((c) => (
                    <div key={c.className} className="card overflow-hidden">
                      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 hover:bg-muted/30">
                        <button
                          type="button"
                          onClick={() => setOpen(open === c.className ? null : c.className)}
                          className="flex flex-1 items-center justify-between text-left"
                        >
                          <span className="flex items-center gap-2 font-bold text-foreground">
                            {open === c.className ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                            Class {c.className}
                            <span className="ml-2 text-xs font-medium text-muted-foreground">
                              {c.studentCount} students
                            </span>
                          </span>
                          <span className="font-bold text-[#e29813]">{inr(c.totalDue)}</span>
                        </button>
                        {canSendComms && (
                          <button
                            type="button"
                            disabled={sendingKey === `class:${c.className}`}
                            onClick={() =>
                              void sendToTargets(
                                c.students.map((s) => ({ className: c.className, student: s })),
                                `class:${c.className}`
                              )
                            }
                            className="ml-2 inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-600/10 px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-600/20 disabled:opacity-50 dark:text-emerald-400"
                          >
                            <Send size={13} />
                            {sendingKey === `class:${c.className}`
                              ? "Sending…"
                              : sendMethod === "openwa"
                                ? "OpenWA Class"
                                : sendMethod === "whatsapp_web"
                                  ? "wa.me Class"
                                  : "SMS Class"}
                          </button>
                        )}
                      </div>

                      {open === c.className && (
                        <div className="divide-y divide-border/60 border-t border-border/60">
                          {c.students.map((s) => (
                            <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-2.5 text-sm">
                              <div className="min-w-0 flex-1">
                                <span className="block truncate font-medium text-foreground">{s.name}</span>
                                <span className="block truncate text-xs text-muted-foreground">
                                  {s.parentName ? `${s.parentName} · ` : ""}
                                  {s.phone || "No mobile number"}
                                </span>
                              </div>
                              <div className="text-right">
                                <span className="block font-semibold text-[#ed515d]">{inr(s.due)}</span>
                                {s.fullDue !== undefined && s.fullDue !== s.due && (
                                  <span className="block text-[11px] text-muted-foreground">
                                    Full: {inr(s.fullDue)}
                                  </span>
                                )}
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void openBreakdownModal(s.id)}
                                  title="Inspect fee head breakdown & send customized reminder"
                                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-border px-2 text-xs font-bold text-foreground hover:bg-muted"
                                >
                                  <Eye size={13} /> Breakdown
                                </button>
                                {s.phone && canSendComms && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={sendingKey === `stu:${s.id}`}
                                      onClick={() =>
                                        void sendToTargets([{ className: c.className, student: s }], `stu:${s.id}`, "openwa")
                                      }
                                      title="Send via OpenWA Bot"
                                      className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600/10 px-2 text-xs font-bold text-emerald-700 hover:bg-emerald-600/20 disabled:opacity-50 dark:text-emerald-400"
                                    >
                                      <Send size={13} />
                                      {sendingKey === `stu:${s.id}` ? "…" : "OpenWA"}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void sendToTargets(
                                          [{ className: c.className, student: s }],
                                          `wa:${s.id}`,
                                          "whatsapp_web"
                                        )
                                      }
                                      title="Open WhatsApp Web link"
                                      className="grid h-8 w-8 place-items-center rounded-lg text-[#25D366] transition hover:bg-[#25D366]/10"
                                    >
                                      <MessageCircle size={15} />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void sendToTargets(
                                          [{ className: c.className, student: s }],
                                          `gm:${s.id}`,
                                          "google_messages"
                                        )
                                      }
                                      title="Copy & open Google Messages SMS"
                                      className="grid h-8 w-8 place-items-center rounded-lg text-sky-600 transition hover:bg-sky-600/10"
                                    >
                                      <MessageSquare size={15} />
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </>
        )}

        {/* TAB 2: DUE SLIPS & PRINTING */}
        {tab === "slips" && (
          <div className="space-y-4">
            <div id="due-slips" className="card grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
              <label className="text-sm font-semibold">
                Class
                <select className="field mt-1" value={slipClassId} onChange={(e) => setSlipClassId(e.target.value)}>
                  <option value="">All classes</option>
                  {CLASS_SELECTOR_CLASSES.map((classItem) => (
                    <option key={classItem.id} value={classItem.id}>
                      {classItem.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-semibold">
                Pay by
                <input
                  className="field mt-1"
                  type="date"
                  value={slipDueDate}
                  onChange={(e) => setSlipDueDate(e.target.value)}
                />
              </label>
              <div className="flex items-end gap-2 sm:col-span-2">
                <button
                  type="button"
                  className="btn-primary inline-flex flex-1 items-center justify-center gap-2"
                  onClick={() => void generateSlips()}
                  disabled={!canGenerate || generating || !selectedYear?.id}
                >
                  <FileStack size={16} />
                  {generating ? "Generating…" : "Generate due slips"}
                </button>
                <button
                  type="button"
                  className="btn-secondary inline-flex items-center gap-2"
                  onClick={() => void loadSlips()}
                  disabled={slipsLoading}
                >
                  <RefreshCw size={15} className={slipsLoading ? "animate-spin" : ""} />
                  {slipsLoaded ? "Reload" : "Load Saved Slips"}
                </button>
              </div>
            </div>

            {!slipsLoaded && (
              <div className="card p-6 text-center text-sm text-muted-foreground">
                Click <b>Load Saved Slips</b> to view previously generated due slips, or click <b>Generate due slips</b> above.
              </div>
            )}

            {slipsLoaded && slips.length === 0 && (
              <div className="card p-6 text-center text-sm text-muted-foreground">No saved due slips found.</div>
            )}

            {slips.length > 0 && (
              <div className="card overflow-x-auto">
                <div className="flex items-center justify-between border-b border-border px-4 py-3">
                  <h2 className="text-sm font-extrabold uppercase tracking-wide text-muted-foreground">
                    Generated due slips ({slips.length})
                  </h2>
                  <button
                    type="button"
                    className="btn-secondary inline-flex items-center gap-2"
                    onClick={() => window.print()}
                  >
                    <Printer size={15} /> Print all
                  </button>
                </div>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs font-bold uppercase tracking-wide text-muted-foreground">
                      <th className="px-4 py-3">Slip</th>
                      <th className="px-4 py-3">Student</th>
                      <th className="px-4 py-3">Class</th>
                      <th className="px-4 py-3">Amount</th>
                      <th className="px-4 py-3">Pay by</th>
                    </tr>
                  </thead>
                  <tbody>
                    {slips.map((slip) => (
                      <tr key={slip.id} className="border-b border-border/60 last:border-0">
                        <td className="px-4 py-3 font-bold">{slip.slipNumber}</td>
                        <td className="px-4 py-3">
                          {slip.studentName} <span className="text-xs text-muted-foreground">{slip.admissionNumber}</span>
                        </td>
                        <td className="px-4 py-3">
                          {slip.className}
                          {slip.section ? `-${slip.section}` : ""}
                        </td>
                        <td className="px-4 py-3 font-semibold">{inr(Number(slip.amount) || 0)}</td>
                        <td className="px-4 py-3">{slip.dueDate || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: AUTO RULES & QUEUE */}
        {tab === "auto" && canViewAuto && (
          <div className="space-y-4">
            <div className="card flex flex-wrap items-center justify-between gap-3 p-5">
              <div>
                <h2 className="text-base font-extrabold text-foreground">Automated Fee Reminder Queue</h2>
                <p className="text-xs text-muted-foreground">
                  Scheduled daily cron reminders (OpenWA + SMS fallback). Configure schedule rules and gateway priority in Messaging & Gateway Config.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn-primary inline-flex items-center gap-2"
                  onClick={() => void loadAutoDashboard()}
                  disabled={autoLoading || !selectedYear?.id}
                >
                  <RefreshCw size={15} className={autoLoading ? "animate-spin" : ""} />
                  {autoData ? "Refresh Queue Stats" : "Load Queue Stats"}
                </button>
                <Link href="/admin/communications?tab=openwa" className="btn-secondary inline-flex items-center gap-2">
                  <Settings2 size={15} /> Gateway & Schedule Settings
                </Link>
                <Link href="/admin/fee-reminders/logs" className="btn-secondary text-xs">
                  Delivery Logs
                </Link>
                <Link href="/admin/fee-reminders/retry-queue" className="btn-secondary text-xs">
                  Retry Queue
                </Link>
              </div>
            </div>

            {autoData && (
              <>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="card p-4">
                    <p className="text-xs font-bold uppercase text-muted-foreground">Due Students</p>
                    <p className="mt-1 text-2xl font-extrabold text-foreground">{autoData.totalDueStudents}</p>
                    <p className="text-xs text-muted-foreground">{inr(autoData.totalDueAmount)} outstanding</p>
                  </div>
                  <div className="card p-4">
                    <p className="text-xs font-bold uppercase text-muted-foreground">Sent Today</p>
                    <p className="mt-1 text-2xl font-extrabold text-emerald-600">{autoData.remindersSentToday}</p>
                    <p className="text-xs text-muted-foreground">
                      WA: {autoData.channelWiseReport.whatsapp.sent} · SMS: {autoData.channelWiseReport.sms.sent}
                    </p>
                  </div>
                  <div className="card p-4">
                    <p className="text-xs font-bold uppercase text-muted-foreground">Failed Today</p>
                    <p className="mt-1 text-2xl font-extrabold text-[#ed515d]">{autoData.remindersFailedToday}</p>
                  </div>
                  <div className="card p-4">
                    <p className="text-xs font-bold uppercase text-muted-foreground">Pending / Processing</p>
                    <p className="mt-1 text-2xl font-extrabold text-amber-600">
                      {autoData.remindersPending} / {autoData.remindersProcessing}
                    </p>
                  </div>
                </div>

                {canEditAuto && (
                  <div className="card flex flex-wrap gap-2 p-4">
                    <button
                      type="button"
                      className="btn-primary inline-flex items-center gap-1.5 text-xs"
                      disabled={Boolean(autoActionLoading)}
                      onClick={() => void runAutoAction("start_auto_reminder")}
                    >
                      <Play size={14} /> Start Auto Reminders
                    </button>
                    <button
                      type="button"
                      className="btn-secondary inline-flex items-center gap-1.5 text-xs"
                      disabled={Boolean(autoActionLoading)}
                      onClick={() => void runAutoAction("stop_auto_reminder")}
                    >
                      <Square size={14} /> Pause Auto Reminders
                    </button>
                    <button
                      type="button"
                      className="btn-secondary inline-flex items-center gap-1.5 text-xs"
                      disabled={Boolean(autoActionLoading)}
                      onClick={() => void runAutoAction("dry_run")}
                    >
                      <FlaskConical size={14} /> Run Dry-Run Preview
                    </button>
                    <button
                      type="button"
                      className="btn-secondary inline-flex items-center gap-1.5 text-xs"
                      disabled={Boolean(autoActionLoading)}
                      onClick={() => void runAutoAction("test_reminder")}
                    >
                      <Send size={14} /> Queue Test Reminder
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </section>

      {/* STUDENT FEE BREAKDOWN & CUSTOM SEND MODAL */}
      {(detailLoading || studentDetail) && (
        <OverlayPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
            <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
              <div className="flex items-center justify-between border-b border-border px-5 py-4">
                <div>
                  <h3 className="text-base font-extrabold text-foreground">
                    {detailLoading ? "Loading Fee Breakdown…" : `${studentDetail?.studentName} — Fee Breakdown`}
                  </h3>
                  {studentDetail && (
                    <p className="text-xs text-muted-foreground">
                      Class {studentDetail.className}{studentDetail.sectionName ? `-${studentDetail.sectionName}` : ""} · Adm:{" "}
                      {studentDetail.admissionNumber || "—"} · Mobile: {studentDetail.parentMobile || "—"}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setStudentDetail(null)}
                  className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="max-h-[75vh] space-y-4 overflow-y-auto p-5">
                {detailLoading && (
                  <div className="flex items-center justify-center py-8 text-muted-foreground">
                    <Loader2 size={20} className="mr-2 animate-spin" /> Loading student ledger…
                  </div>
                )}

                {studentDetail && (
                  <>
                    <div className="grid grid-cols-3 gap-2 rounded-xl bg-muted/40 p-3 text-center text-xs">
                      <div>
                        <span className="block text-muted-foreground">Payable</span>
                        <b className="text-sm">{inr(studentDetail.totalFee)}</b>
                      </div>
                      <div>
                        <span className="block text-muted-foreground">Paid</span>
                        <b className="text-sm text-emerald-600">{inr(studentDetail.paidAmount)}</b>
                      </div>
                      <div>
                        <span className="block text-muted-foreground">Total Due</span>
                        <b className="text-sm text-[#ed515d]">{inr(studentDetail.totalDue)}</b>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-muted-foreground">
                        Select Fee Head for Reminder Message
                      </label>
                      <div className="space-y-1.5">
                        <label className="flex cursor-pointer items-center justify-between rounded-lg border border-border px-3 py-2 text-xs">
                          <span className="flex items-center gap-2 font-semibold">
                            <input
                              type="radio"
                              name="feeHead"
                              checked={selectedFeeId === "all"}
                              onChange={() => handleSelectBreakdownFee("all")}
                            />
                            All Pending Fees Combined
                          </span>
                          <b className="text-[#ed515d]">{inr(studentDetail.totalDue)}</b>
                        </label>
                        {studentDetail.feeTypes.map((ft) => (
                          <label
                            key={ft.id}
                            className="flex cursor-pointer items-center justify-between rounded-lg border border-border px-3 py-2 text-xs"
                          >
                            <span className="flex items-center gap-2 font-semibold">
                              <input
                                type="radio"
                                name="feeHead"
                                checked={selectedFeeId === ft.id}
                                onChange={() => handleSelectBreakdownFee(ft.id)}
                              />
                              {ft.feeType}
                            </span>
                            <b className="text-[#ed515d]">{inr(ft.dueAmount)}</b>
                          </label>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-bold text-muted-foreground">Message Preview (Editable)</label>
                      <textarea
                        rows={5}
                        className="field mt-1 w-full text-xs"
                        value={customModalMessage}
                        onChange={(e) => setCustomModalMessage(e.target.value)}
                      />
                    </div>

                    <div className="flex flex-wrap justify-end gap-2 pt-1">
                      <button
                        type="button"
                        disabled={!studentDetail.parentMobile || sendingKey === "modal:openwa"}
                        onClick={async () => {
                          setSendingKey("modal:openwa");
                          try {
                            const res = await adminApiRequest<{ sentCount: number; failedCount: number }>(
                              "/api/admin/openwa/send",
                              {
                                method: "POST",
                                body: JSON.stringify({
                                  message: customModalMessage,
                                  recipients: [
                                    {
                                      studentId: studentDetail.id,
                                      name: studentDetail.studentName,
                                      parentName: studentDetail.parentName || "Parent",
                                      className: studentDetail.className,
                                      section: studentDetail.sectionName,
                                      dueAmount: studentDetail.totalDue,
                                      phone: studentDetail.parentMobile
                                    }
                                  ]
                                })
                              }
                            );
                            popup.success("OpenWA Sent", `Sent: ${res.sentCount} · Failed: ${res.failedCount}`);
                            setStudentDetail(null);
                          } catch (err) {
                            popup.error("OpenWA Failed", err instanceof AdminApiError ? err.message : "Check gateway config");
                          } finally {
                            setSendingKey(null);
                          }
                        }}
                        className="btn-primary inline-flex items-center gap-1.5 text-xs"
                      >
                        <Send size={14} /> Send via OpenWA
                      </button>
                      <button
                        type="button"
                        disabled={!studentDetail.parentMobile}
                        onClick={() => openWhatsAppReminder(studentDetail.parentMobile, customModalMessage)}
                        className="btn-secondary inline-flex items-center gap-1.5 text-xs text-emerald-600"
                      >
                        <MessageCircle size={14} /> wa.me
                      </button>
                      <button
                        type="button"
                        disabled={!studentDetail.parentMobile}
                        onClick={() => void openGoogleMessagesReminder(studentDetail.parentMobile, customModalMessage)}
                        className="btn-secondary inline-flex items-center gap-1.5 text-xs text-sky-600"
                      >
                        <MessageSquare size={14} /> Google Messages
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </OverlayPortal>
      )}
    </>
  );
}
