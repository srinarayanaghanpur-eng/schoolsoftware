"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatLabel } from "@sri-narayana/shared";
import { auth } from "@sri-narayana/shared/firebase/client";
import {
  AlertCircle,
  ArrowUpRight,
  BookOpen,
  Download,
  ExternalLink,
  HandCoins,
  IndianRupee,
  Landmark,
  Layers,
  Loader2,
  Printer,
  ReceiptIndianRupee,
  RefreshCw,
  Search,
  Send,
  TrendingDown,
  TrendingUp,
  Wallet,
  X
} from "lucide-react";
import { useAdminSession } from "@/components/AdminSessionContext";
import { useOptionalActiveSchool } from "@/components/ActiveSchoolContext";
import OverlayPortal from "@/components/OverlayPortal";
import { adminApiRequest } from "@/lib/adminApiClient";
import { FINANCE_MODULE_DIRECTORY, FINANCE_SUITE_GROUPS } from "@/lib/financeModules";
import { isAdminHrefEnabled } from "@/lib/portalConfig";
import { isRoleAllowedForPath } from "@/lib/routeAccess";
import { usePortalConfig } from "@/lib/usePortalConfig";
import { formatINR, formatPersonName, formatSafeDate, MethodBadge, StatusBadge, TypeBadge } from "@/components/finance";
import { FinanceActionBar } from "@/components/finance/FinanceActionBar";
import { FinanceEmptyState } from "@/components/finance/FinanceEmptyState";
import { FinanceShell } from "@/components/finance/FinanceShell";
import { FinanceStatCard } from "@/components/finance/FinanceStatCard";
import { FINANCE_TABS, FinanceTabs } from "@/components/finance/FinanceTabs";
import { ResponsiveFinanceTable } from "@/components/finance/ResponsiveFinanceTable";

type RangeMode = "month" | "quarter" | "year";

type TxEntry = {
  date: string;
  type: string;
  description: string;
  category: string;
  amount: number;
  status: string;
  studentName?: string;
  method?: string;
};

type FinanceDashboardPayload = {
  ok: true;
  range: { from: string; to: string };
  kpis: {
    totalIncome: number;
    totalExpense: number;
    netBalance: number;
    bankTotalBalance?: number;
    bankAccountCount?: number;
    outstandingDues: number;
    studentsPending: number;
    todayCollected: number;
    paymentCount: number;
    monthCollected?: number;
    pendingTransfers?: number;
  };
  bankAccounts?: Array<{ id: string; name: string; bankName?: string; currentBalance: number }>;
  feeCollection: Array<{ label: string; value: number; percent?: number; color: string }>;
  collectionTarget: number;
  bars: Array<{ name: string; incomeLakhs: number; expenseLakhs: number }>;
  transactions: TxEntry[];
  duesByClass?: Array<{ className: string; total: number; dueCount: number; dueAmount: number }>;
  expenseBreakdown?: Array<{ category: string; amount: number }>;
  collectionByMethod?: Array<{ method: string; amount: number }>;
};

type QuickStudentFee = {
  id: string;
  studentName: string;
  admissionNumber?: string;
  class?: string;
  section?: string;
  fatherName?: string;
  phone?: string;
  fatherPhone?: string;
  totalFeeAmount?: number;
  totalFeesPaid?: number;
  totalFeesDue?: number;
  totalConcessionAmount?: number;
  feeHeads?: Array<{ name?: string; original?: number; committed?: number; amount?: number }>;
};

