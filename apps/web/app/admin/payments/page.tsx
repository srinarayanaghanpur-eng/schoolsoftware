"use client";

import { useMemo, useState, useEffect } from "react";
import { CheckCircle2, Plus, Printer, Search, Wallet, XCircle } from "lucide-react";
import { Payment } from "@/types/fee.types";
import { DatePicker } from "@/components/DatePicker";
import { FeeStatusBadge, PaymentMethodBadge } from "@/components/FeeComponents";
import { PageHeader } from "@/components/PageHeader";
import OverlayPortal from "@/components/OverlayPortal";
import { usePopup } from "@/components/CenterPopup";
import { PaginationControls } from "@/components/PaginationControls";
import { StudentFeeLedgerDrawer } from "@/components/StudentFeeLedgerDrawer";
import { useAdminSession } from "@/components/AdminSessionContext";
import { useAcademicYears } from "@/components/AcademicYearContext";
import { adminApiRequest } from "@/lib/adminApiClient";
import { openInternalRoute } from "@/lib/desktopBridge";
import { computePaymentsPageStats } from "@/lib/feeLedgerHelpers";
import { UpiQr, DEFAULT_UPI_ID, DEFAULT_UPI_PAYEE_NAME } from "@/components/UpiQr";
import { useRefreshOnFocus } from "@/lib/useRefreshOnFocus";
import { useClassSections } from "@/lib/useClassSections";

type PaymentMethod = "cash" | "bank_transfer" | "upi" | "cheque" | "card";

type FeeHeadOption = { name: string; original: number; committed: number };

type StudentOption = {
  id: string;
  admissionNumber?: string;
  studentName: string;
  class?: string;
  section?: string;
  fatherName?: string;
  fatherPhone?: string;
  phone?: string;
  totalFeesDue?: number;
  totalFeeAmount?: number;
  totalFeesPaid?: number;
  feeHeads?: FeeHeadOption[];
};

type PaymentSuccessReceipt = {
  paymentId: string;
  receiptId: string;
  receiptNumber: string;
  amount: number;
  balanceDue: number;
  studentName: string;
  mobile: string;
  paymentDate: string;
  providerOrderId?: string;
};

const PAYMENT_METHODS: { value: PaymentMethod; label: string }[] = [
  { value: "cash", label: "Cash" },
  { value: "bank_transfer", label: "Bank Transfer" },
  { value: "upi", label: "UPI" },
  { value: "cheque", label: "Cheque" },
  { value: "card", label: "Card" },
];

