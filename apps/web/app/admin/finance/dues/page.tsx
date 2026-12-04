"use client";

import { PageHeader } from "@/components/PageHeader";
import { DataExportBar, type ExportColumn } from "@/components/DataExportBar";
import { usePopup } from "@/components/CenterPopup";
import { useAcademicYears } from "@/components/AcademicYearContext";
import { useAdminSession } from "@/components/AdminSessionContext";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";
import { numberToIndianWords } from "@/lib/amountInWords";
import { CLASS_SELECTOR_CLASSES } from "@/lib/studentClasses";
import { SCHOOL_CONTACT } from "@sri-narayana/shared";
import { ChevronDown, ChevronRight, FileStack, MessageCircle, Printer, Send } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

type DueBasis = "current_month" | "till_this_month" | "full_outstanding";
type DueStudent = { id: string; name: string; phone?: string; parentName?: string; due: number; fullDue?: number };
type ClassDues = { className: string; studentCount: number; totalDue: number; students: DueStudent[] };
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
function inr(n: number) { return `₹${(n || 0).toLocaleString("en-IN")}`; }
function isoDate(offsetDays = 7) {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

function sanitizePhone(phone: string): string {
  return phone.replace(/\D/g, "").replace(/^0+/, "");
}

function reminderText(s: DueStudent, className: string): string {
  return `Dear ${s.parentName || "Parent"}, this is a reminder from Sri Narayana High School. Fee of ${inr(s.due)} is outstanding for ${s.name} (Class ${className}). Kindly pay at the earliest. Thank you.`;
}

function openWhatsApp(s: DueStudent, className: string) {
  const cleaned = sanitizePhone(s.phone || "");
  if (!cleaned) return;
  const number = cleaned.length === 10 ? `91${cleaned}` : cleaned;
  window.open(`https://wa.me/${number}?text=${encodeURIComponent(reminderText(s, className))}`, "_blank");
}

export default function DuesPage() {
  const { role, hasPermission: dynamicHasPermission } = useAdminSession();
  const { selectedYear } = useAcademicYears();
  const popup = usePopup();
  const [classes, setClasses] = useState<ClassDues[]>([]);
  const [grand, setGrand] = useState(0);
  const [dueBasis, setDueBasis] = useState<DueBasis>("full_outstanding");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [slips, setSlips] = useState<DueSlip[]>([]);
  const [generating, setGenerating] = useState(false);
  const [sendingOpenWa, setSendingOpenWa] = useState<string | null>(null);
  const [slipClassId, setSlipClassId] = useState("");
  const [slipDueDate, setSlipDueDate] = useState(isoDate());
  const canGenerate = dynamicHasPermission( "fees.create");

  useEffect(() => {
    if (!selectedYear?.id) {
      setClasses([]);
      setGrand(0);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError("");
    const academicYearId = selectedYear.id;
    (async () => {
      try {
        const params = new URLSearchParams({ academicYearId, pageSize: "200", dueBasis });
        const r = await adminApiRequest<{ classes: ClassDues[]; grandTotalDue: number }>(`/api/admin/finance/dues?${params}`);
        if (!cancelled) {
          setClasses(r.classes);
          setGrand(r.grandTotalDue);
        }
      }
      catch (e) { if (!cancelled) setError(e instanceof AdminApiError ? e.message : "Failed to load"); }
      finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [selectedYear?.id, dueBasis]);

  useEffect(() => {
    (async () => {
      try {
        const data = await adminApiRequest<{ slips: DueSlip[] }>("/api/admin/finance/due-slips");
        setSlips(data.slips ?? []);
      } catch {
        setSlips([]);
      }
    })();
  }, []);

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
      const data = await adminApiRequest<{ slips: DueSlip[] }>("/api/admin/finance/due-slips");
      setSlips(data.slips ?? []);
    } catch (err) {
      popup.error("Could not generate", err instanceof AdminApiError ? err.message : "Please try again.");
    } finally {
      setGenerating(false);
    }
  };

  const flatExportRows = useMemo(
    () =>
      classes.flatMap((c) =>
        c.students.map((s) => ({
          className: c.className,
          studentName: s.name,
          parentName: s.parentName || "",
          phone: s.phone || "",
          basisDue: s.due,
          fullDue: s.fullDue ?? s.due
        }))
      ),
    [classes]
  );

  const exportColumns: ExportColumn<(typeof flatExportRows)[number]>[] = [
    { header: "Class", accessor: (r) => r.className },
    { header: "Student Name", accessor: (r) => r.studentName },
    { header: "Parent Name", accessor: (r) => r.parentName },
    { header: "Mobile", accessor: (r) => r.phone },
    { header: "Basis Due (INR)", accessor: (r) => r.basisDue },
    { header: "Full Outstanding (INR)", accessor: (r) => r.fullDue }
  ];

  const sendOpenWaDueReminders = async (
    targetStudents: Array<{ className: string; student: DueStudent }>,
    key: string
  ) => {
    const withPhone = targetStudents.filter((item) => Boolean(sanitizePhone(item.student.phone || "")));
    if (withPhone.length === 0) {
      popup.error("No phone numbers", "Selected students do not have a valid mobile number.");
      return;
    }
    setSendingOpenWa(key);
    try {
      const res = await adminApiRequest<{ ok: boolean; sentCount: number; failedCount: number }>("/api/admin/openwa/send", {
        method: "POST",
        body: JSON.stringify({
          message:
            "Dear {{parent_name}}, fee of {{due_amount}} is pending for {{student_name}} (Class {{class_name}}). Kindly pay at the school office or parent portal. - Sri Narayana High School",
          recipients: withPhone.slice(0, 100).map(({ className, student }) => ({
            studentId: student.id,
            name: student.name,
            parentName: student.parentName || "Parent",
            className,
            dueAmount: student.due,
            phone: student.phone || ""
          }))
        })
      });
      popup.success(
        "OpenWA Reminders Processed",
        `Sent: ${res.sentCount ?? 0} · Failed: ${res.failedCount ?? 0}`
      );
    } catch (err) {
      popup.error("OpenWA Send Failed", err instanceof AdminApiError ? err.message : "Could not reach OpenWA Gateway.");
    } finally {
      setSendingOpenWa(null);
    }
  };

  if (!dynamicHasPermission( "fees.view")) return <section className="p-7"><div className="card p-5 font-semibold text-[#ed515d]">Access denied.</div></section>;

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
      <PageHeader title="Dues & Due Slips" description="Outstanding fees by class, plus printable due slips." />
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
        {!selectedYear?.id && <div className="card p-5 text-sm font-semibold text-[#7d86a8]">Select an academic year to load outstanding dues.</div>}
        {error && <div className="card border-l-4 border-l-[#ed515d] p-4 text-sm font-semibold text-[#ed515d]">{error}</div>}
        <div className="card flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
              {dueBasis === "current_month"
                ? "Current Month Due Estimate"
                : dueBasis === "till_this_month"
                  ? "Till This Month Accrued Due"
                  : "Full Academic Year Outstanding"}
            </span>
            <span className="mt-1 block text-2xl font-extrabold text-[#e29813]">{inr(grand)}</span>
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
                  onClick={() => setDueBasis(basis.id)}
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
            <DataExportBar
              rows={flatExportRows}
              columns={exportColumns}
              filename={`fee-dues-${dueBasis}`}
              sheetName="Outstanding Dues"
            />
          </div>
        </div>

        <div id="due-slips" className="card grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm font-semibold">
            Class
            <select className="field mt-1" value={slipClassId} onChange={(event) => setSlipClassId(event.target.value)}>
              <option value="">All classes</option>
              {CLASS_SELECTOR_CLASSES.map((classItem) => (
                <option key={classItem.id} value={classItem.id}>{classItem.label}</option>
              ))}
            </select>
          </label>
          <label className="text-sm font-semibold">
            Pay by
            <input className="field mt-1" type="date" value={slipDueDate} onChange={(event) => setSlipDueDate(event.target.value)} />
          </label>
          <div className="flex items-end sm:col-span-2">
            <button
              type="button"
              className="btn-primary inline-flex w-full items-center justify-center gap-2"
              onClick={() => void generateSlips()}
              disabled={!canGenerate || generating || !selectedYear?.id}
            >
              <FileStack size={16} />
              {generating ? "Generating…" : "Generate due slips"}
            </button>
          </div>
        </div>

        {slips.length > 0 && (
          <div className="card overflow-x-auto">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <h2 className="text-sm font-extrabold uppercase tracking-wide text-muted-foreground">Generated due slips</h2>
              <button type="button" className="btn-secondary inline-flex items-center gap-2" onClick={() => window.print()} disabled={slips.length === 0}>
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
                    <td className="px-4 py-3">{slip.studentName} <span className="text-xs text-muted-foreground">{slip.admissionNumber}</span></td>
                    <td className="px-4 py-3">{slip.className}{slip.section ? `-${slip.section}` : ""}</td>
                    <td className="px-4 py-3 font-semibold">{inr(Number(slip.amount) || 0)}</td>
                    <td className="px-4 py-3">{slip.dueDate || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="space-y-3">
          {loading ? <div className="card p-8 text-center text-stone-400">Loading…</div>
          : classes.length === 0 ? <div className="card p-8 text-center text-stone-400">No outstanding dues 🎉</div>
          : classes.map((c) => (
            <div key={c.className} className="card overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4 hover:bg-muted/30">
                <button onClick={() => setOpen(open === c.className ? null : c.className)} className="flex flex-1 items-center justify-between text-left">
                  <span className="flex items-center gap-2 font-bold text-foreground">{open === c.className ? <ChevronDown size={18} /> : <ChevronRight size={18} />} Class {c.className}<span className="ml-2 text-xs font-medium text-muted-foreground">{c.studentCount} students</span></span>
                  <span className="font-bold text-[#e29813]">{inr(c.totalDue)}</span>
                </button>
                <button
                  type="button"
                  disabled={sendingOpenWa === `class:${c.className}`}
                  onClick={() =>
                    void sendOpenWaDueReminders(
                      c.students.map((s) => ({ className: c.className, student: s })),
                      `class:${c.className}`
                    )
                  }
                  className="ml-3 inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-600/10 px-2.5 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-600/20 disabled:opacity-50 dark:text-emerald-400"
                  title="Send Due Reminders to entire class via OpenWA"
                >
                  <Send size={13} />
                  {sendingOpenWa === `class:${c.className}` ? "Sending…" : "OpenWA Class"}
                </button>
              </div>
              {open === c.className && (
                <div className="divide-y divide-border/60 border-t border-border/60">
                  {c.students.map((s) => (
                    <div key={s.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                      <div className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-foreground">{s.name}</span>
                        {s.phone && <span className="block truncate text-xs text-muted-foreground">{s.parentName ? `${s.parentName} · ` : ""}{s.phone}</span>}
                      </div>
                      <span className="font-semibold text-[#ed515d]">{inr(s.due)}</span>
                      {s.phone && (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            disabled={sendingOpenWa === `stu:${s.id}`}
                            onClick={() => void sendOpenWaDueReminders([{ className: c.className, student: s }], `stu:${s.id}`)}
                            title="Send via OpenWA Gateway"
                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600/10 px-2 text-xs font-bold text-emerald-700 hover:bg-emerald-600/20 disabled:opacity-50 dark:text-emerald-400"
                          >
                            <Send size={13} />
                            {sendingOpenWa === `stu:${s.id}` ? "…" : "OpenWA"}
                          </button>
                          <button onClick={() => openWhatsApp(s, c.className)} title="Open WhatsApp Web fallback" className="grid h-8 w-8 place-items-center rounded-lg text-[#25D366] transition hover:bg-[#25D366]/10">
                            <MessageCircle size={16} />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
