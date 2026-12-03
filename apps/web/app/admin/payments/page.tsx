"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ClipboardCopy,
  Download,
  IndianRupee,
  ListChecks,
  MessageCircle,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Search,
  Sparkles,
  Wallet,
  XCircle
} from "lucide-react";
import type { Payment } from "@/types/fee.types";
import { DatePicker } from "@/components/DatePicker";
import { FeeStatusBadge, PaymentMethodBadge } from "@/components/FeeComponents";
import { PageHeader } from "@/components/PageHeader";
import OverlayPortal from "@/components/OverlayPortal";
import { usePopup } from "@/components/CenterPopup";
import { PaginationControls } from "@/components/PaginationControls";
import { ResponsiveTable, type Column } from "@/components/ResponsiveTable";
import { StudentFeeLedgerDrawer } from "@/components/StudentFeeLedgerDrawer";
import { StudentSearchPicker, type StudentPickerOption } from "@/components/StudentSearchPicker";
import { useAdminSession } from "@/components/AdminSessionContext";
import { useAcademicYears } from "@/components/AcademicYearContext";
import { adminApiRequest } from "@/lib/adminApiClient";
import { openInternalRoute } from "@/lib/desktopBridge";
import { computePaymentsPageStats } from "@/lib/feeLedgerHelpers";
import { CLASS_LABELS, CLASS_SELECTOR_CLASSES } from "@/lib/studentClasses";
import { UpiQr, DEFAULT_UPI_ID, DEFAULT_UPI_PAYEE_NAME } from "@/components/UpiQr";
import { useRefreshOnFocus } from "@/lib/useRefreshOnFocus";
import { useClassSections } from "@/lib/useClassSections";

type PaymentMethod = "cash" | "bank_transfer" | "upi" | "cheque" | "card";
type FeeHeadOption = { name: string; original: number; committed: number };

type LedgerSummaryState = {
  totalFeeAmount: number;
  totalFeesPaid: number;
  totalFeesDue: number;
  feeStatus: string;
  concessionAmount?: number;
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
  { value: "upi", label: "UPI QR" },
  { value: "bank_transfer", label: "Bank Transfer" },
  { value: "cheque", label: "Cheque" },
  { value: "card", label: "Card" }
];

const RECEIPTS_PAGE_SIZE = 25;