function dateKey(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

function rangeForMode(mode: RangeMode) {
  const now = new Date();
  if (mode === "year") {
    return {
      from: dateKey(new Date(now.getFullYear(), 0, 1)),
      to: dateKey(new Date(now.getFullYear(), 11, 31))
    };
  }
  if (mode === "quarter") {
    const quarterStart = Math.floor(now.getMonth() / 3) * 3;
    return {
      from: dateKey(new Date(now.getFullYear(), quarterStart, 1)),
      to: dateKey(new Date(now.getFullYear(), quarterStart + 3, 0))
    };
  }
  return {
    from: dateKey(new Date(now.getFullYear(), now.getMonth(), 1)),
    to: dateKey(new Date(now.getFullYear(), now.getMonth() + 1, 0))
  };
}

const DASHBOARD_CACHE_PREFIX = "finance-dashboard:";

function readDashboardCache(key: string): FinanceDashboardPayload | null {
  try {
    const raw = window.sessionStorage.getItem(DASHBOARD_CACHE_PREFIX + key);
    return raw ? (JSON.parse(raw) as FinanceDashboardPayload) : null;
  } catch {
    return null;
  }
}

function writeDashboardCache(key: string, payload: FinanceDashboardPayload) {
  try {
    window.sessionStorage.setItem(DASHBOARD_CACHE_PREFIX + key, JSON.stringify(payload));
  } catch {
    // Ignore storage limits.
  }
}

export default function FinanceDashboardPage() {
  const router = useRouter();
  const { role, permissions: rolePermissions, hasPermission: dynamicHasPermission } = useAdminSession();
  const { activeSchoolId, activeBranchId } = useOptionalActiveSchool();
  const { config: portalConfig } = usePortalConfig(Boolean(role));

  const [rangeMode, setRangeMode] = useState<RangeMode>("month");
  const [activeTab, setActiveTab] = useState("overview");
  const [suiteQuery, setSuiteQuery] = useState("");
  const [txQuery, setTxQuery] = useState("");
  const [txTypeFilter, setTxTypeFilter] = useState<"all" | "Income" | "Expense">("all");
  const [data, setData] = useState<FinanceDashboardPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Slide-over drawers (Transaction Inspector & Fee Desk Student Lookup)
  const [selectedTx, setSelectedTx] = useState<TxEntry | null>(null);
  const [studentQuery, setStudentQuery] = useState("");
  const [debouncedStudentQuery, setDebouncedStudentQuery] = useState("");
  const [studentClassFilter, setStudentClassFilter] = useState("");
  const [feeStudents, setFeeStudents] = useState<QuickStudentFee[]>([]);
  const [loadingFeeStudents, setLoadingFeeStudents] = useState(false);
  const [feeStudentsLoadedOnce, setFeeStudentsLoadedOnce] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState<QuickStudentFee | null>(null);

  const range = useMemo(() => rangeForMode(rangeMode), [rangeMode]);
  const transactions = data?.transactions ?? [];
  const kpis = data?.kpis;

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedStudentQuery(studentQuery.trim()), 280);
    return () => window.clearTimeout(timer);
  }, [studentQuery]);

  const visibleSuiteModules = useMemo(() => {
    const clean = suiteQuery.trim().toLowerCase();
    return FINANCE_MODULE_DIRECTORY.filter((entry) => {
      if (!isAdminHrefEnabled(entry.href, portalConfig)) return false;
      if (!isRoleAllowedForPath(entry.href, role, rolePermissions, entry.module)) return false;
      if (!clean) return true;
      return `${entry.label} ${entry.description} ${entry.keywords} ${entry.href}`.toLowerCase().includes(clean);
    });
  }, [portalConfig, role, rolePermissions, suiteQuery]);

  const filteredTransactions = useMemo(() => {
    const q = txQuery.trim().toLowerCase();
    return transactions.filter((t) => {
      if (txTypeFilter !== "all" && t.type !== txTypeFilter) return false;
      if (!q) return true;
      return `${t.description} ${t.studentName ?? ""} ${t.category} ${t.method ?? ""}`.toLowerCase().includes(q);
    });
  }, [transactions, txQuery, txTypeFilter]);

  const loadDashboard = useCallback(
    async (forceRefresh = false) => {
      const cacheKey = `${auth.currentUser?.uid ?? "anon"}|${activeSchoolId}|${activeBranchId}|${range.from}|${range.to}`;
      if (!forceRefresh) {
        const cached = readDashboardCache(cacheKey);
        if (cached) {
          setData(cached);
          setError(null);
          setLoading(false);
          return;
        }
      }
      setLoading(true);
      setError(null);
      try {
        const result = await adminApiRequest<FinanceDashboardPayload>(
          `/api/admin/finance/dashboard?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}${
            forceRefresh ? "&refresh=1" : ""
          }`,
          undefined,
          forceRefresh ? { fresh: true } : undefined
        );
        writeDashboardCache(cacheKey, result);
        setData(result);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unable to load finance data. Please try again.");
      } finally {
        setLoading(false);
      }
    },
    [activeBranchId, activeSchoolId, range.from, range.to]
  );

  useEffect(() => {
    if (!dynamicHasPermission("fees.view")) return;
    void loadDashboard();
  }, [dynamicHasPermission, loadDashboard, role]);

  // Lazy-load Fee Desk students ONLY when the user opens the Fee Desk tab (Firebase Spark quota protection).
  const loadFeeDeskStudents = useCallback(async () => {
    setLoadingFeeStudents(true);
    try {
      const params = new URLSearchParams({ pageSize: "25" });
      if (debouncedStudentQuery) params.set("q", debouncedStudentQuery);
      if (studentClassFilter) params.set("classId", studentClassFilter);
      if (activeBranchId) params.set("branchId", activeBranchId);
      const res = await adminApiRequest<{ data?: QuickStudentFee[] }>(`/api/admin/students?${params.toString()}`);
      setFeeStudents(res.data ?? []);
      setFeeStudentsLoadedOnce(true);
    } catch {
      setFeeStudents([]);
    } finally {
      setLoadingFeeStudents(false);
    }
  }, [activeBranchId, debouncedStudentQuery, studentClassFilter]);

  useEffect(() => {
    if (activeTab !== "feedesk") return;
    void loadFeeDeskStudents();
  }, [activeTab, loadFeeDeskStudents]);

  const exportTransactions = () => {
    if (!filteredTransactions.length) return;
    const rows = [
      ["Date", "Type", "Description", "Category", "Amount", "Status"],
      ...filteredTransactions.map((tx) => [tx.date, tx.type, tx.description, tx.category, String(tx.amount), tx.status])
    ];
    const csv = rows.map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8;" });
    const url = window.URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `finance-dashboard-${range.from}-${range.to}.csv`;
    anchor.click();
    window.URL.revokeObjectURL(url);
  };

  if (!dynamicHasPermission("fees.view")) {
    return (
      <section className="p-4 md:p-7">
        <div className="flex max-w-2xl items-start gap-4 rounded-2xl border border-border bg-card p-5 shadow-sm">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-destructive/15 text-destructive">
            <AlertCircle size={22} />
          </span>
          <div>
            <h2 className="text-lg font-extrabold text-foreground">Access Denied</h2>
            <p className="mt-1 text-sm font-medium text-muted-foreground">Your role does not have permission to view finance data.</p>
          </div>
        </div>
      </section>
    );
  }

  const collectedTotal = kpis?.monthCollected ?? kpis?.totalIncome ?? 0;
  const dueTotal = kpis?.outstandingDues ?? 0;
  const collectionPercent =
    collectedTotal + dueTotal > 0 ? Math.min(100, Math.round((collectedTotal / (collectedTotal + dueTotal)) * 100)) : 0;

  const summaryCards = [
    {
      icon: <TrendingUp size={20} className="text-sky-600 dark:text-sky-400" />,
      label: "Today Collection",
      value: formatINR(kpis?.todayCollected ?? 0),
      subtext: "Fee collected today",
      bgClass: "bg-sky-50/60",
      borderClass: "border-sky-200/80"
    },
    {
      icon: <IndianRupee size={20} className="text-emerald-600 dark:text-emerald-400" />,
      label: "Collected in Range",
      value: formatINR(collectedTotal),
      subtext: `${kpis?.paymentCount ?? 0} receipts recorded`,
      bgClass: "bg-emerald-50/60",
      borderClass: "border-emerald-200/80"
    },
    {
      icon: <AlertCircle size={20} className="text-rose-600 dark:text-rose-400" />,
      label: "Outstanding Dues",
      value: formatINR(dueTotal),
      subtext: `${kpis?.studentsPending ?? 0} students pending`,
      bgClass: "bg-rose-50/60",
      borderClass: "border-rose-200/80"
    },
    {
      icon: <TrendingDown size={20} className="text-amber-600 dark:text-amber-400" />,
      label: "Total Expense",
      value: formatINR(kpis?.totalExpense ?? 0),
      subtext: "Approved & pending vouchers",
      bgClass: "bg-amber-50/60",
      borderClass: "border-amber-200/80"
    },
    {
      icon: <Wallet size={20} className="text-indigo-600 dark:text-indigo-400" />,
      label: "Net Balance",
      value: formatINR(kpis?.netBalance ?? 0),
      subtext: (kpis?.netBalance ?? 0) >= 0 ? "Positive operating surplus" : "Net deficit in range",
      bgClass: "bg-indigo-50/50",
      borderClass: "border-indigo-200/80"
    },
    {
      icon: <Landmark size={20} className="text-violet-600 dark:text-violet-400" />,
      label: "Bank Balances",
      value: formatINR(kpis?.bankTotalBalance ?? 0),
      subtext: `${kpis?.bankAccountCount ?? 0} linked bank account(s)`,
      bgClass: "bg-violet-50/50",
      borderClass: "border-violet-200/80"
    }
  ];

  const quickActions = [
    {
      label: "Collect Fee",
      icon: <ReceiptIndianRupee size={16} />,
      onClick: () => router.push("/admin/payments?collect=1"),
      primary: true
    },
    {
      label: "Fee Desk Lookup",
      icon: <Search size={16} />,
      onClick: () => setActiveTab("feedesk")
    },
    {
      label: "Concessions",
      icon: <HandCoins size={16} />,
      onClick: () => router.push("/admin/fee-concessions")
    },
    {
      label: "Add Expense",
      icon: <TrendingDown size={16} />,
      onClick: () => router.push("/admin/finance/expenses")
    },
    {
      label: "Due Reminders",
      icon: <Send size={16} />,
      onClick: () => router.push("/admin/finance/dues")
    },
    {
      label: "Bank Book",
      icon: <Landmark size={16} />,
      onClick: () => router.push("/admin/finance/banking")
    },
    {
      label: `All ${FINANCE_MODULE_DIRECTORY.length} Modules`,
      icon: <Layers size={16} />,
      onClick: () => setActiveTab("suite")
    }
  ];

  const transactionColumns = [
    {
      key: "date",
      header: "Date",
      cell: (r: TxEntry) => (
        <span className="whitespace-nowrap text-xs font-semibold text-muted-foreground">{formatSafeDate(r.date)}</span>
      )
    },
    { key: "type", header: "Type", cell: (r: TxEntry) => <TypeBadge type={r.type} /> },
    {
      key: "student",
      header: "Particulars",
      cell: (r: TxEntry) => (
        <button
          type="button"
          onClick={() => setSelectedTx(r)}
          className="max-w-[230px] text-left hover:text-primary"
          title={r.description}
        >
          <span className="block truncate text-sm font-bold text-foreground">
            {r.studentName ? formatPersonName(r.studentName) : r.description}
          </span>
          {r.studentName && <span className="block truncate text-[11px] text-muted-foreground">{r.description}</span>}
        </button>
      ),
      className: "max-w-[230px]"
    },
    {
      key: "method",
      header: "Mode / Cat.",
      cell: (r: TxEntry) => <MethodBadge method={r.category || r.method} />,
      hideOnMobile: true
    },
    {
      key: "amount",
      header: "Amount",
      align: "right" as const,
      cell: (r: TxEntry) => (
        <span
          className={`text-sm font-extrabold tabular-nums ${
            r.type === "Expense" ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"
          }`}
        >
          {r.type === "Expense" ? "−" : "+"}
          {formatINR(r.amount)}
        </span>
      )
    },
    { key: "status", header: "Status", cell: (r: TxEntry) => <StatusBadge status={r.status} />, hideOnMobile: true },
    {
      key: "actions",
      header: "",
      align: "center" as const,
      cell: (r: TxEntry) => (
        <button
          type="button"
          onClick={() => setSelectedTx(r)}
          aria-label="Inspect transaction"
          className="inline-flex rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-primary"
        >
          <ArrowUpRight size={15} />
        </button>
      )
    }
  ];

  const renderCardSkeleton = () => (
    <div className="animate-pulse space-y-2.5" aria-label="Loading">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-4 rounded-full bg-muted" />
      ))}
    </div>
  );

  const renderWeeklyBars = () => {
    const bars = data?.bars ?? [];
    if (loading && bars.length === 0) return renderCardSkeleton();
    if (bars.length === 0) return <p className="text-xs font-medium text-muted-foreground">No weekly breakdown in selected range.</p>;
    const maxVal = Math.max(0.1, ...bars.flatMap((b) => [b.incomeLakhs, b.expenseLakhs]));
    return (
      <div className="space-y-3">
        {bars.map((b) => (
          <div key={b.name} className="space-y-1">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-foreground">{b.name}</span>
              <span className="tabular-nums text-muted-foreground">
                <span className="text-emerald-600 dark:text-emerald-400">+₹{b.incomeLakhs.toFixed(2)}L</span>
                {" / "}
                <span className="text-rose-600 dark:text-rose-400">−₹{b.expenseLakhs.toFixed(2)}L</span>
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{ width: `${Math.round((b.incomeLakhs / maxVal) * 100)}%` }}
                />
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-rose-500 transition-all"
                  style={{ width: `${Math.round((b.expenseLakhs / maxVal) * 100)}%` }}
                />
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  };

  const renderCollectionMethodChart = () => {
    if (loading) return renderCardSkeleton();
    if (error && !data) return <p className="text-sm font-semibold text-destructive">Failed to load.</p>;
    const methods = data?.collectionByMethod ?? [];
    if (methods.length === 0) return <p className="text-sm text-muted-foreground">No collection records in range</p>;
    const total = methods.reduce((s, m) => s + m.amount, 0);
    return (
      <div className="space-y-2.5">
        {methods.map((m) => {
          const pct = total > 0 ? ((m.amount / total) * 100).toFixed(0) : 0;
          return (
            <div key={m.method} className="flex items-center gap-2">
              <span className="w-24 truncate text-xs font-bold text-muted-foreground">
                {m.method.toLowerCase() === "upi" ? "UPI" : m.method.includes("/") ? m.method : formatLabel(m.method)}
              </span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
              </div>
              <span className="w-20 text-right text-xs font-bold tabular-nums text-foreground">{formatINR(m.amount)}</span>
            </div>
          );
        })}
      </div>
    );
  };

  const renderDuesByClass = () => {
    if (loading) return renderCardSkeleton();
    const classes = data?.duesByClass ?? [];
    if (classes.length === 0) return <p className="text-sm text-muted-foreground">No pending dues</p>;
    return (
      <div className="space-y-2">
        {classes.slice(0, 7).map((c) => (
          <button
            key={c.className}
            type="button"
            onClick={() => {
              setStudentClassFilter(c.className);
              setActiveTab("feedesk");
            }}
            className="flex w-full items-center justify-between rounded-xl border border-transparent bg-muted/50 px-3 py-2 text-left transition hover:border-border hover:bg-muted"
          >
            <span className="text-sm font-bold text-foreground">{formatLabel(c.className)}</span>
            <div className="text-right tabular-nums">
              <span className="text-sm font-extrabold text-rose-600 dark:text-rose-400">{formatINR(c.dueAmount)}</span>
              <span className="ml-2 text-xs text-muted-foreground">({c.dueCount} due)</span>
            </div>
          </button>
        ))}
      </div>
    );
  };

  const renderExpenseBreakdown = () => {
    if (loading) return renderCardSkeleton();
    const breakdown = data?.expenseBreakdown ?? [];
    if (breakdown.length === 0) return <p className="text-sm text-muted-foreground">No expense data</p>;
    const colors = ["#2563eb", "#dc2626", "#d97706", "#16a34a", "#7c3aed", "#0891b2"];
    return (
      <div className="space-y-2">
        {breakdown.map((e, i) => (
          <div key={e.category} className="flex items-center gap-3">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: colors[i % colors.length] }} />
            <span className="flex-1 text-xs font-bold text-muted-foreground">{formatLabel(e.category)}</span>
            <span className="text-xs font-extrabold tabular-nums text-foreground">{formatINR(e.amount)}</span>
          </div>
        ))}
      </div>
    );
  };

  const renderOverview = () => (
    <div className="space-y-5">
      {/* Collection Attainment Bar */}
      <div className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold">
          <span className="uppercase tracking-wider text-muted-foreground">Fee Realization Progress</span>
          <span className="tabular-nums text-foreground">
            {formatINR(collectedTotal)} collected · {formatINR(dueTotal)} pending ({collectionPercent}% realized)
          </span>
        </div>
        <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-gradient-to-r from-primary to-emerald-500 transition-all duration-500"
            style={{ width: `${collectionPercent}%` }}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <div className="min-w-0 space-y-3 xl:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-muted-foreground">Recent Ledger Activity</h3>
              <p className="text-[11px] font-medium text-muted-foreground">Click any entry to inspect details or jump to its register.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                className="field h-8 !w-44 text-xs"
                placeholder="Filter transactions…"
                value={txQuery}
                onChange={(e) => setTxQuery(e.target.value)}
              />
              <select
                className="field h-8 !w-auto text-xs font-bold"
                value={txTypeFilter}
                onChange={(e) => setTxTypeFilter(e.target.value as "all" | "Income" | "Expense")}
              >
                <option value="all">All Types</option>
                <option value="Income">Income Only</option>
                <option value="Expense">Expense Only</option>
              </select>
              <Link href="/admin/finance/ledger" className="text-xs font-extrabold text-primary hover:underline">
                Full Ledger →
              </Link>
            </div>
          </div>
          <div className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
            <ResponsiveFinanceTable
              columns={transactionColumns}
              rows={filteredTransactions.slice(0, 14)}
              rowKey={(r, index) => `${r.date}-${r.description}-${r.amount}-${index}`}
              loading={loading}
              empty="No transactions match this filter."
            />
          </div>
        </div>

        <div className="min-w-0 space-y-4">
          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <h4 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">Income vs Expense Trend</h4>
            {renderWeeklyBars()}
          </div>
          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <h4 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">Collection by Mode</h4>
            {renderCollectionMethodChart()}
          </div>
          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">Dues by Class (Click to Filter)</h4>
              <Link href="/admin/finance/dues" className="text-[11px] font-bold text-primary hover:underline">
                All Dues
              </Link>
            </div>
            {renderDuesByClass()}
          </div>
          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">Expense Breakdown</h4>
              <Link href="/admin/finance/expenses" className="text-[11px] font-bold text-primary hover:underline">
                Expenses
              </Link>
            </div>
            {renderExpenseBreakdown()}
          </div>
        </div>
      </div>
    </div>
  );

  const renderFeeDeskTab = () => {
    const classes = data?.duesByClass ?? [];
    return (
      <div className="space-y-5">
        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h3 className="text-base font-extrabold text-foreground">Student Fee Counter &amp; Ledger Lookup</h3>
              <p className="text-xs font-medium text-muted-foreground">
                Search any student by name, admission number, or phone — inspect fee heads in a slide-over drawer and collect or issue concessions.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-64">
                <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  className="field h-9 w-full !pl-8 text-xs"
                  placeholder="Student name, adm no or phone…"
                  value={studentQuery}
                  onChange={(e) => setStudentQuery(e.target.value)}
                />
              </div>
              <select
                className="field h-9 !w-auto text-xs font-bold"
                value={studentClassFilter}
                onChange={(e) => setStudentClassFilter(e.target.value)}
              >
                <option value="">All Classes</option>
                {classes.map((c) => (
                  <option key={c.className} value={c.className}>
                    Class {c.className} ({c.dueCount} due)
                  </option>
                ))}
              </select>
              <Link href="/admin/payments?collect=1" className="btn-primary !py-2 text-xs">
                <ReceiptIndianRupee size={14} /> Open Full Counter
              </Link>
            </div>
          </div>

          <div className="mt-4 overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[720px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border bg-[#eef2ff] text-[11px] font-extrabold uppercase tracking-wider text-primary dark:bg-primary/15">
                  <th className="px-4 py-2.5">Student / Adm No</th>
                  <th className="px-4 py-2.5">Class</th>
                  <th className="px-4 py-2.5">Guardian Contact</th>
                  <th className="px-4 py-2.5 text-right">Assigned</th>
                  <th className="px-4 py-2.5 text-right">Paid</th>
                  <th className="px-4 py-2.5 text-right">Balance Due</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {loadingFeeStudents && !feeStudentsLoadedOnce ? (
                  [0, 1, 2, 3, 4].map((i) => (
                    <tr key={i} className="animate-pulse">
                      <td colSpan={7} className="px-4 py-3">
                        <div className="h-4 w-full rounded bg-muted" />
                      </td>
                    </tr>
                  ))
                ) : feeStudents.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-xs font-semibold text-muted-foreground">
                      No matching students found for this filter.
                    </td>
                  </tr>
                ) : (
                  feeStudents.map((s) => {
                    const due = Number(s.totalFeesDue ?? 0);
                    return (
                      <tr
                        key={s.id}
                        onClick={() => setSelectedStudent(s)}
                        className="cursor-pointer transition hover:bg-muted/45"
                      >
                        <td className="px-4 py-2.5">
                          <div className="font-bold text-foreground">{formatPersonName(s.studentName)}</div>
                          <div className="font-mono text-[11px] text-muted-foreground">{s.admissionNumber || s.id}</div>
                        </td>
                        <td className="px-4 py-2.5 text-xs font-bold text-foreground">
                          {s.class || "—"}
                          {s.section ? `-${s.section}` : ""}
                        </td>
                        <td className="px-4 py-2.5 text-xs text-muted-foreground">
                          <div>{s.fatherName || "—"}</div>
                          <div className="font-semibold">{s.fatherPhone || s.phone || ""}</div>
                        </td>
                        <td className="px-4 py-2.5 text-right text-xs font-bold tabular-nums">{formatINR(s.totalFeeAmount ?? 0)}</td>
                        <td className="px-4 py-2.5 text-right text-xs font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                          {formatINR(s.totalFeesPaid ?? 0)}
                        </td>
                        <td className="px-4 py-2.5 text-right text-xs font-extrabold tabular-nums">
                          {due > 0 ? (
                            <span className="text-rose-600 dark:text-rose-400">{formatINR(due)}</span>
                          ) : (
                            <span className="text-emerald-600 dark:text-emerald-400">Cleared</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => setSelectedStudent(s)}
                            className="rounded-lg bg-primary/10 px-2.5 py-1 text-xs font-extrabold text-primary hover:bg-primary/20"
                          >
                            {due > 0 ? "Fee Ledger" : "Passbook"}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  };

  const renderBooksTab = () => {
    const bookCards = [
      {
        title: "Bank Book & Accounts",
        desc: "Bank balances, deposits, withdrawals & CSV statements (guarded when empty).",
        href: "/admin/finance/banking",
        badge: `${kpis?.pendingTransfers ?? 0} transfers pending`
      },
      {
        title: "Cash Book",
        desc: "Daily cash inflow & outflow register with closing balance.",
        href: "/admin/finance/cash-book",
        badge: "Till Register"
      },
      {
        title: "General Ledger",
        desc: "Unified filterable debit/credit journal across fees and expenses.",
        href: "/admin/finance/ledger",
        badge: "Audit Trail"
      },
      {
        title: "Expenses & Vouchers",
        desc: "Institutional spend, debit vouchers, and category totals.",
        href: "/admin/finance/expenses",
        badge: formatINR(kpis?.totalExpense ?? 0)
      },
      {
        title: "Trial Balance & P&L",
        desc: "Account verification summary and income vs expenditure statement.",
        href: "/admin/finance/trial-balance",
        badge: "Statements"
      },
      {
        title: "Profit & Loss",
        desc: "Period surplus/deficit performance report.",
        href: "/admin/finance/profit-loss",
        badge: formatINR(kpis?.netBalance ?? 0)
      },
      {
        title: "Vendors, Payables & Receivables",
        desc: "Supplier bills, pending payouts, and expected non-tuition inflows.",
        href: "/admin/finance/vendors",
        badge: "AP / AR"
      },
      {
        title: "Branch Accounts & Carry Forward",
        desc: "Campus-wise collections, arrears carry-forward, and deleted bills audit.",
        href: "/admin/finance/branch-accounts",
        badge: "Multi-Branch"
      }
    ].filter((c) => isAdminHrefEnabled(c.href, portalConfig) && isRoleAllowedForPath(c.href, role, rolePermissions));

    return (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {bookCards.map((card) => (
          <Link
            key={card.href}
            href={card.href}
            className="group flex flex-col justify-between rounded-2xl border border-border bg-card p-5 shadow-sm transition hover:border-primary/40 hover:shadow-md"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[10px] font-extrabold text-primary">
                  {card.badge}
                </span>
                <ArrowUpRight size={15} className="text-muted-foreground transition group-hover:text-primary" />
              </div>
              <h3 className="mt-3 text-base font-extrabold text-foreground group-hover:text-primary">{card.title}</h3>
              <p className="mt-1 text-xs font-medium leading-relaxed text-muted-foreground">{card.desc}</p>
            </div>
            <div className="mt-4 border-t border-border/70 pt-3 text-xs font-extrabold text-primary">
              Open Register →
            </div>
          </Link>
        ))}
      </div>
    );
  };

  const renderSuiteTab = () => (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-base font-extrabold text-foreground">All Finance &amp; Accounting Modules</h3>
          <p className="text-xs font-medium text-muted-foreground">
            Every collection desk, due tracker, automated/manual reminder workflow, and accounting statement in one directory.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            className="field !pl-9"
            placeholder="Filter finance modules…"
            value={suiteQuery}
            onChange={(e) => setSuiteQuery(e.target.value)}
          />
        </div>
      </div>

      {visibleSuiteModules.length === 0 ? (
        <FinanceEmptyState
          icon={<Search size={28} />}
          title="No matching finance modules"
          description="Clear the filter box to inspect all available finance tools."
        />
      ) : (
        <div className="space-y-6">
          {FINANCE_SUITE_GROUPS.map((group) => {
            const items = visibleSuiteModules.filter((m) => m.group === group.id);
            if (items.length === 0) return null;
            return (
              <div key={group.id} className="space-y-3">
                <div>
                  <h4 className="text-sm font-extrabold text-foreground">{group.title}</h4>
                  <p className="text-xs font-medium text-muted-foreground">{group.subtitle}</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {items.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      className="group flex flex-col justify-between rounded-2xl border border-border bg-card p-4 shadow-sm transition hover:border-primary/40 hover:shadow-md"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-sm font-extrabold text-foreground group-hover:text-primary">{item.label}</span>
                          {item.badge ? (
                            <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-extrabold text-primary">
                              {item.badge}
                            </span>
                          ) : (
                            <ArrowUpRight size={15} className="shrink-0 text-muted-foreground transition group-hover:text-primary" />
                          )}
                        </div>
                        <p className="mt-1.5 text-xs font-medium leading-relaxed text-muted-foreground">{item.description}</p>
                      </div>
                      <p className="mt-3 truncate font-mono text-[10px] font-semibold text-muted-foreground/80">{item.href}</p>
                    </Link>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  const tabContent: Record<string, () => React.ReactNode> = {
    overview: renderOverview,
    feedesk: renderFeeDeskTab,
    books: renderBooksTab,
    suite: renderSuiteTab
  };

  return (
    <FinanceShell
      title="Fees & Finance Command"
      description="Unified billing desk, dues recovery, accounting registers & branch accounts."
      action={
        <div className="flex items-center gap-2">
          <select
            className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-bold text-foreground"
            value={rangeMode}
            onChange={(e) => setRangeMode(e.target.value as RangeMode)}
            aria-label="Select date range"
          >
            <option value="month">This Month</option>
            <option value="quarter">This Quarter</option>
            <option value="year">This Year</option>
          </select>
          <button
            type="button"
            onClick={() => void loadDashboard(true)}
            disabled={loading}
            aria-label="Refresh finance dashboard"
            title="Refresh dashboard (bypass cache)"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-bold text-foreground transition-colors hover:bg-muted disabled:opacity-50"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            Sync
          </button>
          <button
            type="button"
            onClick={exportTransactions}
            disabled={!filteredTransactions.length}
            aria-label="Export transactions CSV"
            title={filteredTransactions.length ? "Export filtered transactions CSV" : "No transactions to export"}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-bold text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Download size={14} />
            CSV
          </button>
        </div>
      }
    >
      <div className="grid auto-rows-fr grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 [&>*]:h-full">
        {summaryCards.map((card) => (
          <FinanceStatCard key={card.label} {...card} />
        ))}
      </div>

      <FinanceActionBar actions={quickActions} />

      {error && (
        <div className="flex items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm font-semibold text-destructive">
          <AlertCircle size={17} />
          <span className="flex-1">{error}</span>
          <button
            type="button"
            onClick={() => void loadDashboard(true)}
            className="rounded-lg border border-destructive/30 px-3 py-1 text-xs font-bold transition hover:bg-destructive/10"
          >
            Retry
          </button>
        </div>
      )}

      <FinanceTabs tabs={FINANCE_TABS} active={activeTab} onChange={setActiveTab} />
      <div className="mt-2">{tabContent[activeTab]?.() ?? renderOverview()}</div>

      {/* Transaction Slide-Over Inspector */}
      {selectedTx && (
        <OverlayPortal>
          <div
            className="fixed inset-0 z-[120] flex justify-end bg-black/45 backdrop-blur-sm"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelectedTx(null);
            }}
          >
            <aside className="flex h-full w-full max-w-md flex-col border-l border-border bg-card shadow-2xl">
              <div className="flex items-start justify-between gap-3 border-b border-border p-5">
                <div>
                  <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-primary">
                    {selectedTx.type} Entry
                  </span>
                  <h2 className="mt-2 text-lg font-extrabold text-foreground">
                    {selectedTx.studentName ? formatPersonName(selectedTx.studentName) : selectedTx.description}
                  </h2>
                  <p className="text-xs font-medium text-muted-foreground">{formatSafeDate(selectedTx.date)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedTx(null)}
                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="flex-1 space-y-4 overflow-y-auto p-5">
                <div className="rounded-2xl border border-border bg-muted/40 p-4">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">Amount</div>
                  <div
                    className={`mt-1 text-3xl font-extrabold tabular-nums ${
                      selectedTx.type === "Expense" ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"
                    }`}
                  >
                    {selectedTx.type === "Expense" ? "−" : "+"}
                    {formatINR(selectedTx.amount)}
                  </div>
                </div>
                <div className="space-y-2.5 text-xs font-semibold">
                  <div className="flex justify-between border-b border-border/60 py-2">
                    <span className="text-muted-foreground">Description</span>
                    <span className="max-w-[240px] text-right text-foreground">{selectedTx.description}</span>
                  </div>
                  <div className="flex justify-between border-b border-border/60 py-2">
                    <span className="text-muted-foreground">Mode / Category</span>
                    <span className="text-foreground">{selectedTx.category || selectedTx.method || "—"}</span>
                  </div>
                  <div className="flex justify-between py-2">
                    <span className="text-muted-foreground">Status</span>
                    <StatusBadge status={selectedTx.status} />
                  </div>
                </div>
              </div>
              <div className="flex gap-2 border-t border-border bg-muted/30 p-4">
                <Link
                  href="/admin/finance/ledger"
                  className="btn-primary flex-1 justify-center text-xs"
                  onClick={() => setSelectedTx(null)}
                >
                  <BookOpen size={14} /> Open General Ledger
                </Link>
                <Link
                  href="/admin/payments"
                  className="btn-secondary flex-1 justify-center text-xs"
                  onClick={() => setSelectedTx(null)}
                >
                  Receipts
                </Link>
              </div>
            </aside>
          </div>
        </OverlayPortal>
      )}

      {/* Student Fee Ledger Slide-Over Drawer */}
      {selectedStudent && (
        <OverlayPortal>
          <div
            className="fixed inset-0 z-[125] flex justify-end bg-black/45 backdrop-blur-sm"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelectedStudent(null);
            }}
          >
            <aside className="flex h-full w-full max-w-lg flex-col border-l border-border bg-card shadow-2xl">
              <div className="flex items-start justify-between gap-3 border-b border-border p-5">
                <div>
                  <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-primary">
                    Student Fee Ledger
                  </span>
                  <h2 className="mt-2 text-lg font-extrabold text-foreground">
                    {formatPersonName(selectedStudent.studentName)}
                  </h2>
                  <p className="text-xs font-semibold text-muted-foreground">
                    {selectedStudent.admissionNumber || selectedStudent.id} · Class {selectedStudent.class || "—"}
                    {selectedStudent.section ? `-${selectedStudent.section}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedStudent(null)}
                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="flex-1 space-y-5 overflow-y-auto p-5">
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="rounded-xl border border-border bg-muted/40 p-3">
                    <div className="text-[10px] font-extrabold uppercase text-muted-foreground">Assigned</div>
                    <div className="mt-1 text-sm font-extrabold tabular-nums">{formatINR(selectedStudent.totalFeeAmount ?? 0)}</div>
                  </div>
                  <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/50 p-3 dark:border-emerald-900/50 dark:bg-emerald-950/20">
                    <div className="text-[10px] font-extrabold uppercase text-emerald-700 dark:text-emerald-400">Paid</div>
                    <div className="mt-1 text-sm font-extrabold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatINR(selectedStudent.totalFeesPaid ?? 0)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-amber-200/70 bg-amber-50/50 p-3 dark:border-amber-900/50 dark:bg-amber-950/20">
                    <div className="text-[10px] font-extrabold uppercase text-amber-700 dark:text-amber-400">Concession</div>
                    <div className="mt-1 text-sm font-extrabold tabular-nums text-amber-700 dark:text-amber-400">
                      {formatINR(selectedStudent.totalConcessionAmount ?? 0)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-rose-200/70 bg-rose-50/50 p-3 dark:border-rose-900/50 dark:bg-rose-950/20">
                    <div className="text-[10px] font-extrabold uppercase text-rose-700 dark:text-rose-400">Balance Due</div>
                    <div className="mt-1 text-sm font-extrabold tabular-nums text-rose-600 dark:text-rose-400">
                      {formatINR(selectedStudent.totalFeesDue ?? 0)}
                    </div>
                  </div>
                </div>

                <div>
                  <h3 className="mb-2 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">Fee Heads Breakdown</h3>
                  {!selectedStudent.feeHeads || selectedStudent.feeHeads.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-border p-4 text-center text-xs font-semibold text-muted-foreground">
                      No itemized fee heads assigned yet. Open Student Profile or Fee Counter for details.
                    </p>
                  ) : (
                    <div className="divide-y divide-border overflow-hidden rounded-xl border border-border">
                      {selectedStudent.feeHeads.map((h, i) => (
                        <div key={`${h.name ?? i}-${i}`} className="flex items-center justify-between px-3.5 py-2.5 text-xs">
                          <span className="font-bold text-foreground">{h.name || `Fee Head ${i + 1}`}</span>
                          <span className="font-extrabold tabular-nums text-foreground">
                            {formatINR(Number(h.committed ?? h.amount ?? h.original ?? 0))}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-2 border-t border-border bg-muted/30 p-4">
                <Link
                  href={`/admin/payments?collect=1&studentId=${encodeURIComponent(selectedStudent.id)}`}
                  className="btn-primary flex-1 justify-center text-xs"
                  onClick={() => setSelectedStudent(null)}
                >
                  <ReceiptIndianRupee size={14} /> Collect Fee
                </Link>
                <Link
                  href={`/admin/fee-concessions/create?studentId=${encodeURIComponent(selectedStudent.id)}`}
                  className="btn-secondary justify-center text-xs"
                  onClick={() => setSelectedStudent(null)}
                >
                  <HandCoins size={14} /> Concession
                </Link>
                <Link
                  href={`/admin/student/${selectedStudent.id}`}
                  className="btn-secondary justify-center text-xs"
                  onClick={() => setSelectedStudent(null)}
                >
                  <ExternalLink size={14} /> 360° Profile
                </Link>
                <Link
                  href={`/admin/finance/statements?studentId=${encodeURIComponent(selectedStudent.id)}`}
                  className="btn-secondary justify-center text-xs"
                  onClick={() => setSelectedStudent(null)}
                >
                  <Printer size={14} /> Statement
                </Link>
              </div>
            </aside>
          </div>
        </OverlayPortal>
      )}
    </FinanceShell>
  );
}
