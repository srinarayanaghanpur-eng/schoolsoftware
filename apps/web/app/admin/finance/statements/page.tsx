"use client";

import { PageHeader } from "@/components/PageHeader";
import { StudentSearchPicker, type StudentPickerOption } from "@/components/StudentSearchPicker";
import { useAcademicYears } from "@/components/AcademicYearContext";
import { useAdminSession } from "@/components/AdminSessionContext";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";
import { printCurrentPage } from "@/lib/desktopBridge";
import { formatLabel } from "@sri-narayana/shared";
import { Download, Printer } from "lucide-react";
import { useEffect, useState } from "react";

type Student = { id: string; admissionNumber: string; studentName: string; class: string; section: string; totalFeesDue: number; totalFeesPaid: number; totalFeeAmount: number; lastPaymentDate: string | null; feeStatus: string };
type Payment = { id: string; receiptNumber: string; amountPaid: number; paymentDate: string; paymentMethod: string; status: string };

function inr(n: number) { return `₹${(n || 0).toLocaleString("en-IN")}`; }

function fmt(d: string) {
  try { return new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }); }
  catch { return d; }
}

export default function StatementsPage() {
  const { role, hasPermission: dynamicHasPermission } = useAdminSession();
  const { selectedYear } = useAcademicYears();
  const [selectedId, setSelectedId] = useState("");
  const [pickedStudent, setPickedStudent] = useState<StudentPickerOption | null>(null);
  const [student, setStudent] = useState<Student | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loadingStatement, setLoadingStatement] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const fromQuery = new URLSearchParams(window.location.search).get("studentId")?.trim();
    if (fromQuery) setSelectedId((prev) => prev || fromQuery);
  }, []);

  useEffect(() => {
    if (!selectedId || !selectedYear?.id) { setStudent(null); setPayments([]); return; }
    let cancelled = false;
    const academicYearId = selectedYear.id;
    (async () => {
      setLoadingStatement(true); setError("");
      try {
        const params = new URLSearchParams({ studentId: selectedId, academicYearId, pageSize: "100" });
        const [sRes, pRes, stuRes] = await Promise.all([
          adminApiRequest<{ ok?: boolean; summary?: Record<string, unknown> }>(
            `/api/admin/finance/student-ledger/${encodeURIComponent(selectedId)}?academicYearId=${encodeURIComponent(academicYearId)}`
          ),
          adminApiRequest<{ data: Payment[] }>(`/api/admin/payments?${params}`),
          pickedStudent?.id === selectedId
            ? Promise.resolve(null)
            : adminApiRequest<{ student?: Record<string, unknown>; data?: Record<string, unknown> }>(
                `/api/admin/students/${encodeURIComponent(selectedId)}`
              ).catch(() => null)
        ]);
        if (cancelled) return;
        const sum = sRes.summary ?? {};
        const directStu = (stuRes?.student ?? stuRes?.data ?? {}) as Record<string, unknown>;
        setStudent({
          id: selectedId,
          admissionNumber: String(sum.admissionNumber ?? directStu.admissionNumber ?? pickedStudent?.admissionNumber ?? ""),
          studentName: String(sum.studentName ?? directStu.studentName ?? pickedStudent?.studentName ?? "Student"),
          class: String(sum.className ?? directStu.class ?? pickedStudent?.class ?? ""),
          section: String(sum.section ?? directStu.section ?? pickedStudent?.section ?? ""),
          totalFeeAmount: Number(sum.totalFeeAmount ?? pickedStudent?.totalFeeAmount ?? 0),
          totalFeesPaid: Number(sum.totalFeesPaid ?? pickedStudent?.totalFeesPaid ?? 0),
          totalFeesDue: Number(sum.totalFeesDue ?? pickedStudent?.totalFeesDue ?? 0),
          lastPaymentDate: null,
          feeStatus: String(sum.feeStatus ?? pickedStudent?.feeStatus ?? "pending")
        });
        setPayments(pRes.data ?? []);
      } catch (e) {
        if (!cancelled) setError(e instanceof AdminApiError ? e.message : "Failed to load statement");
      } finally {
        if (!cancelled) setLoadingStatement(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedId, selectedYear?.id, pickedStudent]);

  const handlePrint = () => {
    void printCurrentPage();
  };

  const handleExportCSV = () => {
    if (!student || payments.length === 0) return;
    const esc = (v: unknown) => `"${String(v ?? "").replaceAll('"', '""')}"`;
    const rows = [
      ["Date", "Receipt #", "Amount", "Method", "Status"],
      ...payments.map((p) => [fmt(p.paymentDate), p.receiptNumber || "", String(p.amountPaid), p.paymentMethod, p.status])
    ];
    const csv = rows.map((r) => r.map(esc).join(",")).join("\n");
    const blob = new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8;" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = `statement-${student.admissionNumber || student.id}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
  };

  if (!dynamicHasPermission( "fees.view")) {
    return <section className="p-7"><div className="card p-5 font-semibold text-[#ed515d]">Access denied.</div></section>;
  }

  const totalFee = student?.totalFeeAmount ?? 0;
  const totalPaid = student?.totalFeesPaid ?? 0;
  const dueAmount = student ? student.totalFeesDue : 0;

  return (
    <>
      <PageHeader title="Per-Student Fee Statement" description="View fee summary and payment history for individual students." />
      <section className="space-y-5 p-4 md:p-7">
        {!selectedYear?.id && <div className="card p-5 text-sm font-semibold text-[#7d86a8]">Select an academic year to load statements.</div>}
        {error && <div className="card border-l-4 border-l-[#ed515d] p-4 text-sm font-semibold text-[#ed515d]">{error}</div>}

        <div className="card p-5">
          <StudentSearchPicker
            academicYearId={selectedYear?.id ?? ""}
            value={selectedId}
            selectedStudent={pickedStudent}
            label="Select Student"
            showClassFilter
            onSelect={(stu) => {
              setPickedStudent(stu);
              setSelectedId(stu?.id ?? "");
            }}
          />
        </div>

        {loadingStatement && <div className="card p-8 text-center text-stone-400">Loading statement…</div>}

        {!loadingStatement && !student && selectedId && (
          <div className="card p-8 text-center text-stone-400">Student not found.</div>
        )}

        {student && (
          <div className="print-area space-y-4">
            <div className="card p-5">
              <h3 className="mb-3 text-lg font-bold text-[#1f2136]">Student Info</h3>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div><p className="text-xs font-semibold uppercase text-[#7d86a8]">Name</p><p className="font-semibold text-[#303247]">{student.studentName}</p></div>
                <div><p className="text-xs font-semibold uppercase text-[#7d86a8]">Class</p><p className="font-semibold text-[#303247]">{student.class} {student.section}</p></div>
                <div><p className="text-xs font-semibold uppercase text-[#7d86a8]">Admission No.</p><p className="font-semibold text-[#303247]">{student.admissionNumber}</p></div>
                <div><p className="text-xs font-semibold uppercase text-[#7d86a8]">Status</p><p className={`font-semibold ${student.feeStatus === "paid" ? "text-[#14a762]" : student.feeStatus === "partial" ? "text-[#e29813]" : "text-[#ed515d]"}`}>{formatLabel(student.feeStatus || "pending")}</p></div>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="card p-5"><p className="text-sm font-semibold text-[#7d86a8]">Total Fee</p><p className="mt-2 text-[26px] font-extrabold text-[#1b1d32]">{inr(totalFee)}</p></div>
              <div className="card p-5"><p className="text-sm font-semibold text-[#7d86a8]">Total Paid</p><p className="mt-2 text-[26px] font-extrabold text-[#14a762]">{inr(totalPaid)}</p></div>
              <div className="card p-5"><p className="text-sm font-semibold text-[#7d86a8]">Due Amount</p><p className={`mt-2 text-[26px] font-extrabold ${dueAmount === 0 ? "text-[#14a762]" : "text-[#ed515d]"}`}>{inr(dueAmount)}</p></div>
            </div>

            <div className="card overflow-hidden">
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <h3 className="font-bold text-foreground">Payment History</h3>
                <div className="flex gap-2">
                  <button onClick={handlePrint} className="btn-secondary"><Printer size={16} /> Print</button>
                  <button onClick={handleExportCSV} disabled={payments.length === 0} title={payments.length === 0 ? "No payments to export" : undefined} className="btn-secondary"><Download size={16} /> Export</button>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead className="bg-muted/60">
                    <tr>
                      <th className="border-b border-border px-4 py-3 text-xs font-bold uppercase tracking-[0.03em] text-muted-foreground">Date</th>
                      <th className="border-b border-border px-4 py-3 text-xs font-bold uppercase tracking-[0.03em] text-muted-foreground">Receipt #</th>
                      <th className="border-b border-border px-4 py-3 text-right text-xs font-bold uppercase tracking-[0.03em] text-muted-foreground">Amount</th>
                      <th className="border-b border-border px-4 py-3 text-xs font-bold uppercase tracking-[0.03em] text-muted-foreground">Method</th>
                      <th className="border-b border-border px-4 py-3 text-xs font-bold uppercase tracking-[0.03em] text-muted-foreground">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.length === 0 ? (
                      <tr><td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">No payments recorded.</td></tr>
                    ) : (
                      payments.map((p) => (
                        <tr key={p.id} className="border-b border-border transition last:border-b-0 hover:bg-muted/40">
                          <td className="px-4 py-3 font-medium text-foreground">{fmt(p.paymentDate)}</td>
                          <td className="px-4 py-3 text-muted-foreground">{p.receiptNumber || "—"}</td>
                          <td className="px-4 py-3 text-right font-semibold text-emerald-600">{inr(p.amountPaid)}</td>
                          <td className="px-4 py-3 text-foreground">{formatLabel(p.paymentMethod)}</td>
                          <td className="px-4 py-3">
                            <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${p.status === "completed" ? "bg-[#e6f8ef] text-[#14a762]" : "bg-[#fff4df] text-[#e29813]"}`}>{formatLabel(p.status)}</span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {!selectedId && (
          <div className="card py-12 text-center text-sm font-medium text-muted-foreground">Select a student above to view their fee statement.</div>
        )}
      </section>
    </>
  );
}