const CLASS_OPTIONS = ["Nur", "LKG", "UKG", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"];
const RECEIPTS_PAGE_SIZE = 25;

function formatPaymentDate(value: unknown) {
  if (!value) return "--";
  if (typeof value === "string") {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? "--" : d.toLocaleDateString("en-IN");
  }
  if (typeof value === "object" && value) {
    // Firestore Timestamps serialize as {_seconds,_nanoseconds} over JSON;
    // client SDK instances use {seconds,nanoseconds}. Handle both.
    const rec = value as Record<string, unknown>;
    const secs = Number(rec._seconds ?? rec.seconds ?? NaN);
    if (Number.isFinite(secs)) {
      return new Date(secs * 1000).toLocaleDateString("en-IN");
    }
    if (typeof (rec as { toDate?: unknown }).toDate === "function") {
      try {
        const d = (rec as { toDate: () => Date }).toDate();
        return Number.isNaN(d.getTime()) ? "--" : d.toLocaleDateString("en-IN");
      } catch {
        return "--";
      }
    }
  }
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? "--" : d.toLocaleDateString("en-IN");
}

export default function PaymentsPage() {
  const { role, profile, hasPermission: dynamicHasPermission } = useAdminSession();
  const { selectedYear } = useAcademicYears();
  const canRecordPayment = Boolean(role && dynamicHasPermission( "fees.create"));
  const canCancelPayment = Boolean(role && dynamicHasPermission( "fees.create"));
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [currentPage, setCurrentPage] = useState(0);
  const [pageCursors, setPageCursors] = useState<(string | null)[]>([null]);
  const [filterClass, setFilterClass] = useState("");
  const [filterSection, setFilterSection] = useState("");
  const [filterMethod, setFilterMethod] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterSearch, setFilterSearch] = useState("");
  const [filterStudentId, setFilterStudentId] = useState("");
  const [filterDateFrom, setFilterDateFrom] = useState("");
  const [filterDateTo, setFilterDateTo] = useState("");
  const { sectionsByClass, sectionsFor } = useClassSections();
  // Section choices: the selected class's sections, or the union across
  // classes when no class filter is set.
  const filterSectionOptions = filterClass
    ? sectionsFor(filterClass)
    : Array.from(new Set(Object.values(sectionsByClass).flat())).sort();
  const toast = usePopup();
  const [showForm, setShowForm] = useState(false);
  const [ledgerStudentId, setLedgerStudentId] = useState<string | null>(null);
  const [collectStudentId, setCollectStudentId] = useState<string>("");
  const [cancelTarget, setCancelTarget] = useState<Payment | null>(null);

  useEffect(() => {
    const studentId = new URLSearchParams(window.location.search).get("studentId") || "";
    if (studentId) setFilterStudentId(studentId);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !selectedYear?.id) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("collect") === "1") setShowForm(true);
  }, [selectedYear?.id]);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    if (!selectedYear?.id) {
      setPayments([]);
      setLoading(false);
      return;
    }
    fetchPayments({ page: 0, cursor: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedYear?.id]);
  useRefreshOnFocus(() => {
    if (selectedYear?.id) fetchPayments({ fresh: true });
  });

  const fetchPayments = async (options: { cursor?: string | null; page?: number; fresh?: boolean } = {}) => {
    if (!selectedYear?.id) {
      setPayments([]);
      setLoading(false);
      setNextCursor(null);
      setHasMore(false);
      return;
    }
    const targetPage = options.page ?? currentPage;
    const targetCursor = options.cursor !== undefined ? options.cursor : pageCursors[targetPage] ?? null;
    try {
      setLoading(true);
      const params = new URLSearchParams({ pageSize: String(RECEIPTS_PAGE_SIZE) });
      params.set("academicYearId", selectedYear.id);
      if (filterClass) params.set("classId", filterClass);
      if (filterSection) params.set("sectionId", filterSection);
      if (filterStudentId) params.set("studentId", filterStudentId);
      if (filterMethod) params.set("paymentMode", filterMethod);
      if (filterStatus) params.set("status", filterStatus);
      if (filterDateFrom) params.set("dateFrom", filterDateFrom);
      if (filterDateTo) params.set("dateTo", filterDateTo);
      if (targetCursor) params.set("cursor", targetCursor);
      const data = await adminApiRequest<{ success?: boolean; data: Payment[]; nextCursor?: string | null; hasMore?: boolean }>(
        `/api/admin/payments?${params}`,
        undefined,
        options.fresh ? { fresh: true } : undefined
      );
      setPayments(data.data ?? []);
      setNextCursor(data.nextCursor ?? null);
      setHasMore(Boolean(data.hasMore));
      setCurrentPage(targetPage);
      setPageCursors((prev) => {
        const next = targetPage === 0 ? [null] : prev.slice(0, targetPage + 1);
        if (data.nextCursor) next[targetPage + 1] = data.nextCursor;
        return next;
      });
    } catch (error) {
      console.error("Failed to fetch payments:", error);
      toast.error("Failed to load payments.", error instanceof Error ? error.message : undefined);
      setPayments([]);
      setNextCursor(null);
      setHasMore(false);
    } finally {
      setLoading(false);
    }
  };

  const fetchNextPaymentPage = () => {
    if (!nextCursor) return;
    fetchPayments({ page: currentPage + 1, cursor: nextCursor });
  };

  const fetchPreviousPaymentPage = () => {
    if (currentPage === 0) return;
    const previousPage = currentPage - 1;
    fetchPayments({ page: previousPage, cursor: pageCursors[previousPage] ?? null });
  };

  const handleCancel = async () => {
    if (!cancelTarget || !cancelReason.trim()) return;
    setCancelling(true);

    try {
      const result = await adminApiRequest<{ ok: boolean; approvalId?: string; message: string }>(
        `/api/admin/finance/receipt/${cancelTarget.id}/cancel`,
        {
          method: "POST",
          body: JSON.stringify({ reason: cancelReason.trim() }),
        }
      );
      toast.success(result.message || "Cancellation request submitted for approval.");
      setCancelTarget(null);
      setCancelReason("");
      fetchPayments({ page: currentPage, cursor: pageCursors[currentPage] ?? null, fresh: true });
    } catch (err) {
      toast.error("Failed to cancel receipt.", err instanceof Error ? err.message : undefined);
    } finally {
      setCancelling(false);
    }
  };

  const pageStats = useMemo(() => computePaymentsPageStats(payments), [payments]);

  const visiblePayments = useMemo(() => {
    const q = filterSearch.trim().toLowerCase();
    if (!q) return payments;
    return payments.filter(
      (p) =>
        (p.studentName || "").toLowerCase().includes(q) ||
        (p.admissionNumber || "").toLowerCase().includes(q) ||
        (p.receiptNumber || "").toLowerCase().includes(q)
    );
  }, [filterSearch, payments]);

  return (
    <>
      <PageHeader
        title="Fee Payments & Receipts"
        description="Record payments, inspect receipts, and open any student's full fee ledger."
        action={
          canRecordPayment ? (
            <button
              onClick={() => {
                setCollectStudentId("");
                setShowForm(!showForm);
              }}
              className="btn-primary"
            >
              <Plus size={18} />
              Record Payment
            </button>
          ) : null
        }
      />

      <section className="space-y-5 p-4 md:p-7">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="card p-5">
            <p className="text-sm font-semibold text-[#7d86a8]">Page Receipts</p>
            <p className="mt-3 text-[28px] font-extrabold leading-none text-[#1b1d32]">{visiblePayments.length}</p>
          </div>
          <div className="card p-5">
            <p className="text-sm font-semibold text-[#7d86a8]">Completed Collected</p>
            <p className="mt-3 text-[28px] font-extrabold leading-none text-[#13a961]">₹{pageStats.completedTotal.toLocaleString("en-IN")}</p>
          </div>
          <div className="card p-5">
            <p className="text-sm font-semibold text-[#7d86a8]">Average Receipt</p>
            <p className="mt-3 text-[28px] font-extrabold leading-none text-[#1b1d32]">
              ₹{Math.round(pageStats.averageCompleted).toLocaleString("en-IN")}
            </p>
          </div>
          <div className="card p-5">
            <p className="text-sm font-semibold text-[#7d86a8]">Pending Cancel Requests</p>
            <p className={`mt-3 text-[28px] font-extrabold leading-none ${pageStats.pendingCancelCount > 0 ? "text-[#d79418]" : "text-[#1b1d32]"}`}>
              {pageStats.pendingCancelCount}
            </p>
          </div>
        </div>

        {showForm && canRecordPayment && (
          <div className="card p-5 md:p-6">
            <h3 className="mb-4 text-lg font-bold text-[#1f2136]">Record New Payment</h3>
            <PaymentForm
              academicYearId={selectedYear?.id ?? ""}
              initialStudentId={collectStudentId || filterStudentId || undefined}
              onSuccess={() => {
                fetchPayments({ page: 0, cursor: null, fresh: true });
              }}
              onCancel={() => {
                setShowForm(false);
                setCollectStudentId("");
              }}
            />
          </div>
        )}

        <div className="card flex flex-wrap items-end gap-3 p-4">
          <label className="min-w-[200px] flex-1 text-xs font-semibold text-[#7d86a8]">
            Quick Search
            <div className="relative mt-1">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#7d86a8]" />
              <input
                className="field !pl-9"
                placeholder="Receipt #, student name, admission no…"
                value={filterSearch}
                onChange={(e) => setFilterSearch(e.target.value)}
              />
            </div>
          </label>
          <label className="text-xs font-semibold text-[#7d86a8]">
            Class
            <select className="field mt-1" value={filterClass} onChange={(e) => setFilterClass(e.target.value)}>
              <option value="">All</option>
              {CLASS_OPTIONS.map((cls) => (
                <option key={cls} value={cls}>{cls}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-[#7d86a8]">
            Section
            <select className="field mt-1" value={filterSection} onChange={(e) => setFilterSection(e.target.value)}>
              <option value="">All</option>
              {filterSectionOptions.map((section) => (
                <option key={section} value={section}>{section}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-[#7d86a8]">
            Mode
            <select className="field mt-1" value={filterMethod} onChange={(e) => setFilterMethod(e.target.value)}>
              <option value="">All</option>
              {PAYMENT_METHODS.map((pm) => (
                <option key={pm.value} value={pm.value}>{pm.label}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-[#7d86a8]">
            Status
            <select className="field mt-1" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
              <option value="">Active (Default)</option>
              <option value="completed">Completed</option>
              <option value="cancellation_requested">Cancel Pending</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </label>
          <label className="text-xs font-semibold text-[#7d86a8]">
            From
            <div className="mt-1"><DatePicker value={filterDateFrom} onChange={(e) => setFilterDateFrom(e.target.value)} /></div>
          </label>
          <label className="text-xs font-semibold text-[#7d86a8]">
            To
            <div className="mt-1"><DatePicker value={filterDateTo} onChange={(e) => setFilterDateTo(e.target.value)} /></div>
          </label>
          <button type="button" className="btn-primary" onClick={() => fetchPayments({ page: 0, cursor: null, fresh: true })} disabled={loading}>
            Apply
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              setFilterClass("");
              setFilterSection("");
              setFilterStudentId("");
              setFilterMethod("");
              setFilterStatus("");
              setFilterSearch("");
              setFilterDateFrom("");
              setFilterDateTo("");
            }}
          >
            Clear
          </button>
        </div>

        {/* High-Density Payments DataTable (Desktop) + Compact Cards (Mobile) */}
        <div className="space-y-3">
          {loading ? (
            <div className="card py-10 text-center text-sm font-medium text-[#7d86a8]">Loading payments…</div>
          ) : visiblePayments.length === 0 ? (
            <div className="card py-10 text-center text-sm font-medium text-[#7d86a8]">
              No matching payment receipts found. Adjust filters or record a payment.
            </div>
          ) : (
            <>
              <div className="card hidden overflow-x-auto md:block">
                <table className="w-full min-w-[820px] text-left text-xs">
                  <thead className="border-b border-[#edf0f7] bg-[#f8f9fd] text-[11px] font-extrabold uppercase tracking-wider text-[#7d86a8]">
                    <tr>
                      <th className="px-4 py-3">Receipt #</th>
                      <th className="px-4 py-3">Student</th>
                      <th className="px-4 py-3">Fee Head</th>
                      <th className="px-4 py-3">Method</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#edf0f7]">
                    {visiblePayments.map((payment) => (
                      <tr key={payment.id} className="transition hover:bg-[#f9faff]">
                        <td className="px-4 py-3 font-mono font-extrabold text-[#3033a1]">
                          {payment.receiptNumber ? `#${payment.receiptNumber}` : "—"}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => setLedgerStudentId(payment.studentId)}
                            className="text-left group"
                            title="Open student fee ledger"
                          >
                            <span className="block font-bold text-[#1f2136] group-hover:text-[#3033a1] group-hover:underline">
                              {payment.studentName || "Student"}
                            </span>
                            <span className="block text-[11px] font-medium text-[#7d86a8]">
                              {payment.admissionNumber || "Online payment"}
                            </span>
                          </button>
                        </td>
                        <td className="px-4 py-3 font-semibold capitalize text-[#475067]">
                          {String(payment.paymentType || payment.feeType || "tuition").replaceAll("_", " ")}
                        </td>
                        <td className="px-4 py-3">
                          <PaymentMethodBadge method={payment.paymentMethod} />
                        </td>
                        <td className="px-4 py-3 font-medium text-[#303247]">
                          {formatPaymentDate(payment.paymentDate ?? payment.createdAt)}
                        </td>
                        <td className="px-4 py-3 text-right font-extrabold tabular-nums text-[#13a961]">
                          ₹{payment.amountPaid.toLocaleString("en-IN")}
                        </td>
                        <td className="px-4 py-3">
                          <FeeStatusBadge status={payment.status} size="sm" />
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setLedgerStudentId(payment.studentId)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#dfe3f2] bg-white px-2.5 py-1 text-[11px] font-bold text-[#303247] hover:bg-[#f4f5fc]"
                              title="Open full student ledger"
                            >
                              <Wallet size={12} /> Ledger
                            </button>
                            {payment.status !== "cancelled" && payment.status !== "cancellation_requested" && (
                              <>
                                <a
                                  href={`/receipts/print/${payment.receiptId || payment.id}`}
                                  target="_blank"
                                  className="inline-flex items-center gap-1 rounded-lg bg-[#eeefff] px-2.5 py-1 text-[11px] font-bold text-[#3033a1] hover:bg-[#e3e5ff]"
                                >
                                  <Printer size={12} /> Print
                                </a>
                                {canCancelPayment && payment.status === "completed" && (
                                  <button
                                    type="button"
                                    onClick={() => { setCancelTarget(payment); setCancelReason(""); }}
                                    className="inline-flex items-center gap-1 rounded-lg bg-[#ffebed] px-2.5 py-1 text-[11px] font-bold text-[#ed515d] hover:bg-[#ffd5da]"
                                  >
                                    <XCircle size={12} /> Cancel
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="space-y-3 md:hidden">
                {visiblePayments.map((payment) => (
                  <div key={payment.id} className="card p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <button
                          type="button"
                          onClick={() => setLedgerStudentId(payment.studentId)}
                          className="text-left text-sm font-bold text-[#1f2136] hover:text-[#3033a1] hover:underline"
                        >
                          {payment.studentName || "Student"}
                        </button>
                        <p className="text-xs text-[#7d86a8]">
                          {[payment.receiptNumber ? `#${payment.receiptNumber}` : null, payment.admissionNumber]
                            .filter(Boolean)
                            .join(" · ") || "Online payment"}
                        </p>
                      </div>
                      <FeeStatusBadge status={payment.status} size="sm" />
                    </div>
                    <div className="mt-3 flex items-center justify-between text-xs">
                      <span className="text-base font-extrabold text-[#13a961]">₹{payment.amountPaid.toLocaleString("en-IN")}</span>
                      <PaymentMethodBadge method={payment.paymentMethod} />
                      <span className="font-medium text-[#7d86a8]">{formatPaymentDate(payment.paymentDate ?? payment.createdAt)}</span>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2 border-t border-[#edf0f7] pt-3">
                      <button
                        type="button"
                        onClick={() => setLedgerStudentId(payment.studentId)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#dfe3f2] bg-white px-2.5 py-1 text-xs font-bold text-[#303247]"
                      >
                        <Wallet size={13} /> Ledger
                      </button>
                      {payment.status !== "cancelled" && payment.status !== "cancellation_requested" && (
                        <>
                          <a
                            href={`/receipts/print/${payment.receiptId || payment.id}`}
                            target="_blank"
                            className="inline-flex items-center gap-1 rounded-lg bg-[#eeefff] px-2.5 py-1 text-xs font-bold text-[#3033a1]"
                          >
                            <Printer size={13} /> Print
                          </a>
                          {canCancelPayment && payment.status === "completed" && (
                            <button
                              type="button"
                              onClick={() => { setCancelTarget(payment); setCancelReason(""); }}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#ffebed] px-2.5 py-1 text-xs font-bold text-[#ed515d]"
                            >
                              <XCircle size={13} /> Cancel
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
          {(payments.length > 0 || currentPage > 0 || hasMore) && (
            <div className="card overflow-hidden">
              <PaginationControls
                page={currentPage}
                pageSize={RECEIPTS_PAGE_SIZE}
                itemCount={payments.length}
                itemLabel="receipts"
                hasPrevious={currentPage > 0}
                hasNext={hasMore}
                loading={loading}
                onPrevious={fetchPreviousPaymentPage}
                onNext={fetchNextPaymentPage}
                className="border-t-0"
              />
            </div>
          )}
        </div>
      </section>

      <StudentFeeLedgerDrawer
        studentId={ledgerStudentId}
        academicYearId={selectedYear?.id}
        canCollect={canRecordPayment}
        canCancel={canCancelPayment}
        onClose={() => setLedgerStudentId(null)}
        onCollectFee={(sid) => {
          setLedgerStudentId(null);
          setCollectStudentId(sid);
          setShowForm(true);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
        onCancelPayment={(payment) => {
          setLedgerStudentId(null);
          setCancelTarget(payment);
          setCancelReason("");
        }}
      />

      {cancelTarget && (
        <OverlayPortal>
          <div className="fixed inset-0 z-[120] grid place-items-center bg-black/40 p-4" onClick={() => setCancelTarget(null)}>
          <div className="card w-full max-w-md p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-[#1f2136]">Cancel Receipt</h3>
            <p className="mt-1 text-sm font-medium text-[#7d86a8]">
              This will create an approval request to cancel the payment of ₹{cancelTarget.amountPaid.toLocaleString("en-IN")} for {cancelTarget.studentName}.
            </p>
            <label className="mt-4 block text-sm font-semibold text-[#303247]">
              Reason for cancellation
              <textarea
                className="field mt-1 min-h-[80px] resize-y"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Explain why this payment needs to be cancelled..."
                required
              />
            </label>
            <div className="mt-5 flex flex-wrap gap-2">
              <button className="btn-primary" disabled={cancelling || !cancelReason.trim()} onClick={handleCancel}>
                {cancelling ? "Submitting..." : "Submit Cancellation Request"}
              </button>
              <button type="button" onClick={() => setCancelTarget(null)} className="btn-secondary">
                Close
              </button>
            </div>
          </div>
        </div>
        </OverlayPortal>
      )}
    </>
  );
}

function PaymentForm({
  academicYearId,
  initialStudentId,
  onSuccess,
  onCancel
}: {
  academicYearId: string;
  initialStudentId?: string;
  onSuccess: (receipt: PaymentSuccessReceipt) => void;
  onCancel: () => void;
}) {
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [studentId, setStudentId] = useState("");
  const [studentClass, setStudentClass] = useState("1");
  const [studentSection, setStudentSection] = useState("A");
  const { sectionsFor } = useClassSections();
  const formSectionOptions = sectionsFor(studentClass);

  // Keep the section valid when the class (or its configured sections) changes.
  useEffect(() => {
    if (!formSectionOptions.includes(studentSection)) {
      setStudentSection(formSectionOptions[0] ?? "A");
    }
  }, [formSectionOptions, studentSection]);
  const [studentSearch, setStudentSearch] = useState("");
  const [studentsLoading, setStudentsLoading] = useState(false);
  const [studentFeeHeads, setStudentFeeHeads] = useState<FeeHeadOption[] | null>(null);

  useEffect(() => {
    if (!initialStudentId) return;
    setStudentId(initialStudentId);
    adminApiRequest<{ success?: boolean; data?: Record<string, unknown> }>(
      `/api/admin/students/${encodeURIComponent(initialStudentId)}`
    )
      .then((result) => {
        const data = result.data;
        if (!data) return;
        const option: StudentOption = {
          id: initialStudentId,
          admissionNumber: String(data.admissionNumber || data.admissionNo || ""),
          studentName: String(data.studentName || ""),
          class: String(data.class || ""),
          section: String(data.section || ""),
          fatherName: String(data.fatherName || ""),
          fatherPhone: String(data.fatherPhone || ""),
          phone: String(data.phone || ""),
          totalFeesDue: Number(data.totalFeesDue || 0),
          totalFeeAmount: Number(data.totalFeeAmount || 0),
          totalFeesPaid: Number(data.totalFeesPaid || 0),
          feeHeads: Array.isArray(data.feeHeads) ? (data.feeHeads as FeeHeadOption[]) : undefined
        };
        setStudents((prev) => (prev.some((student) => student.id === option.id) ? prev : [option, ...prev]));
        if (option.class) setStudentClass(option.class);
        if (option.section) setStudentSection(option.section);
      })
      .catch(() => undefined);
  }, [initialStudentId]);
  const [amount, setAmount] = useState("");
  const [paymentType, setPaymentType] = useState("tuition");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [receipt, setReceipt] = useState<PaymentSuccessReceipt | null>(null);
  const toast = usePopup();
  const [upi, setUpi] = useState<{ upiId: string; payeeName: string }>({ upiId: DEFAULT_UPI_ID, payeeName: DEFAULT_UPI_PAYEE_NAME });

  // Bank Transfer fields
  const [bankName, setBankName] = useState("");
  const [bankRef, setBankRef] = useState("");

  // Cheque fields
  const [chequeNumber, setChequeNumber] = useState("");
  const [chequeBank, setChequeBank] = useState("");
  const [chequeDate, setChequeDate] = useState("");

  // Card fields
  const [cardType, setCardType] = useState("");
  const [cardLast4, setCardLast4] = useState("");
  const [cardTxnId, setCardTxnId] = useState("");

  useEffect(() => {
    adminApiRequest<{ ok: boolean; settings: { upiId?: string; payeeName?: string } | null }>(
      "/api/admin/payment-settings"
    )
      .then((res) => {
        const data = res.settings;
        if (!data) return;
        setUpi({ upiId: data.upiId || DEFAULT_UPI_ID, payeeName: data.payeeName || DEFAULT_UPI_PAYEE_NAME });
      })
      .catch(() => undefined);
  }, []);

  const loadStudents = async () => {
    if (!academicYearId) {
      setStudents([]);
      toast.error("Select an academic year before loading students.");
      return;
    }
    setStudentsLoading(true);
    const params = new URLSearchParams({
      pageSize: "25",
      academicYearId,
      class: studentClass,
      section: studentSection
    });
    if (studentSearch.trim()) params.set("q", studentSearch.trim());
    adminApiRequest<{ success?: boolean; data?: StudentOption[] }>(`/api/admin/students?${params}`)
      .then((result) => {
        setStudents((prev) => {
          const incoming = result.data ?? [];
          const pinned = initialStudentId ? prev.find((student) => student.id === initialStudentId) : undefined;
          if (pinned && !incoming.some((student) => student.id === pinned.id)) {
            return [pinned, ...incoming];
          }
          return incoming;
        });
      })
      .catch(() => toast.error("Unable to load students."))
      .finally(() => setStudentsLoading(false));
  };

  useEffect(() => {
    loadStudents();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [academicYearId]);

  const selectedStudent = students.find((student) => student.id === studentId);

  const [liveBalance, setLiveBalance] = useState<number | null>(null);
  const [liveFeeStatus, setLiveFeeStatus] = useState<string | null>(null);
  const [balanceLoading, setBalanceLoading] = useState(false);
  const [balanceRefreshKey, setBalanceRefreshKey] = useState(0);

  useEffect(() => {
    if (!studentId) {
      setStudentFeeHeads(null);
      setLiveBalance(null);
      setLiveFeeStatus(null);
      return;
    }
    setStudentFeeHeads(null);
    setBalanceLoading(true);
    const qs = academicYearId ? `?academicYearId=${encodeURIComponent(academicYearId)}` : "";
    adminApiRequest<{ ok?: boolean; summary?: { feeHeads?: FeeHeadOption[]; totalFeesDue?: number; feeStatus?: string } }>(
      `/api/admin/finance/student-ledger/${encodeURIComponent(studentId)}${qs}`,
      undefined,
      { fresh: true }
    )
      .then((result) => {
        const s = result.summary;
        if (!s) return;
        const heads = s.feeHeads;
        if (heads && heads.length > 0) {
          setStudentFeeHeads(heads);
          setPaymentType(heads[0]!.name.toLowerCase().replace(/\s+/g, "_"));
        }
        const due = Math.max(0, Number(s.totalFeesDue ?? 0));
        setLiveBalance(due);
        setLiveFeeStatus(String(s.feeStatus || "pending"));
        setAmount((prev) => (!prev && due > 0 ? String(due) : prev));
      })
      .catch(() => undefined)
      .finally(() => setBalanceLoading(false));
  }, [academicYearId, studentId, balanceRefreshKey]);

  const isPaidInFull = liveFeeStatus === "paid" || (liveBalance !== null && liveBalance <= 0 && Number(selectedStudent?.totalFeesPaid ?? 0) > 0);

  const buildTransactionId = () => {
    const ts = Date.now();
    switch (method) {
      case "bank_transfer":
        return `BT-${ts}`;
      case "cheque":
        return `CQ-${chequeNumber || ts}`;
      case "card":
        return cardTxnId || `CARD-${ts}`;
      case "upi":
        return `UPI-${ts}`;
      default:
        return `CSH-${ts}`;
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setReceipt(null);

    try {
      const payable = Number(amount);
      if (!studentId || !Number.isFinite(payable) || payable <= 0) {
        throw new Error("Select a student and enter a valid amount.");
      }

      if (isPaidInFull) {
        throw new Error("This student has already paid the full fee. No due amount pending.");
      }

      // Generate idempotency key at submission time to prevent duplicates.
      const idemKey = `${studentId}-${payable}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      const order = await adminApiRequest<{ ok: true; orderId: string; providerOrderId: string; amount: number }>("/api/fees/order", {
        method: "POST",
        body: JSON.stringify({ studentId, amount: payable, paymentType, feeType: paymentType, note: buildMethodNote() })
      });
      const confirmation = await adminApiRequest<{ ok: true; paymentId: string; receiptId: string; receiptNumber: string; amount: number }>("/api/fees/confirm", {
        method: "POST",
        body: JSON.stringify({
          orderId: order.orderId,
          transactionId: buildTransactionId(),
          method
        })
      });
      const currentDue = liveBalance !== null ? liveBalance : Number(selectedStudent?.totalFeesDue ?? 0);
      const createdReceipt = {
        paymentId: confirmation.paymentId,
        receiptId: confirmation.receiptId,
        receiptNumber: confirmation.receiptNumber,
        amount: confirmation.amount,
        balanceDue: Math.max(0, currentDue - confirmation.amount),
        studentName: selectedStudent?.studentName || "student",
        mobile: selectedStudent?.fatherPhone || selectedStudent?.phone || "",
        paymentDate: new Date().toISOString(),
        providerOrderId: order.providerOrderId
      };
      setReceipt(createdReceipt);
      setLiveBalance(createdReceipt.balanceDue);
      setLiveFeeStatus(createdReceipt.balanceDue <= 0 ? "paid" : "partial");
      setStudents((prev) =>
        prev.map((student) =>
          student.id === studentId
            ? {
                ...student,
                totalFeesPaid: Number(student.totalFeesPaid ?? 0) + confirmation.amount,
                totalFeesDue: createdReceipt.balanceDue,
              }
            : student
        )
      );
      setAmount(createdReceipt.balanceDue > 0 ? String(createdReceipt.balanceDue) : "");
      setBalanceRefreshKey((k) => k + 1);
      toast.success(`Payment recorded — Receipt ${confirmation.receiptNumber}`, `₹${confirmation.amount} from ${createdReceipt.studentName}. Balance due ₹${createdReceipt.balanceDue}.`);
      onSuccess(createdReceipt);
    } catch (err) {
      toast.error("Unable to complete payment.", err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  };

  const buildMethodNote = () => {
    const parts: string[] = [];
    if (note) parts.push(note);
    switch (method) {
      case "bank_transfer":
        if (bankName) parts.push(`Bank: ${bankName}`);
        if (bankRef) parts.push(`Ref: ${bankRef}`);
        break;
      case "cheque":
        if (chequeNumber) parts.push(`Cheque: ${chequeNumber}`);
        if (chequeBank) parts.push(`Bank: ${chequeBank}`);
        if (chequeDate) parts.push(`Date: ${chequeDate}`);
        break;
      case "card":
        if (cardType) parts.push(`Card: ${cardType}`);
        if (cardLast4) parts.push(`Last4: ${cardLast4}`);
        if (cardTxnId) parts.push(`Txn: ${cardTxnId}`);
        break;
    }
    return parts.join(" | ") || `Payment via ${method}`;
  };

  const receiptMessage = receipt
    ? [
        "Dear Parent,",
        `Fee payment received for ${receipt.studentName}.`,
        "",
        `Receipt No: ${receipt.receiptNumber}`,
        `Amount Paid: ₹${receipt.amount.toLocaleString("en-IN")}`,
        `Balance Due: ₹${receipt.balanceDue.toLocaleString("en-IN")}`,
        `Date: ${new Date(receipt.paymentDate).toLocaleDateString("en-GB")}`,
        "",
        "Sri Narayana High School"
      ].join("\n")
    : "";
  const receiptMobile = receipt?.mobile ? `91${receipt.mobile.replace(/\D/g, "").slice(-10)}` : "";
  const receiptTargetId = receipt?.receiptId || receipt?.paymentId || "";

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {isPaidInFull && !receipt && (
        <div className="rounded-xl border border-[#c8f0dc] bg-[#e6f8ef] px-4 py-3 text-sm font-semibold text-[#0f8d52]">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 size={17} />
            This student has already paid the full fee. No due amount pending.
          </span>
        </div>
      )}
      {receipt && (
        <div className="rounded-xl border border-[#c8f0dc] bg-[#e6f8ef] px-4 py-3 text-sm font-semibold text-[#0f8d52]">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 size={17} />
            Receipt {receipt.receiptNumber} generated for ₹{receipt.amount.toLocaleString("en-IN")} via {PAYMENT_METHODS.find((m) => m.value === method)?.label || method}.
          </span>
          <div className="mt-3 flex flex-wrap gap-2">
            <a
              href={`/receipts/print/${receiptTargetId}`}
              onClick={(event) => {
                event.preventDefault();
                openInternalRoute(`/receipts/print/${receiptTargetId}`);
              }}
              className="btn-primary text-xs"
            >
              <Printer size={14} /> Print Receipt
            </a>
            <a
              href={`/receipts/print/${receiptTargetId}?download=1`}
              onClick={(event) => {
                event.preventDefault();
                openInternalRoute(`/receipts/print/${receiptTargetId}?download=1`);
              }}
              className="btn-secondary text-xs"
            >
              Download PDF
            </a>
            {receiptMobile && (
              <>
                <a href={`https://wa.me/${receiptMobile}?text=${encodeURIComponent(receiptMessage)}`} target="_blank" rel="noreferrer" className="btn-secondary text-xs">
                  Send via WhatsApp
                </a>
                <a href={`sms:${receiptMobile}?body=${encodeURIComponent(receiptMessage)}`} className="btn-secondary text-xs">
                  Send SMS
                </a>
              </>
            )}
            <button type="button" className="btn-secondary text-xs" onClick={() => navigator.clipboard.writeText(receiptMessage)}>
              Copy SMS Text
            </button>
            <button type="button" className="btn-secondary text-xs" onClick={onCancel}>
              Back to Fee Collection
            </button>
          </div>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <div className="grid gap-3 md:col-span-2 md:grid-cols-[1fr_1fr_2fr_auto]">
          <label className="text-sm font-semibold text-[#303247]">
            Class
            <select className="field mt-1" value={studentClass} onChange={(event) => setStudentClass(event.target.value)}>
              {CLASS_OPTIONS.map((cls) => (
                <option key={cls} value={cls}>{cls}</option>
              ))}
            </select>
          </label>
          <label className="text-sm font-semibold text-[#303247]">
            Section
            <select className="field mt-1" value={studentSection} onChange={(event) => setStudentSection(event.target.value)}>
              {formSectionOptions.map((section) => (
                <option key={section} value={section}>{section}</option>
              ))}
            </select>
          </label>
          <label className="text-sm font-semibold text-[#303247]">
            Search
            <input
              className="field mt-1"
              value={studentSearch}
              onChange={(event) => setStudentSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  loadStudents();
                }
              }}
              placeholder="Name or admission number"
            />
          </label>
          <div className="flex items-end">
            <button type="button" className="btn-secondary w-full" onClick={loadStudents} disabled={studentsLoading}>
              {studentsLoading ? "Loading..." : "Load"}
            </button>
          </div>
        </div>
        <label className="text-sm font-semibold text-[#303247] md:col-span-2">
          Student
          <select className="field mt-1" value={studentId} onChange={(event) => setStudentId(event.target.value)} required>
            <option value="">{studentsLoading ? "Loading students..." : "Select student"}</option>
            {students.map((student) => (
              <option key={student.id} value={student.id}>
                {student.studentName} ({student.admissionNumber || student.id}) · Class {student.class || "--"}{student.section || ""} · Due ₹{Number(student.totalFeesDue ?? 0).toLocaleString("en-IN")}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-semibold text-[#303247]">
          Amount
          <input className="field mt-1" type="number" min="1" value={amount} onChange={(event) => setAmount(event.target.value)} required />
        </label>
        <label className="text-sm font-semibold text-[#303247]">
          Fee type
          <select className="field mt-1" value={paymentType} onChange={(event) => setPaymentType(event.target.value)}>
            {(studentFeeHeads && studentFeeHeads.length > 0 ? studentFeeHeads : [
              { name: "Tuition Fee", committed: 0 }, { name: "Books Fee", committed: 0 }, { name: "Transport Fee", committed: 0 }, { name: "Other Fee", committed: 0 }
            ]).map((head) => {
              const val = head.name.toLowerCase().replace(/\s+/g, "_");
              return <option key={val} value={val}>{head.name}</option>;
            })}
          </select>
        </label>
        <label className="text-sm font-semibold text-[#303247] md:col-span-2">
          Note
          <input className="field mt-1" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Optional note" />
        </label>
      </div>

      <div className="rounded-2xl border border-[#e3e6f0] bg-[#f9faff] p-4">
        <p className="mb-3 text-sm font-bold text-[#1f2136]">Payment Method</p>
        <div className="flex flex-wrap gap-2">
          {PAYMENT_METHODS.map((pm) => (
            <button
              key={pm.value}
              type="button"
              onClick={() => setMethod(pm.value)}
              className={`rounded-full px-4 py-2 text-sm font-bold transition ${
                method === pm.value
                  ? "bg-[#2d3094] text-white shadow-sm"
                  : "bg-white text-[#475067] ring-1 ring-[#e3e6f0] hover:bg-[#f3f4fb]"
              }`}
            >
              {pm.label}
            </button>
          ))}
        </div>

        <div className="mt-4">
          {method === "cash" && (
            <div className="rounded-xl bg-[#e6f8ef] px-4 py-5 text-center text-sm font-semibold text-[#0f8d52]">
              Cash payment selected — ready to record
            </div>
          )}

          {method === "bank_transfer" && (
            <div className="grid gap-3 md:grid-cols-2">
              <label className="text-sm font-semibold text-[#303247]">
                Bank Name
                <input className="field mt-1" value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="e.g. HDFC Bank" />
              </label>
              <label className="text-sm font-semibold text-[#303247]">
                Transaction Reference
                <input className="field mt-1" value={bankRef} onChange={(e) => setBankRef(e.target.value)} placeholder="e.g. NEFT Ref No." />
              </label>
            </div>
          )}

          {method === "upi" && (
            <UpiQr
              upiId={upi.upiId}
              payeeName={upi.payeeName}
              amount={Number(amount) > 0 ? Number(amount) : undefined}
              note={selectedStudent ? `Fee - ${selectedStudent.studentName}` : "Fee payment"}
              size={190}
            />
          )}

          {method === "cheque" && (
            <div className="grid gap-3 md:grid-cols-3">
              <label className="text-sm font-semibold text-[#303247]">
                Cheque Number
                <input className="field mt-1" value={chequeNumber} onChange={(e) => setChequeNumber(e.target.value)} placeholder="e.g. 123456" />
              </label>
              <label className="text-sm font-semibold text-[#303247]">
                Bank Name
                <input className="field mt-1" value={chequeBank} onChange={(e) => setChequeBank(e.target.value)} placeholder="e.g. SBI" />
              </label>
              <label className="text-sm font-semibold text-[#303247]">
                Date
                <div className="mt-1"><DatePicker value={chequeDate} onChange={(e) => setChequeDate(e.target.value)} /></div>
              </label>
            </div>
          )}

          {method === "card" && (
            <div className="grid gap-3 md:grid-cols-3">
              <label className="text-sm font-semibold text-[#303247]">
                Card Type
                <select className="field mt-1" value={cardType} onChange={(e) => setCardType(e.target.value)}>
                  <option value="">Select</option>
                  <option value="visa">Visa</option>
                  <option value="mastercard">Mastercard</option>
                  <option value="rupay">RuPay</option>
                  <option value="amex">Amex</option>
                  <option value="other">Other</option>
                </select>
              </label>
              <label className="text-sm font-semibold text-[#303247]">
                Last 4 Digits
                <input className="field mt-1" value={cardLast4} onChange={(e) => setCardLast4(e.target.value)} maxLength={4} placeholder="e.g. 1234" />
              </label>
              <label className="text-sm font-semibold text-[#303247]">
                Transaction ID
                <input className="field mt-1" value={cardTxnId} onChange={(e) => setCardTxnId(e.target.value)} placeholder="e.g. Txn123" />
              </label>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" disabled={loading || isPaidInFull || balanceLoading}>
          {loading ? "Processing..." : isPaidInFull ? "Already Paid" : `Pay via ${PAYMENT_METHODS.find((m) => m.value === method)?.label || method}`}
        </button>
        <button type="button" onClick={onCancel} className="btn-secondary">Close</button>
      </div>
    </form>
  );
}