function formatPaymentDate(value: unknown): string {
  if (!value) return "--";
  if (typeof value === "string") {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? "--" : d.toLocaleDateString("en-IN");
  }
  if (typeof value === "object" && value) {
    const rec = value as Record<string, unknown>;
    const secs = Number(rec._seconds ?? rec.seconds ?? NaN);
    if (Number.isFinite(secs)) return new Date(secs * 1000).toLocaleDateString("en-IN");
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

function inr(n: number): string {
  return `₹${Math.max(0, Math.round(n || 0)).toLocaleString("en-IN")}`;
}

export default function PaymentsPage() {
  const { role, hasPermission: dynamicHasPermission } = useAdminSession();
  const { selectedYear } = useAcademicYears();
  const canRecordPayment = Boolean(role && dynamicHasPermission("fees.create"));
  const canCancelPayment = Boolean(role && dynamicHasPermission("fees.create"));
  const toast = usePopup();
  const { sectionsFor } = useClassSections();

  const [mode, setMode] = useState<"history" | "collect">("history");
  const [collectStudentId, setCollectStudentId] = useState("");
  const [ledgerStudentId, setLedgerStudentId] = useState<string | null>(null);

  // Receipts & History state
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(0);
  const [pageCursors, setPageCursors] = useState<(string | null)[]>([null]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);

  const [filterClass, setFilterClass] = useState("");
  const [filterSection, setFilterSection] = useState("");
  const [filterStudentId, setFilterStudentId] = useState("");
  const [filterMethod, setFilterMethod] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterSearch, setFilterSearch] = useState("");
  const [filterDateFrom, setFilterDateFrom] = useState("");
  const [filterDateTo, setFilterDateTo] = useState("");

  const [cancelTarget, setCancelTarget] = useState<Payment | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);

  const filterSectionOptions = filterClass ? sectionsFor(filterClass) : [];
  useEffect(() => {
    if (!filterClass) setFilterSection("");
    else if (filterSection && !filterSectionOptions.includes(filterSection)) setFilterSection("");
  }, [filterClass, filterSection, filterSectionOptions]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const sid = params.get("studentId") || "";
    if (sid) {
      setFilterStudentId(sid);
      setCollectStudentId(sid);
    }
    if (params.get("collect") === "1" && canRecordPayment) {
      setMode("collect");
    }
  }, [canRecordPayment]);

  const fetchPayments = useCallback(
    async (options: {
      cursor?: string | null;
      page?: number;
      fresh?: boolean;
      resetFilters?: boolean;
    } = {}) => {
      if (!selectedYear?.id) {
        setPayments([]);
        setLoading(false);
        setNextCursor(null);
        setHasMore(false);
        return;
      }
      const reset = Boolean(options.resetFilters);
      const targetPage = options.page ?? (reset ? 0 : currentPage);
      const targetCursor =
        options.cursor !== undefined ? options.cursor : reset ? null : pageCursors[targetPage] ?? null;

      try {
        setLoading(true);
        const params = new URLSearchParams({
          pageSize: String(RECEIPTS_PAGE_SIZE),
          academicYearId: selectedYear.id
        });
        if (!reset) {
          if (filterClass) params.set("classId", filterClass);
          if (filterSection) params.set("sectionId", filterSection);
          if (filterStudentId) params.set("studentId", filterStudentId);
          if (filterMethod) params.set("paymentMode", filterMethod);
          if (filterStatus) params.set("status", filterStatus);
          if (filterSearch.trim()) params.set("q", filterSearch.trim());
          if (filterDateFrom) params.set("dateFrom", filterDateFrom);
          if (filterDateTo) params.set("dateTo", filterDateTo);
        }
        if (targetCursor) params.set("cursor", targetCursor);

        const data = await adminApiRequest<{
          success?: boolean;
          data: Payment[];
          nextCursor?: string | null;
          hasMore?: boolean;
        }>(`/api/admin/payments?${params.toString()}`, undefined, options.fresh ? { fresh: true } : undefined);

        setPayments(data.data ?? []);
        setNextCursor(data.nextCursor ?? null);
        setHasMore(Boolean(data.hasMore));
        setCurrentPage(targetPage);
        setPageCursors((prev) => {
          const next = targetPage === 0 ? [null] : prev.slice(0, targetPage + 1);
          if (data.nextCursor) next[targetPage + 1] = data.nextCursor;
          return next;
        });
      } catch (err) {
        toast.error("Failed to load payments.", err instanceof Error ? err.message : undefined);
        setPayments([]);
        setNextCursor(null);
        setHasMore(false);
      } finally {
        setLoading(false);
      }
    },
    [
      selectedYear?.id,
      currentPage,
      pageCursors,
      filterClass,
      filterSection,
      filterStudentId,
      filterMethod,
      filterStatus,
      filterSearch,
      filterDateFrom,
      filterDateTo,
      toast
    ]
  );

  useEffect(() => {
    void fetchPayments({ page: 0, cursor: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedYear?.id]);

  useRefreshOnFocus(() => {
    if (selectedYear?.id && mode === "history") {
      void fetchPayments({ fresh: true });
    }
  });

  const handleClearFilters = () => {
    setFilterClass("");
    setFilterSection("");
    setFilterStudentId("");
    setFilterMethod("");
    setFilterStatus("");
    setFilterSearch("");
    setFilterDateFrom("");
    setFilterDateTo("");
    void fetchPayments({ page: 0, cursor: null, fresh: true, resetFilters: true });
  };

  const handleCancel = async () => {
    if (!cancelTarget || !cancelReason.trim()) return;
    setCancelling(true);
    try {
      const result = await adminApiRequest<{ ok: boolean; message: string }>(
        `/api/admin/finance/receipt/${cancelTarget.id}/cancel`,
        {
          method: "POST",
          body: JSON.stringify({ reason: cancelReason.trim() })
        }
      );
      toast.success(result.message || "Cancellation request submitted for approval.");
      setCancelTarget(null);
      setCancelReason("");
      void fetchPayments({ page: currentPage, cursor: pageCursors[currentPage] ?? null, fresh: true });
    } catch (err) {
      toast.error("Failed to cancel receipt.", err instanceof Error ? err.message : undefined);
    } finally {
      setCancelling(false);
    }
  };

  const pageStats = useMemo(() => computePaymentsPageStats(payments), [payments]);

  const columns = useMemo<Column<Payment>[]>(
    () => [
      {
        key: "receiptNumber",
        header: "Receipt #",
        cell: (p) => (
          <span className="font-mono text-xs font-extrabold text-primary">
            {p.receiptNumber ? `#${p.receiptNumber}` : "—"}
          </span>
        )
      },
      {
        key: "student",
        header: "Student",
        primary: true,
        cell: (p) => (
          <button
            type="button"
            onClick={() => setLedgerStudentId(p.studentId)}
            className="group text-left"
            title="Open student fee ledger"
          >
            <span className="block font-bold text-foreground group-hover:text-primary group-hover:underline">
              {p.studentName || "Student"}
            </span>
            <span className="block text-[11px] font-medium text-muted-foreground">
              {p.admissionNumber || "Online payment"}
            </span>
          </button>
        )
      },
      {
        key: "feeHead",
        header: "Fee Head",
        cell: (p) => (
          <span className="font-semibold capitalize text-foreground/85">
            {String(p.paymentType || p.feeType || "tuition").replaceAll("_", " ")}
          </span>
        )
      },
      {
        key: "method",
        header: "Mode",
        cell: (p) => <PaymentMethodBadge method={p.paymentMethod} />
      },
      {
        key: "date",
        header: "Date",
        cell: (p) => (
          <span className="text-xs font-medium text-muted-foreground">
            {formatPaymentDate(p.paymentDate ?? p.createdAt)}
          </span>
        )
      },
      {
        key: "amount",
        header: "Amount",
        align: "right",
        cell: (p) => (
          <span className="font-extrabold tabular-nums text-emerald-600">
            ₹{p.amountPaid.toLocaleString("en-IN")}
          </span>
        )
      },
      {
        key: "status",
        header: "Status",
        cell: (p) => <FeeStatusBadge status={p.status} size="sm" />
      },
      {
        key: "actions",
        header: "Actions",
        align: "right",
        hideLabelOnCard: true,
        cell: (p) => (
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setLedgerStudentId(p.studentId)}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-bold text-foreground hover:bg-muted"
            >
              <Wallet size={12} /> Ledger
            </button>
            {p.status !== "cancelled" && p.status !== "cancellation_requested" && (
              <>
                <a
                  href={`/receipts/print/${p.receiptId || p.id}`}
                  onClick={(e) => {
                    e.preventDefault();
                    openInternalRoute(`/receipts/print/${p.receiptId || p.id}`);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-primary/10 px-2.5 py-1 text-[11px] font-bold text-primary hover:bg-primary/20"
                >
                  <Printer size={12} /> Print
                </a>
                {canCancelPayment && p.status === "completed" && (
                  <button
                    type="button"
                    onClick={() => {
                      setCancelTarget(p);
                      setCancelReason("");
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-600 hover:bg-rose-100"
                  >
                    <XCircle size={12} /> Cancel
                  </button>
                )}
              </>
            )}
          </div>
        )
      }
    ],
    [canCancelPayment]
  );

  return (
    <>
      <PageHeader
        title="Collect Fee & Receipts"
        description="Search any student instantly to inspect balances, collect fee heads, issue receipts, or review payment history."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-border bg-card p-1">
              <button
                type="button"
                onClick={() => setMode("history")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold transition ${
                  mode === "history"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <ListChecks size={14} /> Receipts History
              </button>
              {canRecordPayment && (
                <button
                  type="button"
                  onClick={() => setMode("collect")}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold transition ${
                    mode === "collect"
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Plus size={14} /> Collect Fee Desk
                </button>
              )}
            </div>
          </div>
        }
      />

      <section className="space-y-5 p-4 md:p-7">
        {!selectedYear?.id && (
          <div className="card p-5 text-sm font-semibold text-muted-foreground">
            Select an academic year in the top bar before collecting fees or loading receipts.
          </div>
        )}

        {mode === "collect" && canRecordPayment ? (
          <CollectFeeCounter
            academicYearId={selectedYear?.id ?? ""}
            initialStudentId={collectStudentId}
            onStudentChange={setCollectStudentId}
            onOpenFullLedger={(sid) => setLedgerStudentId(sid)}
            onPaymentComplete={() => {
              void fetchPayments({ page: 0, cursor: null, fresh: true });
            }}
            onViewHistory={() => setMode("history")}
          />
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="card p-5">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Loaded Receipts</p>
                <p className="mt-2.5 text-[28px] font-extrabold leading-none text-foreground">{payments.length}</p>
              </div>
              <div className="card p-5">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Completed Total</p>
                <p className="mt-2.5 text-[28px] font-extrabold leading-none text-emerald-600">
                  {inr(pageStats.completedTotal)}
                </p>
              </div>
              <div className="card p-5">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Average Receipt</p>
                <p className="mt-2.5 text-[28px] font-extrabold leading-none text-foreground">
                  {inr(pageStats.averageCompleted)}
                </p>
              </div>
              <div className="card p-5">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Pending Cancel</p>
                <p
                  className={`mt-2.5 text-[28px] font-extrabold leading-none ${
                    pageStats.pendingCancelCount > 0 ? "text-amber-600" : "text-foreground"
                  }`}
                >
                  {pageStats.pendingCancelCount}
                </p>
              </div>
            </div>

            <div className="card space-y-3 p-4">
              <div className="grid gap-3 md:grid-cols-4 lg:grid-cols-6">
                <label className="block text-xs font-semibold text-muted-foreground md:col-span-2">
                  Search Receipt / Student / Admission #
                  <div className="relative mt-1">
                    <Search
                      size={14}
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                    />
                    <input
                      className="field !pl-9"
                      placeholder="Type receipt #, name, admission no…"
                      value={filterSearch}
                      onChange={(e) => setFilterSearch(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void fetchPayments({ page: 0, cursor: null, fresh: true });
                        }
                      }}
                    />
                  </div>
                </label>

                <label className="block text-xs font-semibold text-muted-foreground">
                  Class
                  <select
                    className="field mt-1"
                    value={filterClass}
                    onChange={(e) => setFilterClass(e.target.value)}
                  >
                    <option value="">All Classes</option>
                    {CLASS_SELECTOR_CLASSES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-xs font-semibold text-muted-foreground">
                  Section
                  <select
                    className="field mt-1"
                    value={filterSection}
                    disabled={!filterClass}
                    onChange={(e) => setFilterSection(e.target.value)}
                  >
                    <option value="">All</option>
                    {filterSectionOptions.map((sec) => (
                      <option key={sec} value={sec}>
                        {sec}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-xs font-semibold text-muted-foreground">
                  Mode
                  <select
                    className="field mt-1"
                    value={filterMethod}
                    onChange={(e) => setFilterMethod(e.target.value)}
                  >
                    <option value="">All Modes</option>
                    {PAYMENT_METHODS.map((pm) => (
                      <option key={pm.value} value={pm.value}>
                        {pm.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-xs font-semibold text-muted-foreground">
                  Status
                  <select
                    className="field mt-1"
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                  >
                    <option value="">Active (Default)</option>
                    <option value="completed">Completed</option>
                    <option value="cancellation_requested">Cancel Pending</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap items-end justify-between gap-3 border-t border-border pt-3">
                <div className="flex flex-wrap items-end gap-3">
                  <label className="text-xs font-semibold text-muted-foreground">
                    From
                    <div className="mt-1">
                      <DatePicker value={filterDateFrom} onChange={(e) => setFilterDateFrom(e.target.value)} />
                    </div>
                  </label>
                  <label className="text-xs font-semibold text-muted-foreground">
                    To
                    <div className="mt-1">
                      <DatePicker value={filterDateTo} onChange={(e) => setFilterDateTo(e.target.value)} />
                    </div>
                  </label>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={handleClearFilters}
                    disabled={loading}
                  >
                    Clear Filters
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => void fetchPayments({ page: 0, cursor: null, fresh: true })}
                    disabled={loading}
                  >
                    <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Apply Filters
                  </button>
                </div>
              </div>
            </div>

            {loading ? (
              <div className="card py-12 text-center text-sm font-medium text-muted-foreground">
                Loading payment receipts…
              </div>
            ) : (
              <>
                <ResponsiveTable
                  columns={columns}
                  rows={payments}
                  rowKey={(row) => row.id}
                  empty="No matching payment receipts found. Adjust filters or switch to Collect Fee Desk."
                />
                {payments.length > 0 && (
                  <PaginationControls
                    page={currentPage}
                    pageSize={RECEIPTS_PAGE_SIZE}
                    itemCount={payments.length}
                    itemLabel="receipts"
                    hasPrevious={currentPage > 0}
                    hasNext={hasMore}
                    loading={loading}
                    onPrevious={() => {
                      if (currentPage === 0) return;
                      const prev = currentPage - 1;
                      void fetchPayments({ page: prev, cursor: pageCursors[prev] ?? null });
                    }}
                    onNext={() => {
                      if (!nextCursor) return;
                      void fetchPayments({ page: currentPage + 1, cursor: nextCursor });
                    }}
                  />
                )}
              </>
            )}
          </>
        )}
      </section>

      <StudentFeeLedgerDrawer
        studentId={ledgerStudentId}
        academicYearId={selectedYear?.id ?? ""}
        canCollect={canRecordPayment}
        onClose={() => setLedgerStudentId(null)}
        onCollectFee={(sid) => {
          setLedgerStudentId(null);
          setCollectStudentId(sid);
          setMode("collect");
        }}
      />

      {cancelTarget && (
        <OverlayPortal>
          <div
            className="fixed inset-0 z-[120] grid place-items-center bg-black/45 p-4 backdrop-blur-xs"
            onClick={() => setCancelTarget(null)}
          >
            <div
              className="card max-h-[90vh] w-full max-w-md overflow-y-auto p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-lg font-extrabold text-foreground">Cancel Fee Receipt</h3>
              <p className="mt-1 text-xs font-medium text-muted-foreground">
                Receipt #{cancelTarget.receiptNumber || cancelTarget.id} · {cancelTarget.studentName} ·{" "}
                {inr(cancelTarget.amountPaid)}
              </p>
              <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-800">
                Submitting a cancellation request notifies the Super Admin / Principal in ERP &amp; Telegram before
                reversing the balance.
              </p>
              <label className="mt-4 block text-xs font-bold text-foreground">
                Cancellation Reason *
                <textarea
                  rows={3}
                  className="field mt-1"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Why should this receipt be cancelled? (e.g., duplicate entry, wrong student)"
                  required
                />
              </label>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCancelTarget(null)}
                  className="btn-secondary"
                  disabled={cancelling}
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => void handleCancel()}
                  disabled={cancelling || !cancelReason.trim()}
                  className="btn-primary bg-rose-600 hover:bg-rose-700 disabled:opacity-50"
                >
                  {cancelling ? "Submitting…" : "Request Cancellation"}
                </button>
              </div>
            </div>
          </div>
        </OverlayPortal>
      )}
    </>
  );
}

function CollectFeeCounter({
  academicYearId,
  initialStudentId,
  onStudentChange,
  onOpenFullLedger,
  onPaymentComplete,
  onViewHistory
}: {
  academicYearId: string;
  initialStudentId: string;
  onStudentChange: (id: string) => void;
  onOpenFullLedger: (id: string) => void;
  onPaymentComplete: () => void;
  onViewHistory: () => void;
}) {
  const toast = usePopup();
  const [selectedStudent, setSelectedStudent] = useState<StudentPickerOption | null>(null);
  const [studentId, setStudentId] = useState(initialStudentId);
  const [ledger, setLedger] = useState<LedgerSummaryState | null>(null);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  const [amount, setAmount] = useState("");
  const [paymentType, setPaymentType] = useState("tuition_fee");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<PaymentSuccessReceipt | null>(null);
  const [upi, setUpi] = useState<{ upiId: string; payeeName: string }>({
    upiId: DEFAULT_UPI_ID,
    payeeName: DEFAULT_UPI_PAYEE_NAME
  });

  // Method-specific details
  const [bankName, setBankName] = useState("");
  const [bankRef, setBankRef] = useState("");
  const [chequeNumber, setChequeNumber] = useState("");
  const [chequeBank, setChequeBank] = useState("");
  const [chequeDate, setChequeDate] = useState("");
  const [cardType, setCardType] = useState("");
  const [cardLast4, setCardLast4] = useState("");
  const [cardTxnId, setCardTxnId] = useState("");

  useEffect(() => {
    setStudentId(initialStudentId);
  }, [initialStudentId]);

  useEffect(() => {
    adminApiRequest<{ ok: boolean; settings: { upiId?: string; payeeName?: string } | null }>(
      "/api/admin/payment-settings"
    )
      .then((res) => {
        if (res.settings) {
          setUpi({
            upiId: res.settings.upiId || DEFAULT_UPI_ID,
            payeeName: res.settings.payeeName || DEFAULT_UPI_PAYEE_NAME
          });
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!studentId) {
      setLedger(null);
      return;
    }
    let active = true;
    setLedgerLoading(true);
    const qs = academicYearId ? `?academicYearId=${encodeURIComponent(academicYearId)}` : "";
    adminApiRequest<{
      ok?: boolean;
      student?: Record<string, unknown>;
      summary?: {
        totalFeeAmount?: number;
        totalFeesPaid?: number;
        totalFeesDue?: number;
        feeStatus?: string;
        concessionAmount?: number;
        feeHeads?: FeeHeadOption[];
      };
    }>(`/api/admin/finance/student-ledger/${encodeURIComponent(studentId)}${qs}`, undefined, { fresh: true })
      .then((res) => {
        if (!active) return;
        const s = res.summary;
        const stu = res.student;
        if (stu) {
          setSelectedStudent({
            id: studentId,
            studentName: String(stu.studentName || selectedStudent?.studentName || "Student"),
            admissionNumber: String(stu.admissionNumber || ""),
            class: String(stu.class || ""),
            section: String(stu.section || ""),
            fatherName: String(stu.fatherName || ""),
            fatherPhone: String(stu.fatherPhone || stu.phone || ""),
            phone: String(stu.phone || ""),
            totalFeeAmount: Number(s?.totalFeeAmount ?? stu.totalFeeAmount ?? 0),
            totalFeesPaid: Number(s?.totalFeesPaid ?? stu.totalFeesPaid ?? 0),
            totalFeesDue: Math.max(0, Number(s?.totalFeesDue ?? stu.totalFeesDue ?? 0)),
            feeStatus: String(s?.feeStatus ?? stu.feeStatus ?? "pending")
          });
        }
        if (s) {
          const heads = Array.isArray(s.feeHeads) ? s.feeHeads : [];
          setLedger({
            totalFeeAmount: Number(s.totalFeeAmount ?? 0),
            totalFeesPaid: Number(s.totalFeesPaid ?? 0),
            totalFeesDue: Math.max(0, Number(s.totalFeesDue ?? 0)),
            feeStatus: String(s.feeStatus || "pending"),
            concessionAmount: Number(s.concessionAmount ?? 0),
            feeHeads: heads
          });
          if (heads.length > 0) {
            setPaymentType(heads[0]!.name.toLowerCase().replace(/\s+/g, "_"));
          }
          const due = Math.max(0, Number(s.totalFeesDue ?? 0));
          setAmount((prev) => (prev && Number(prev) > 0 ? prev : due > 0 ? String(due) : ""));
        }
      })
      .catch(() => {
        if (active) setLedger(null);
      })
      .finally(() => {
        if (active) setLedgerLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentId, academicYearId, refreshTick]);

  const dueAmount = ledger ? ledger.totalFeesDue : Math.max(0, Number(selectedStudent?.totalFeesDue ?? 0));
  const totalFee = ledger ? ledger.totalFeeAmount : Number(selectedStudent?.totalFeeAmount ?? 0);
  const totalPaid = ledger ? ledger.totalFeesPaid : Number(selectedStudent?.totalFeesPaid ?? 0);
  const isPaidInFull =
    Boolean(studentId) &&
    !ledgerLoading &&
    (ledger?.feeStatus === "paid" || (dueAmount <= 0 && totalPaid > 0));

  const feeHeadOptions = useMemo(() => {
    if (ledger?.feeHeads && ledger.feeHeads.length > 0) return ledger.feeHeads;
    return [
      { name: "Tuition Fee", original: 0, committed: 0 },
      { name: "Books Fee", original: 0, committed: 0 },
      { name: "Transport Fee", original: 0, committed: 0 },
      { name: "Other Fee", original: 0, committed: 0 }
    ];
  }, [ledger?.feeHeads]);

  const buildMethodNote = () => {
    const parts: string[] = [];
    if (note.trim()) parts.push(note.trim());
    if (method === "bank_transfer") {
      if (bankName) parts.push(`Bank: ${bankName}`);
      if (bankRef) parts.push(`Ref: ${bankRef}`);
    } else if (method === "cheque") {
      if (chequeNumber) parts.push(`Cheque: ${chequeNumber}`);
      if (chequeBank) parts.push(`Bank: ${chequeBank}`);
      if (chequeDate) parts.push(`Date: ${chequeDate}`);
    } else if (method === "card") {
      if (cardType) parts.push(`Card: ${cardType}`);
      if (cardLast4) parts.push(`Last4: ${cardLast4}`);
      if (cardTxnId) parts.push(`Txn: ${cardTxnId}`);
    }
    return parts.join(" | ") || `Payment via ${method}`;
  };

  const buildTransactionId = () => {
    const ts = Date.now();
    switch (method) {
      case "bank_transfer":
        return bankRef ? `BT-${bankRef}` : `BT-${ts}`;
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

  async function handleCollect(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    const payable = Number(amount);
    if (!studentId) {
      toast.error("Select a student first.");
      return;
    }
    if (!Number.isFinite(payable) || payable <= 0) {
      toast.error("Enter a valid positive amount.");
      return;
    }
    if (isPaidInFull) {
      toast.error("Fee already settled.", "This student has no pending balance.");
      return;
    }

    setSubmitting(true);
    setReceipt(null);
    try {
      const order = await adminApiRequest<{ ok: true; orderId: string; providerOrderId: string; amount: number }>(
        "/api/fees/order",
        {
          method: "POST",
          body: JSON.stringify({
            studentId,
            amount: payable,
            paymentType,
            feeType: paymentType,
            note: buildMethodNote()
          })
        }
      );
      const confirmation = await adminApiRequest<{
        ok: true;
        paymentId: string;
        receiptId: string;
        receiptNumber: string;
        amount: number;
      }>("/api/fees/confirm", {
        method: "POST",
        body: JSON.stringify({
          orderId: order.orderId,
          transactionId: buildTransactionId(),
          method
        })
      });

      const nextDue = Math.max(0, dueAmount - confirmation.amount);
      const createdReceipt: PaymentSuccessReceipt = {
        paymentId: confirmation.paymentId,
        receiptId: confirmation.receiptId,
        receiptNumber: confirmation.receiptNumber,
        amount: confirmation.amount,
        balanceDue: nextDue,
        studentName: selectedStudent?.studentName || "Student",
        mobile: selectedStudent?.fatherPhone || selectedStudent?.phone || "",
        paymentDate: new Date().toISOString(),
        providerOrderId: order.providerOrderId
      };
      setReceipt(createdReceipt);
      setAmount(nextDue > 0 ? String(nextDue) : "");
      setNote("");
      setRefreshTick((k) => k + 1);
      toast.success(
        `Receipt ${confirmation.receiptNumber} Issued`,
        `${inr(confirmation.amount)} received from ${createdReceipt.studentName}. Remaining due: ${inr(nextDue)}.`
      );
      onPaymentComplete();
    } catch (err) {
      toast.error("Payment failed", err instanceof Error ? err.message : "Unable to complete payment.");
    } finally {
      setSubmitting(false);
    }
  }

  const receiptTargetId = receipt?.receiptId || receipt?.paymentId || "";
  const receiptMobile = receipt?.mobile ? `91${receipt.mobile.replace(/\D/g, "").slice(-10)}` : "";
  const receiptMessage = receipt
    ? [
        "Dear Parent,",
        `Fee payment received for ${receipt.studentName}.`,
        "",
        `Receipt No: ${receipt.receiptNumber}`,
        `Amount Paid: ${inr(receipt.amount)}`,
        `Balance Due: ${inr(receipt.balanceDue)}`,
        `Date: ${new Date(receipt.paymentDate).toLocaleDateString("en-GB")}`,
        "",
        "Sri Narayana High School"
      ].join("\n")
    : "";

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
      {/* Left Column: Instant Student Picker + Live Ledger Breakdown */}
      <div className="space-y-4">
        <div className="card space-y-4 p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-foreground">1. Find Student</h2>
              <p className="text-xs font-medium text-muted-foreground">
                Search instantly across all classes or narrow by class &amp; section.
              </p>
            </div>
            {studentId && (
              <button
                type="button"
                onClick={() => onOpenFullLedger(studentId)}
                className="inline-flex items-center gap-1 rounded-xl border border-border bg-muted/50 px-3 py-1.5 text-xs font-bold text-primary hover:bg-muted"
              >
                <Wallet size={13} /> Full Ledger
              </button>
            )}
          </div>

          <StudentSearchPicker
            academicYearId={academicYearId}
            value={studentId}
            selectedStudent={selectedStudent}
            showClassFilter
            onSelect={(stu) => {
              setSelectedStudent(stu);
              setReceipt(null);
              setAmount("");
              const nextId = stu?.id ?? "";
              setStudentId(nextId);
              onStudentChange(nextId);
            }}
          />
        </div>

        {studentId && (
          <div className="card space-y-4 p-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-foreground">Fee Summary</h3>
                <p className="text-xs text-muted-foreground">
                  {selectedStudent?.class
                    ? `Class ${CLASS_LABELS[selectedStudent.class] ?? selectedStudent.class}${
                        selectedStudent.section ? ` - ${selectedStudent.section}` : ""
                      }`
                    : "Current Academic Year"}
                </p>
              </div>
              {ledgerLoading ? (
                <span className="text-xs font-semibold text-muted-foreground">Refreshing…</span>
              ) : (
                <FeeStatusBadge
                  status={
                    ((ledger?.feeStatus || selectedStudent?.feeStatus || "pending") === "paid"
                      ? "approved"
                      : (ledger?.feeStatus || selectedStudent?.feeStatus || "pending")) as
                      | "pending"
                      | "approved"
                      | "rejected"
                      | "completed"
                      | "pending_payment"
                      | "cancellation_requested"
                      | "cancelled"
                  }
                  size="sm"
                />
              )}
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-border bg-muted/40 p-3">
                <p className="text-[11px] font-bold uppercase text-muted-foreground">Total Fee</p>
                <p className="mt-1 text-base font-extrabold text-foreground">{inr(totalFee)}</p>
              </div>
              <div className="rounded-xl border border-border bg-emerald-50/70 p-3 dark:bg-emerald-950/30">
                <p className="text-[11px] font-bold uppercase text-emerald-700 dark:text-emerald-300">Paid</p>
                <p className="mt-1 text-base font-extrabold text-emerald-700 dark:text-emerald-300">{inr(totalPaid)}</p>
              </div>
              <div className="rounded-xl border border-border bg-amber-50/80 p-3 dark:bg-amber-950/30">
                <p className="text-[11px] font-bold uppercase text-amber-800 dark:text-amber-300">Due</p>
                <p className="mt-1 text-base font-extrabold text-amber-800 dark:text-amber-300">{inr(dueAmount)}</p>
              </div>
            </div>

            {ledger?.feeHeads && ledger.feeHeads.length > 0 && (
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Click a Fee Head to Apply
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {ledger.feeHeads.map((head) => {
                    const slug = head.name.toLowerCase().replace(/\s+/g, "_");
                    const active = paymentType === slug;
                    return (
                      <button
                        key={slug}
                        type="button"
                        onClick={() => {
                          setPaymentType(slug);
                          const suggested = Math.min(dueAmount || head.committed, head.committed);
                          if (suggested > 0) setAmount(String(suggested));
                        }}
                        className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition ${
                          active
                            ? "border-primary bg-primary/10 font-extrabold text-primary"
                            : "border-border bg-card font-semibold text-foreground hover:bg-muted"
                        }`}
                      >
                        <span className="truncate">{head.name}</span>
                        <span className="ml-2 shrink-0 tabular-nums">{inr(head.committed || head.original)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right Column: Clean Fee Counter Checkout */}
      <div className="card p-5 md:p-6">
        <div className="mb-4 flex items-center justify-between gap-2 border-b border-border pb-3">
          <div>
            <h2 className="text-base font-extrabold text-foreground">2. Payment &amp; Receipt Checkout</h2>
            <p className="text-xs font-medium text-muted-foreground">
              Choose amount, fee head, and mode to generate a numbered receipt immediately.
            </p>
          </div>
          <IndianRupee size={18} className="text-primary" />
        </div>

        {isPaidInFull && !receipt && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
            <CheckCircle2 size={17} />
            This student has already settled 100% of their fee for this year.
          </div>
        )}

        {receipt && (
          <div className="mb-5 rounded-2xl border border-emerald-200 bg-emerald-50/90 p-4 text-emerald-950">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 size={18} className="shrink-0 text-emerald-700" />
                <div>
                  <p className="text-sm font-extrabold">
                    Receipt #{receipt.receiptNumber} Issued · {inr(receipt.amount)}
                  </p>
                  <p className="text-xs font-medium text-emerald-800">
                    {receipt.studentName} · Remaining Balance: {inr(receipt.balanceDue)}
                  </p>
                </div>
              </div>
              <Receipt size={18} className="text-emerald-700" />
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <a
                href={`/receipts/print/${receiptTargetId}`}
                onClick={(e) => {
                  e.preventDefault();
                  openInternalRoute(`/receipts/print/${receiptTargetId}`);
                }}
                className="btn-primary text-xs"
              >
                <Printer size={14} /> Print Receipt
              </a>
              <a
                href={`/receipts/print/${receiptTargetId}?download=1`}
                onClick={(e) => {
                  e.preventDefault();
                  openInternalRoute(`/receipts/print/${receiptTargetId}?download=1`);
                }}
                className="btn-secondary text-xs"
              >
                <Download size={14} /> Download PDF
              </a>
              {receiptMobile && (
                <a
                  href={`https://wa.me/${receiptMobile}?text=${encodeURIComponent(receiptMessage)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-secondary text-xs"
                >
                  <MessageCircle size={14} /> WhatsApp
                </a>
              )}
              <button
                type="button"
                className="btn-secondary text-xs"
                onClick={() => {
                  void navigator.clipboard.writeText(receiptMessage);
                  toast.success("Copied", "Receipt summary copied to clipboard.");
                }}
              >
                <ClipboardCopy size={14} /> Copy Text
              </button>
              <button type="button" className="btn-secondary text-xs" onClick={onViewHistory}>
                View All Receipts
              </button>
            </div>
          </div>
        )}

        <form onSubmit={handleCollect} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-semibold text-foreground">
              Amount (₹) *
              <input
                className="field mt-1 text-base font-extrabold"
                type="number"
                min="1"
                step="1"
                placeholder="Enter amount"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                disabled={!studentId || isPaidInFull}
                required
              />
            </label>

            <label className="block text-sm font-semibold text-foreground">
              Fee Head
              <select
                className="field mt-1"
                value={paymentType}
                onChange={(e) => setPaymentType(e.target.value)}
                disabled={!studentId}
              >
                {feeHeadOptions.map((head) => {
                  const val = head.name.toLowerCase().replace(/\s+/g, "_");
                  return (
                    <option key={val} value={val}>
                      {head.name}
                    </option>
                  );
                })}
              </select>
            </label>
          </div>

          {studentId && dueAmount > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-xs font-bold text-muted-foreground">
                <Sparkles size={12} /> Quick Fill:
              </span>
              {[
                { label: `Full Due (${inr(dueAmount)})`, val: dueAmount },
                ...(dueAmount >= 2000 ? [{ label: `50% (${inr(Math.ceil(dueAmount / 2))})`, val: Math.ceil(dueAmount / 2) }] : []),
                ...(dueAmount >= 1000 ? [{ label: "₹1,000", val: 1000 }] : []),
                ...(dueAmount >= 5000 ? [{ label: "₹5,000", val: 5000 }] : [])
              ].map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => setAmount(String(chip.val))}
                  className="rounded-full border border-border bg-muted/60 px-3 py-1 text-xs font-bold text-foreground hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
                >
                  {chip.label}
                </button>
              ))}
            </div>
          )}

          <label className="block text-sm font-semibold text-foreground">
            Receipt Note (Optional)
            <input
              className="field mt-1"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g., Term 2 balance, paid by guardian"
              disabled={!studentId}
            />
          </label>

          <div className="rounded-2xl border border-border bg-muted/30 p-4">
            <p className="mb-3 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
              Payment Method
            </p>
            <div className="flex flex-wrap gap-2">
              {PAYMENT_METHODS.map((pm) => (
                <button
                  key={pm.value}
                  type="button"
                  onClick={() => setMethod(pm.value)}
                  className={`rounded-full px-4 py-2 text-xs font-extrabold transition ${
                    method === pm.value
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "border border-border bg-card text-foreground hover:bg-muted"
                  }`}
                >
                  {pm.label}
                </button>
              ))}
            </div>

            <div className="mt-4">
              {method === "cash" && (
                <p className="rounded-xl bg-emerald-50 px-4 py-3 text-center text-xs font-bold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                  Cash payment selected — ready to collect and issue instant receipt.
                </p>
              )}

              {method === "upi" && (
                <UpiQr
                  upiId={upi.upiId}
                  payeeName={upi.payeeName}
                  amount={Number(amount) > 0 ? Number(amount) : undefined}
                  note={selectedStudent ? `Fee - ${selectedStudent.studentName}` : "Fee payment"}
                  size={180}
                />
              )}

              {method === "bank_transfer" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-semibold text-foreground">
                    Bank Name
                    <input
                      className="field mt-1"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder="e.g., HDFC Bank"
                    />
                  </label>
                  <label className="text-xs font-semibold text-foreground">
                    UTR / Reference #
                    <input
                      className="field mt-1"
                      value={bankRef}
                      onChange={(e) => setBankRef(e.target.value)}
                      placeholder="e.g., NEFT/IMPS Ref"
                    />
                  </label>
                </div>
              )}

              {method === "cheque" && (
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="text-xs font-semibold text-foreground">
                    Cheque Number
                    <input
                      className="field mt-1"
                      value={chequeNumber}
                      onChange={(e) => setChequeNumber(e.target.value)}
                      placeholder="123456"
                    />
                  </label>
                  <label className="text-xs font-semibold text-foreground">
                    Bank Name
                    <input
                      className="field mt-1"
                      value={chequeBank}
                      onChange={(e) => setChequeBank(e.target.value)}
                      placeholder="SBI"
                    />
                  </label>
                  <label className="text-xs font-semibold text-foreground">
                    Cheque Date
                    <div className="mt-1">
                      <DatePicker value={chequeDate} onChange={(e) => setChequeDate(e.target.value)} />
                    </div>
                  </label>
                </div>
              )}

              {method === "card" && (
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="text-xs font-semibold text-foreground">
                    Card Network
                    <select className="field mt-1" value={cardType} onChange={(e) => setCardType(e.target.value)}>
                      <option value="">Select</option>
                      <option value="visa">Visa</option>
                      <option value="mastercard">Mastercard</option>
                      <option value="rupay">RuPay</option>
                      <option value="other">Other</option>
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-foreground">
                    Last 4 Digits
                    <input
                      className="field mt-1"
                      maxLength={4}
                      value={cardLast4}
                      onChange={(e) => setCardLast4(e.target.value)}
                      placeholder="1234"
                    />
                  </label>
                  <label className="text-xs font-semibold text-foreground">
                    POS Txn ID
                    <input
                      className="field mt-1"
                      value={cardTxnId}
                      onChange={(e) => setCardTxnId(e.target.value)}
                      placeholder="Auth Code"
                    />
                  </label>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button type="button" onClick={onViewHistory} className="btn-secondary">
              Back to Receipts
            </button>
            <button
              type="submit"
              disabled={submitting || !studentId || isPaidInFull || ledgerLoading || !(Number(amount) > 0)}
              className="btn-primary px-6"
            >
              {submitting
                ? "Processing Payment…"
                : isPaidInFull
                  ? "Fee Already Settled"
                  : `Collect ${Number(amount) > 0 ? inr(Number(amount)) : "Fee"} & Issue Receipt`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
