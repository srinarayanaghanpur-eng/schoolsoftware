"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  ClipboardCopy,
  Download,
  IndianRupee,
  LayoutGrid,
  List,
  ListChecks,
  MessageCircle,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Search,
  Sparkles,
  Wallet,
  XCircle,
  Zap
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
import { buildCollectFeeRows, computePaymentsPageStats } from "@/lib/feeLedgerHelpers";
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

type StudentDirectoryRow = {
  id: string;
  studentName: string;
  admissionNumber: string;
  className: string;
  section?: string;
  fatherName?: string;
  totalFee: number;
  totalPaid: number;
  totalDue: number;
  feeStatus?: string;
};

type StudentHistoryPayment = {
  id: string;
  receiptNumber?: string;
  amountPaid?: number;
  paymentType?: string;
  feeType?: string;
  paymentMethod?: string;
  status?: string;
  createdAt?: unknown;
  paymentDate?: unknown;
  studentId?: string;
  studentName?: string;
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

  const [mode, setMode] = useState<"history" | "collect">("collect");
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
    const tabParam = params.get("tab") || params.get("view") || "";
    if (!canRecordPayment || tabParam === "history") {
      setMode("history");
    } else if (params.get("collect") === "1" || sid || canRecordPayment) {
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
            {canRecordPayment && (
              <Link
                href="/admin/payments/rapid"
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-extrabold text-amber-700 transition hover:bg-amber-500/20 dark:text-amber-300"
              >
                <Zap size={14} /> Rapid POS
              </Link>
            )}
            <div className="inline-flex rounded-xl border border-border bg-card p-1">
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
                  <Plus size={14} /> Collect Fees
                </button>
              )}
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
            academicYearName={selectedYear?.name ?? ""}
            initialStudentId={collectStudentId}
            canCancel={canCancelPayment}
            onStudentChange={setCollectStudentId}
            onOpenFullLedger={(sid) => setLedgerStudentId(sid)}
            onCancelPayment={(p) => setCancelTarget(p)}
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
  academicYearName,
  initialStudentId,
  canCancel,
  onStudentChange,
  onOpenFullLedger,
  onCancelPayment,
  onPaymentComplete,
  onViewHistory
}: {
  academicYearId: string;
  academicYearName: string;
  initialStudentId: string;
  canCancel: boolean;
  onStudentChange: (id: string) => void;
  onOpenFullLedger: (id: string) => void;
  onCancelPayment: (payment: Payment) => void;
  onPaymentComplete: () => void;
  onViewHistory: () => void;
}) {
  const toast = usePopup();
  const { sectionsFor } = useClassSections();
  const [selectedStudent, setSelectedStudent] = useState<StudentPickerOption | null>(null);
  const [studentId, setStudentId] = useState(initialStudentId);
  const [ledger, setLedger] = useState<LedgerSummaryState | null>(null);
  const [studentPayments, setStudentPayments] = useState<StudentHistoryPayment[]>([]);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  // Student directory browser state (shown cleanly when no student is picked yet)
  const [dirClass, setDirClass] = useState("");
  const [dirSection, setDirSection] = useState("");
  const [dirQuery, setDirQuery] = useState("");
  const [dirDuesOnly, setDirDuesOnly] = useState(true);
  const [dirView, setDirView] = useState<"grid" | "list">("grid");
  const [dirRows, setDirRows] = useState<StudentDirectoryRow[]>([]);
  const [dirLoading, setDirLoading] = useState(false);
  const [dirPage, setDirPage] = useState(0);
  const [dirCursors, setDirCursors] = useState<(string | null)[]>([null]);
  const [dirNextCursor, setDirNextCursor] = useState<string | null>(null);
  const [dirHasMore, setDirHasMore] = useState(false);

  // Per-fee-head row selection & editable pay amounts
  const [selectedRows, setSelectedRows] = useState<Record<string, boolean>>({});
  const [rowAmounts, setRowAmounts] = useState<Record<string, string>>({});

  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<PaymentSuccessReceipt | null>(null);
  const [upi, setUpi] = useState<{ upiId: string; payeeName: string }>({
    upiId: DEFAULT_UPI_ID,
    payeeName: DEFAULT_UPI_PAYEE_NAME
  });

  const [bankAccounts, setBankAccounts] = useState<Array<{ id: string; name?: string; accountName?: string; bankName?: string; currentBalance?: number }>>([]);
  const [bankAccountId, setBankAccountId] = useState("");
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

  const dirSectionOptions = dirClass ? sectionsFor(dirClass) : [];
  useEffect(() => {
    if (!dirClass) setDirSection("");
    else if (dirSection && !dirSectionOptions.includes(dirSection)) setDirSection("");
  }, [dirClass, dirSection, dirSectionOptions]);

  const loadDirectory = useCallback(
    async (options: { page?: number; cursor?: string | null } = {}) => {
      if (!academicYearId) {
        setDirRows([]);
        return;
      }
      const targetPage = options.page ?? 0;
      const targetCursor = options.cursor !== undefined ? options.cursor : dirCursors[targetPage] ?? null;
      setDirLoading(true);
      try {
        if (dirDuesOnly) {
          const params = new URLSearchParams({ academicYearId, pageSize: "24" });
          if (dirClass) params.set("class", dirClass);
          if (dirSection) params.set("section", dirSection);
          if (dirQuery.trim()) params.set("q", dirQuery.trim());
          if (targetCursor) params.set("cursor", targetCursor);
          const res = await adminApiRequest<{
            ok?: boolean;
            data?: Array<{
              id: string;
              studentName: string;
              className: string;
              section?: string;
              admissionNumber: string;
              totalFee?: number;
              totalPaid?: number;
              totalDue: number;
            }>;
            nextCursor?: string | null;
            hasMore?: boolean;
          }>(`/api/admin/finance/defaulters?${params.toString()}`);

          const rows: StudentDirectoryRow[] = (res.data ?? []).map((item) => ({
            id: item.id,
            studentName: item.studentName || "Student",
            admissionNumber: item.admissionNumber || "",
            className: item.className || "",
            section: item.section || "",
            totalFee: Number(item.totalFee ?? item.totalDue),
            totalPaid: Number(item.totalPaid ?? 0),
            totalDue: Number(item.totalDue ?? 0),
            feeStatus: Number(item.totalPaid ?? 0) > 0 ? "partial" : "pending"
          }));
          setDirRows(rows);
          setDirNextCursor(res.nextCursor ?? null);
          setDirHasMore(Boolean(res.hasMore));
          setDirPage(targetPage);
          setDirCursors((prev) => {
            const next = targetPage === 0 ? [null] : prev.slice(0, targetPage + 1);
            if (res.nextCursor) next[targetPage + 1] = res.nextCursor;
            return next;
          });
        } else {
          const params = new URLSearchParams({ academicYearId, pageSize: "24" });
          if (dirClass) params.set("class", dirClass);
          if (dirSection) params.set("section", dirSection);
          if (dirQuery.trim()) params.set("q", dirQuery.trim());
          if (targetCursor) params.set("cursor", targetCursor);
          const res = await adminApiRequest<{
            data?: Array<Record<string, unknown>>;
            nextCursor?: string | null;
            hasMore?: boolean;
          }>(`/api/admin/students?${params.toString()}`);

          const rows: StudentDirectoryRow[] = (res.data ?? []).map((s) => ({
            id: String(s.id ?? ""),
            studentName: String(s.studentName ?? "Student"),
            admissionNumber: String(s.admissionNumber ?? ""),
            className: String(s.class ?? s.className ?? ""),
            section: String(s.section ?? ""),
            fatherName: String(s.fatherName ?? ""),
            totalFee: Number(s.totalFeeAmount ?? 0),
            totalPaid: Number(s.totalFeesPaid ?? 0),
            totalDue: Math.max(0, Number(s.totalFeesDue ?? 0)),
            feeStatus: String(s.feeStatus ?? "pending")
          }));
          setDirRows(rows);
          setDirNextCursor(res.nextCursor ?? null);
          setDirHasMore(Boolean(res.hasMore));
          setDirPage(targetPage);
          setDirCursors((prev) => {
            const next = targetPage === 0 ? [null] : prev.slice(0, targetPage + 1);
            if (res.nextCursor) next[targetPage + 1] = res.nextCursor;
            return next;
          });
        }
      } catch {
        setDirRows([]);
        setDirNextCursor(null);
        setDirHasMore(false);
      } finally {
        setDirLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [academicYearId, dirDuesOnly, dirClass, dirSection, dirQuery]
  );

  useEffect(() => {
    if (studentId || !academicYearId) return;
    const t = window.setTimeout(() => {
      void loadDirectory({ page: 0, cursor: null });
    }, dirQuery ? 250 : 0);
    return () => window.clearTimeout(t);
  }, [studentId, academicYearId, dirDuesOnly, dirClass, dirSection, dirQuery, loadDirectory]);

  useEffect(() => {
    adminApiRequest<{ accounts?: Array<{ id: string; name?: string; accountName?: string; bankName?: string; currentBalance?: number }> }>(
      "/api/admin/finance/bank-accounts"
    )
      .then((res) => {
        const list = res.accounts ?? [];
        setBankAccounts(list);
        if (list.length > 0 && !bankAccountId) {
          setBankAccountId(list[0]!.id);
        }
      })
      .catch(() => setBankAccounts([]));
  }, [bankAccountId]);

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
      setStudentPayments([]);
      setSelectedRows({});
      setRowAmounts({});
      return;
    }
    let active = true;
    setLedgerLoading(true);
    const qs = academicYearId ? `?academicYearId=${encodeURIComponent(academicYearId)}` : "";
    adminApiRequest<{
      ok?: boolean;
      student?: Record<string, unknown>;
      payments?: StudentHistoryPayment[];
      summary?: {
        studentName?: string;
        admissionNumber?: string;
        className?: string;
        section?: string;
        totalFeeAmount?: number;
        committedPayableFee?: number;
        totalConcessionAmount?: number;
        totalFeesPaid?: number;
        totalFeesDue?: number;
        feeStatus?: string;
        concessionAmount?: number;
        concessionsTotal?: number;
        feeHeads?: FeeHeadOption[];
      };
    }>(`/api/admin/finance/student-ledger/${encodeURIComponent(studentId)}${qs}`, undefined, { fresh: true })
      .then((res) => {
        if (!active) return;
        const s = res.summary;
        const stu = res.student;
        const hist = Array.isArray(res.payments) ? res.payments : [];
        setStudentPayments(hist);

        if (s || stu) {
          setSelectedStudent((prev) => ({
            id: studentId,
            studentName: String(stu?.studentName ?? s?.studentName ?? prev?.studentName ?? "Student"),
            admissionNumber: String(stu?.admissionNumber ?? s?.admissionNumber ?? prev?.admissionNumber ?? ""),
            class: String(stu?.class ?? s?.className ?? prev?.class ?? ""),
            section: String(stu?.section ?? s?.section ?? prev?.section ?? ""),
            fatherName: String(stu?.fatherName ?? prev?.fatherName ?? ""),
            fatherPhone: String(stu?.fatherPhone ?? stu?.phone ?? prev?.fatherPhone ?? ""),
            phone: String(stu?.phone ?? prev?.phone ?? ""),
            totalFeeAmount: Number(s?.totalFeeAmount ?? stu?.totalFeeAmount ?? 0),
            totalFeesPaid: Number(s?.totalFeesPaid ?? stu?.totalFeesPaid ?? 0),
            totalFeesDue: Math.max(0, Number(s?.totalFeesDue ?? stu?.totalFeesDue ?? 0)),
            feeStatus: String(s?.feeStatus ?? stu?.feeStatus ?? "pending")
          }));
        }

        if (s) {
          const heads = Array.isArray(s.feeHeads) ? s.feeHeads : [];
          const concAmt = Math.max(0, Number(s.totalConcessionAmount ?? s.concessionsTotal ?? s.concessionAmount ?? 0));
          const summaryState: LedgerSummaryState = {
            totalFeeAmount: Number(s.totalFeeAmount ?? 0),
            totalFeesPaid: Number(s.totalFeesPaid ?? 0),
            totalFeesDue: Math.max(0, Number(s.totalFeesDue ?? 0)),
            feeStatus: String(s.feeStatus || "pending"),
            concessionAmount: concAmt,
            feeHeads: heads
          };
          setLedger(summaryState);

          // Initialize checklist with all unpaid/partial fee heads pre-selected cleanly
          const computedRows = buildCollectFeeRows({
            feeHeads: heads,
            totalFeeAmount: summaryState.totalFeeAmount,
            totalFeesPaid: summaryState.totalFeesPaid,
            totalFeesDue: summaryState.totalFeesDue,
            concessionAmount: concAmt,
            payments: hist as Array<Record<string, unknown>>
          });
          const nextSelected: Record<string, boolean> = {};
          const nextAmounts: Record<string, string> = {};
          for (const row of computedRows) {
            if (row.balance > 0) {
              nextSelected[row.key] = true;
              nextAmounts[row.key] = String(Math.round(row.balance));
            } else {
              nextSelected[row.key] = false;
              nextAmounts[row.key] = "";
            }
          }
          setSelectedRows(nextSelected);
          setRowAmounts(nextAmounts);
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
  const concessionAmount = ledger ? Math.max(0, Number(ledger.concessionAmount ?? 0)) : 0;
  const isPaidInFull =
    Boolean(studentId) &&
    !ledgerLoading &&
    (ledger?.feeStatus === "paid" || (dueAmount <= 0 && totalPaid > 0));

  const feeRows = useMemo(
    () =>
      buildCollectFeeRows({
        feeHeads: ledger?.feeHeads ?? [],
        totalFeeAmount: totalFee,
        totalFeesPaid: totalPaid,
        totalFeesDue: dueAmount,
        concessionAmount,
        payments: studentPayments as Array<Record<string, unknown>>
      }),
    [ledger?.feeHeads, totalFee, totalPaid, dueAmount, concessionAmount, studentPayments]
  );

  const unpaidRows = useMemo(() => feeRows.filter((r) => r.balance > 0), [feeRows]);

  const selectedLineItems = useMemo(
    () =>
      unpaidRows
        .filter((r) => selectedRows[r.key] && Number(rowAmounts[r.key] || 0) > 0)
        .map((r) => ({
          ...r,
          payAmount: Math.min(r.balance, Math.max(0, Number(rowAmounts[r.key] || 0)))
        })),
    [unpaidRows, selectedRows, rowAmounts]
  );

  const totalPaying = useMemo(
    () => selectedLineItems.reduce((sum, item) => sum + item.payAmount, 0),
    [selectedLineItems]
  );

  const toggleRow = (rowKey: string, balance: number) => {
    setSelectedRows((prev) => {
      const nextChecked = !prev[rowKey];
      setRowAmounts((amtPrev) => ({
        ...amtPrev,
        [rowKey]: nextChecked ? (amtPrev[rowKey] && Number(amtPrev[rowKey]) > 0 ? amtPrev[rowKey] : String(Math.round(balance))) : ""
      }));
      return { ...prev, [rowKey]: nextChecked };
    });
  };

  const selectAllDue = () => {
    const nextSel: Record<string, boolean> = {};
    const nextAmt: Record<string, string> = {};
    for (const r of unpaidRows) {
      nextSel[r.key] = true;
      nextAmt[r.key] = String(Math.round(r.balance));
    }
    setSelectedRows(nextSel);
    setRowAmounts(nextAmt);
  };

  const clearSelection = () => {
    setSelectedRows({});
    setRowAmounts({});
  };

  const allUnpaidSelected = unpaidRows.length > 0 && unpaidRows.every((r) => selectedRows[r.key]);

  const buildMethodNote = () => {
    const parts: string[] = [];
    if (selectedLineItems.length > 1) {
      parts.push(`Heads: ${selectedLineItems.map((i) => `${i.name} ${inr(i.payAmount)}`).join(", ")}`);
    }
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
    if (!studentId) {
      toast.error("Select a student first.");
      return;
    }
    if (!Number.isFinite(totalPaying) || totalPaying <= 0) {
      toast.error("Select at least one fee head or enter an amount greater than 0.");
      return;
    }
    if (totalPaying > dueAmount && dueAmount > 0) {
      toast.error("Amount exceeds pending due.", `Maximum collectable balance is ${inr(dueAmount)}.`);
      return;
    }
    if (isPaidInFull) {
      toast.error("Fee already settled.", "This student has no pending balance.");
      return;
    }

    const primaryType =
      selectedLineItems.length === 1
        ? selectedLineItems[0]!.paymentType
        : selectedLineItems.length > 1
          ? "consolidated_fee"
          : feeRows[0]?.paymentType || "tuition_fee";

    setSubmitting(true);
    setReceipt(null);
    try {
      const order = await adminApiRequest<{ ok: true; orderId: string; providerOrderId: string; amount: number }>(
        "/api/fees/order",
        {
          method: "POST",
          body: JSON.stringify({
            studentId,
            amount: totalPaying,
            paymentType: primaryType,
            feeType: primaryType,
            note: buildMethodNote(),
            bankAccountId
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
          method,
          bankAccountId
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

  const pickStudentFromList = (row: StudentDirectoryRow) => {
    setReceipt(null);
    setSelectedStudent({
      id: row.id,
      studentName: row.studentName,
      admissionNumber: row.admissionNumber,
      class: row.className,
      section: row.section,
      fatherName: row.fatherName,
      totalFeeAmount: row.totalFee,
      totalFeesPaid: row.totalPaid,
      totalFeesDue: row.totalDue,
      feeStatus: row.feeStatus
    });
    setStudentId(row.id);
    onStudentChange(row.id);
  };

  const resetToDirectory = () => {
    setReceipt(null);
    setSelectedStudent(null);
    setStudentId("");
    onStudentChange("");
  };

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

  // Screen A: Clean Multi-School-ERP-style Student Fee Directory (when no student selected yet)
  if (!studentId) {
    return (
      <div className="space-y-4">
        <div className="card space-y-4 p-4 md:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-foreground">Select Student to Collect Fees</h2>
              <p className="text-xs font-medium text-muted-foreground">
                Pick any student below or filter by class, section, or admission number.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl border border-border bg-muted/40 p-1">
                <button
                  type="button"
                  onClick={() => setDirDuesOnly(true)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    dirDuesOnly ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Due Fees Only
                </button>
                <button
                  type="button"
                  onClick={() => setDirDuesOnly(false)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    !dirDuesOnly ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  All Students
                </button>
              </div>
              <div className="inline-flex rounded-xl border border-border bg-card p-1">
                <button
                  type="button"
                  onClick={() => setDirView("grid")}
                  title="Card Grid"
                  className={`rounded-lg p-1.5 ${dirView === "grid" ? "bg-muted text-primary" : "text-muted-foreground"}`}
                >
                  <LayoutGrid size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => setDirView("list")}
                  title="Table View"
                  className={`rounded-lg p-1.5 ${dirView === "list" ? "bg-muted text-primary" : "text-muted-foreground"}`}
                >
                  <List size={15} />
                </button>
              </div>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-4">
            <label className="block text-xs font-semibold text-muted-foreground">
              Class
              <select
                className="field mt-1"
                value={dirClass}
                onChange={(e) => setDirClass(e.target.value)}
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
                value={dirSection}
                onChange={(e) => setDirSection(e.target.value)}
                disabled={!dirClass}
              >
                <option value="">{dirClass ? "All Sections" : "Select Class First"}</option>
                {dirSectionOptions.map((sec) => (
                  <option key={sec} value={sec}>
                    Section {sec}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-semibold text-muted-foreground md:col-span-2">
              Search by Admission No. or Student Name
              <div className="relative mt-1 flex gap-2">
                <div className="relative flex-1">
                  <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input
                    className="field pl-10"
                    value={dirQuery}
                    onChange={(e) => setDirQuery(e.target.value)}
                    placeholder="Type student name or admission no..."
                  />
                </div>
                {(dirClass || dirSection || dirQuery) && (
                  <button
                    type="button"
                    onClick={() => {
                      setDirClass("");
                      setDirSection("");
                      setDirQuery("");
                    }}
                    className="btn-secondary shrink-0"
                  >
                    Clear
                  </button>
                )}
              </div>
            </label>
          </div>
        </div>

        {dirLoading ? (
          <div className="card p-10 text-center text-sm font-semibold text-muted-foreground">
            Loading students…
          </div>
        ) : dirRows.length === 0 ? (
          <div className="card p-10 text-center">
            <p className="text-sm font-bold text-foreground">
              {dirDuesOnly ? "No students with pending dues match your filter." : "No students match your filter."}
            </p>
            {dirDuesOnly && (
              <button
                type="button"
                onClick={() => setDirDuesOnly(false)}
                className="btn-secondary mt-3 text-xs"
              >
                Show All Students Instead
              </button>
            )}
          </div>
        ) : dirView === "grid" ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {dirRows.map((row) => (
              <article
                key={row.id}
                className="card flex flex-col justify-between gap-3 p-4 transition hover:border-primary/40 hover:shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-base font-extrabold text-foreground">{row.studentName}</h3>
                    <p className="mt-0.5 font-mono text-xs font-semibold text-muted-foreground">
                      {row.admissionNumber || "No Adm #"}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-extrabold text-primary">
                    {CLASS_LABELS[row.className] ?? row.className}
                    {row.section ? ` (${row.section})` : ""}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-xl bg-muted/40 p-2.5 text-center">
                  <div>
                    <p className="text-[10px] font-bold uppercase text-muted-foreground">Assigned</p>
                    <p className="mt-0.5 text-xs font-bold text-foreground">{inr(row.totalFee)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase text-muted-foreground">Paid</p>
                    <p className="mt-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">{inr(row.totalPaid)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase text-muted-foreground">Due</p>
                    <p className={`mt-0.5 text-xs font-extrabold ${row.totalDue > 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600"}`}>
                      {inr(row.totalDue)}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => pickStudentFromList(row)}
                  className="btn-primary w-full justify-center text-xs"
                >
                  <IndianRupee size={14} /> View &amp; Collect Fee
                </button>
              </article>
            ))}
          </div>
        ) : (
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs font-bold uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Admission No</th>
                  <th className="px-4 py-3">Student Name</th>
                  <th className="px-4 py-3">Class (Section)</th>
                  <th className="px-4 py-3 text-right">Assigned</th>
                  <th className="px-4 py-3 text-right">Paid</th>
                  <th className="px-4 py-3 text-right">Total Due</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {dirRows.map((row) => (
                  <tr key={row.id} className="border-t border-border hover:bg-muted/30">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-muted-foreground">
                      {row.admissionNumber || "—"}
                    </td>
                    <td className="px-4 py-3 font-bold text-foreground">{row.studentName}</td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {CLASS_LABELS[row.className] ?? row.className}
                      {row.section ? ` (${row.section})` : ""}
                    </td>
                    <td className="px-4 py-3 text-right text-muted-foreground">{inr(row.totalFee)}</td>
                    <td className="px-4 py-3 text-right font-semibold text-emerald-700 dark:text-emerald-300">
                      {inr(row.totalPaid)}
                    </td>
                    <td className={`px-4 py-3 text-right font-extrabold ${row.totalDue > 0 ? "text-rose-600" : "text-emerald-600"}`}>
                      {inr(row.totalDue)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => pickStudentFromList(row)}
                        className="btn-primary !py-1.5 text-xs"
                      >
                        View &amp; Collect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {(dirRows.length > 0 || dirPage > 0) && (
          <PaginationControls
            page={dirPage}
            pageSize={24}
            itemCount={dirRows.length}
            itemLabel="students"
            hasPrevious={dirPage > 0}
            hasNext={dirHasMore && Boolean(dirNextCursor)}
            loading={dirLoading}
            onPrevious={() => {
              if (dirPage === 0) return;
              const prev = dirPage - 1;
              void loadDirectory({ page: prev, cursor: dirCursors[prev] ?? null });
            }}
            onNext={() => {
              if (!dirNextCursor) return;
              void loadDirectory({ page: dirPage + 1, cursor: dirNextCursor });
            }}
          />
        )}
      </div>
    );
  }

  const initials = (selectedStudent?.studentName || "S")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

  // Screen B: Multi-School-ERP-style Student Fee Header + Interactive Fee Head Checklist + Student History
  return (
    <div className="space-y-5">
      {/* Top Action Strip: Back to Students + Quick Switch Student */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={resetToDirectory} className="btn-secondary">
          <ArrowLeft size={15} /> Back to Students
        </button>

        <div className="flex min-w-[260px] flex-1 max-w-md items-center gap-2">
          <div className="flex-1">
            <StudentSearchPicker
              academicYearId={academicYearId}
              value={studentId}
              selectedStudent={selectedStudent}
              placeholder="Switch to another student…"
              onSelect={(stu) => {
                setSelectedStudent(stu);
                setReceipt(null);
                const nextId = stu?.id ?? "";
                setStudentId(nextId);
                onStudentChange(nextId);
              }}
            />
          </div>
          <button
            type="button"
            onClick={() => onOpenFullLedger(studentId)}
            className="btn-secondary shrink-0 text-xs"
            title="Open detailed ledger drawer"
          >
            <Wallet size={14} /> Full Ledger
          </button>
        </div>
      </div>

      {/* Multi-School-ERP Student Header Banner + 4 Pastel KPI Tiles */}
      <div className="card p-5">
        <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex items-start gap-4">
            <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-primary/10 text-lg font-black text-primary">
              {initials || "ST"}
            </div>
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-extrabold text-foreground">
                  {selectedStudent?.studentName || "Student"}
                </h2>
                {selectedStudent?.class && (
                  <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-extrabold text-primary">
                    Class {CLASS_LABELS[selectedStudent.class] ?? selectedStudent.class}
                    {selectedStudent.section ? ` (${selectedStudent.section})` : ""}
                  </span>
                )}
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
              </div>

              <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs">
                <span>
                  <b className="uppercase tracking-wide text-muted-foreground">Admission No:</b>{" "}
                  <span className="font-mono font-bold text-foreground">{selectedStudent?.admissionNumber || "—"}</span>
                </span>
                {academicYearName && (
                  <span>
                    <b className="uppercase tracking-wide text-muted-foreground">Session:</b>{" "}
                    <span className="font-bold text-primary">{academicYearName}</span>
                  </span>
                )}
                {selectedStudent?.fatherName && (
                  <span>
                    <b className="uppercase tracking-wide text-muted-foreground">Father:</b>{" "}
                    <span className="font-semibold text-foreground">{selectedStudent.fatherName}</span>
                  </span>
                )}
                {(selectedStudent?.fatherPhone || selectedStudent?.phone) && (
                  <span>
                    <b className="uppercase tracking-wide text-muted-foreground">Mobile:</b>{" "}
                    <span className="font-semibold text-foreground">{selectedStudent.fatherPhone || selectedStudent.phone}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:min-w-[440px]">
            <div className="rounded-xl border border-border bg-muted/40 p-3">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">Total Assigned</p>
              <p className="mt-1 text-base font-extrabold text-foreground">{inr(totalFee)}</p>
            </div>
            <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-3 dark:border-emerald-900/50 dark:bg-emerald-950/30">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">Total Paid</p>
              <p className="mt-1 text-base font-extrabold text-emerald-700 dark:text-emerald-300">{inr(totalPaid)}</p>
            </div>
            <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 p-3 dark:border-amber-900/50 dark:bg-amber-950/30">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300">Concession</p>
              <p className="mt-1 text-base font-extrabold text-amber-800 dark:text-amber-300">{inr(concessionAmount)}</p>
            </div>
            <div className="rounded-xl border border-rose-200/80 bg-rose-50/80 p-3 dark:border-rose-900/50 dark:bg-rose-950/30">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-rose-700 dark:text-rose-300">Balance Due</p>
              <p className="mt-1 text-base font-extrabold text-rose-700 dark:text-rose-300">{inr(dueAmount)}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Receipt Issued Banner */}
      {receipt && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/90 p-4 text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 size={20} className="shrink-0 text-emerald-700 dark:text-emerald-400" />
              <div>
                <p className="text-sm font-extrabold">
                  Receipt #{receipt.receiptNumber} Issued · {inr(receipt.amount)} Paid
                </p>
                <p className="text-xs font-medium opacity-85">
                  {receipt.studentName} · Remaining Balance: {inr(receipt.balanceDue)}
                </p>
              </div>
            </div>
            <Receipt size={18} className="text-emerald-700 dark:text-emerald-400" />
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
            <button type="button" className="btn-secondary text-xs" onClick={resetToDirectory}>
              Collect Another Student
            </button>
          </div>
        </div>
      )}

      {/* Fee Breakdown Checklist Table & Inline Amount Entry */}
      <form onSubmit={handleCollect} className="space-y-4">
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/30 px-4 py-3">
            <div>
              <h3 className="text-sm font-extrabold text-foreground">Fee Breakdown &amp; Entry</h3>
              <p className="text-xs text-muted-foreground">
                Check the fee heads to pay and adjust amounts inline if collecting a partial payment.
              </p>
            </div>
            {!isPaidInFull && unpaidRows.length > 0 && (
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={selectAllDue} className="btn-secondary !py-1.5 text-xs">
                  <Sparkles size={13} /> Full Balance ({inr(dueAmount)})
                </button>
                <button type="button" onClick={clearSelection} className="btn-secondary !py-1.5 text-xs">
                  Clear
                </button>
              </div>
            )}
          </div>

          {ledgerLoading ? (
            <div className="p-8 text-center text-sm font-semibold text-muted-foreground">
              Loading fee ledger…
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[740px] text-left text-sm">
                <thead className="border-b border-border bg-muted/40 text-xs font-bold uppercase text-muted-foreground">
                  <tr>
                    <th className="w-10 px-4 py-3">
                      <input
                        type="checkbox"
                        checked={allUnpaidSelected}
                        disabled={unpaidRows.length === 0}
                        onChange={() => (allUnpaidSelected ? clearSelection() : selectAllDue())}
                        className="h-4 w-4 rounded accent-primary"
                        aria-label="Select all unpaid fee heads"
                      />
                    </th>
                    <th className="px-4 py-3">Fee Head</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Assigned</th>
                    <th className="px-4 py-3 text-right">Concession</th>
                    <th className="px-4 py-3 text-right">Paid</th>
                    <th className="px-4 py-3 text-right">Balance Due</th>
                    <th className="w-40 px-4 py-3 text-right">Pay Now (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {feeRows.map((row) => {
                    const isUnpaid = row.balance > 0;
                    const checked = Boolean(selectedRows[row.key]);
                    return (
                      <tr
                        key={row.key}
                        className={`border-t border-border transition ${
                          !isUnpaid
                            ? "bg-emerald-50/35 dark:bg-emerald-950/15"
                            : checked
                              ? "bg-primary/5"
                              : "bg-rose-50/35 dark:bg-rose-950/15"
                        }`}
                      >
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            disabled={!isUnpaid}
                            checked={isUnpaid ? checked : false}
                            onChange={() => toggleRow(row.key, row.balance)}
                            className="h-4 w-4 rounded accent-primary"
                            aria-label={`Select ${row.name}`}
                          />
                        </td>
                        <td className="px-4 py-3 font-bold text-foreground">{row.name}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-extrabold capitalize ${
                              row.status === "paid"
                                ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"
                                : row.status === "partial"
                                  ? "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"
                                  : "bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300"
                            }`}
                          >
                            {row.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">{inr(row.assigned)}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-amber-700 dark:text-amber-300">
                          {row.concession > 0 ? inr(row.concession) : "—"}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums font-semibold text-emerald-700 dark:text-emerald-300">
                          {inr(row.paid)}
                        </td>
                        <td className={`px-4 py-3 text-right tabular-nums font-extrabold ${isUnpaid ? "text-rose-600 dark:text-rose-400" : "text-emerald-600"}`}>
                          {inr(row.balance)}
                        </td>
                        <td className="px-4 py-2 text-right">
                          {isUnpaid ? (
                            <input
                              type="number"
                              min="0"
                              max={Math.ceil(row.balance)}
                              step="1"
                              value={rowAmounts[row.key] ?? ""}
                              onChange={(e) => {
                                const val = e.target.value;
                                setRowAmounts((prev) => ({ ...prev, [row.key]: val }));
                                setSelectedRows((prev) => ({ ...prev, [row.key]: Number(val) > 0 }));
                              }}
                              placeholder="0"
                              className="field !py-1.5 text-right font-extrabold tabular-nums"
                            />
                          ) : (
                            <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">Settled</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-border bg-amber-50/60 font-extrabold text-foreground dark:bg-amber-950/20">
                    <td className="px-4 py-3" />
                    <td className="px-4 py-3">Sub-Total ({feeRows.length})</td>
                    <td className="px-4 py-3" />
                    <td className="px-4 py-3 text-right tabular-nums">{inr(totalFee)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{concessionAmount > 0 ? inr(concessionAmount) : "—"}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-emerald-700 dark:text-emerald-300">{inr(totalPaid)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-rose-600 dark:text-rose-400">{inr(dueAmount)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-primary text-base">{inr(totalPaying)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>

        {/* Clean Payment Method & Confirmation Strip */}
        {!isPaidInFull ? (
          <div className="card space-y-4 p-5">
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <div className="space-y-3">
                <p className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                  Payment Mode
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
                <label className="block text-xs font-semibold text-muted-foreground">
                  Deposit Into Bank / Cash Account
                  <select
                    className="field mt-1"
                    value={bankAccountId}
                    onChange={(e) => setBankAccountId(e.target.value)}
                  >
                    <option value="">Counter Only (Do not credit bank account)</option>
                    {bankAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name || acc.accountName || acc.bankName || acc.id} (₹{Math.round(Number(acc.currentBalance ?? 0)).toLocaleString("en-IN")})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs font-semibold text-muted-foreground">
                  Receipt Note (Optional)
                  <input
                    className="field mt-1"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="e.g., Term 2 paid by parent"
                  />
                </label>
              </div>

              <div className="rounded-2xl border border-border bg-muted/30 p-4">
                {method === "cash" && (
                  <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                    Cash payment selected — verify cash received ({inr(totalPaying)}) and issue numbered receipt.
                  </p>
                )}

                {method === "upi" && (
                  <UpiQr
                    upiId={upi.upiId}
                    payeeName={upi.payeeName}
                    amount={totalPaying > 0 ? totalPaying : undefined}
                    note={selectedStudent ? `Fee - ${selectedStudent.studentName}` : "Fee payment"}
                    size={165}
                  />
                )}

                {method === "bank_transfer" && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-xs font-semibold text-foreground">
                      Bank Name
                      <input className="field mt-1" value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="e.g., HDFC Bank" />
                    </label>
                    <label className="text-xs font-semibold text-foreground">
                      UTR / Reference #
                      <input className="field mt-1" value={bankRef} onChange={(e) => setBankRef(e.target.value)} placeholder="NEFT / IMPS Ref" />
                    </label>
                  </div>
                )}

                {method === "cheque" && (
                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="text-xs font-semibold text-foreground">
                      Cheque #
                      <input className="field mt-1" value={chequeNumber} onChange={(e) => setChequeNumber(e.target.value)} placeholder="123456" />
                    </label>
                    <label className="text-xs font-semibold text-foreground">
                      Bank
                      <input className="field mt-1" value={chequeBank} onChange={(e) => setChequeBank(e.target.value)} placeholder="SBI" />
                    </label>
                    <label className="text-xs font-semibold text-foreground">
                      Date
                      <div className="mt-1">
                        <DatePicker value={chequeDate} onChange={(e) => setChequeDate(e.target.value)} />
                      </div>
                    </label>
                  </div>
                )}

                {method === "card" && (
                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="text-xs font-semibold text-foreground">
                      Network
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
                      <input className="field mt-1" maxLength={4} value={cardLast4} onChange={(e) => setCardLast4(e.target.value)} placeholder="1234" />
                    </label>
                    <label className="text-xs font-semibold text-foreground">
                      POS Auth Code
                      <input className="field mt-1" value={cardTxnId} onChange={(e) => setCardTxnId(e.target.value)} placeholder="Auth Code" />
                    </label>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <div className="text-sm font-bold text-foreground">
                Selected Total: <span className="text-lg font-black text-primary">{inr(totalPaying)}</span>
                {dueAmount > 0 && totalPaying > 0 && (
                  <span className="ml-2 text-xs font-semibold text-muted-foreground">
                    (Remaining after pay: {inr(Math.max(0, dueAmount - totalPaying))})
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={onViewHistory} className="btn-secondary">
                  All Receipts
                </button>
                <button
                  type="submit"
                  disabled={submitting || ledgerLoading || totalPaying <= 0}
                  className="btn-primary px-6"
                >
                  {submitting ? "Processing Payment…" : `Collect ${inr(totalPaying)} & Issue Receipt`}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="card flex items-center justify-between gap-3 border-emerald-200 bg-emerald-50/70 p-4 text-sm font-semibold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
            <span className="flex items-center gap-2">
              <CheckCircle2 size={18} />
              All fee heads for {selectedStudent?.studentName || "this student"} are settled 100%.
            </span>
            <button type="button" onClick={resetToDirectory} className="btn-secondary text-xs">
              Select Another Student
            </button>
          </div>
        )}
      </form>

      {/* Overall Payment History for this Student (Multi School ERP bottom table) */}
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-border bg-muted/30 px-4 py-3">
          <h3 className="text-sm font-extrabold text-foreground">
            Payment History — {selectedStudent?.studentName || "Student"}
          </h3>
          <span className="text-xs font-bold text-muted-foreground">{studentPayments.length} receipt{studentPayments.length === 1 ? "" : "s"}</span>
        </div>

        {studentPayments.length === 0 ? (
          <div className="p-6 text-center text-sm text-muted-foreground">
            No payments have been recorded for this student yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[660px] text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs font-bold uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5">Receipt No</th>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Fee Head</th>
                  <th className="px-4 py-2.5">Mode</th>
                  <th className="px-4 py-2.5 text-right">Amount Paid</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {studentPayments.map((p) => {
                  const status = String(p.status || "completed");
                  const canPrintRow = status === "completed";
                  return (
                    <tr key={p.id} className="border-t border-border">
                      <td className="px-4 py-2.5 font-mono text-xs font-bold text-foreground">
                        {p.receiptNumber || p.id.slice(0, 8)}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground">
                        {formatPaymentDate(p.paymentDate ?? p.createdAt)}
                      </td>
                      <td className="px-4 py-2.5 text-xs font-semibold capitalize text-foreground">
                        {String(p.feeType || p.paymentType || "Tuition").replaceAll("_", " ")}
                      </td>
                      <td className="px-4 py-2.5">
                        <PaymentMethodBadge
                          method={
                            (String(p.paymentMethod || "cash") as
                              | "cash"
                              | "bank_transfer"
                              | "upi"
                              | "cheque"
                              | "card"
                              | "online"
                              | "transfer")
                          }
                        />
                      </td>
                      <td className="px-4 py-2.5 text-right font-extrabold text-foreground">
                        {inr(Number(p.amountPaid ?? 0))}
                      </td>
                      <td className="px-4 py-2.5">
                        <FeeStatusBadge
                          status={
                            (status === "paid" ? "completed" : status) as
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
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {canPrintRow && (
                            <button
                              type="button"
                              onClick={() => openInternalRoute(`/receipts/print/${p.id}`)}
                              className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs font-bold text-foreground hover:bg-muted"
                            >
                              <Printer size={12} /> Print
                            </button>
                          )}
                          {canCancel && status === "completed" && (
                            <button
                              type="button"
                              onClick={() =>
                                onCancelPayment({
                                  ...(p as Payment),
                                  studentId: String(p.studentId || studentId),
                                  studentName: String(p.studentName || selectedStudent?.studentName || "Student")
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-300"
                            >
                              <Ban size={12} /> Cancel
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
