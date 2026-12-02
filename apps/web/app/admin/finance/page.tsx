"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatLabel } from "@sri-narayana/shared";
import { auth } from "@sri-narayana/shared/firebase/client";
import {
  AlertCircle,
  ArrowUpRight,
  Banknote,
  BookOpen,
  ClipboardList,
  CreditCard,
  Download,
  FileText,
  HandCoins,
  IndianRupee,
  Landmark,
  Layers,
  Printer,
  Receipt,
  ReceiptIndianRupee,
  RefreshCw,
  Search,
  Send,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet
} from "lucide-react";
import { useAdminSession } from "@/components/AdminSessionContext";
import { useOptionalActiveSchool } from "@/components/ActiveSchoolContext";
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

type FinanceDashboardPayload = {
  ok: true;
  range: { from: string; to: string };
  kpis: {
    totalIncome: number;
    totalExpense: number;
    netBalance: number;
    outstandingDues: number;
    studentsPending: number;
    todayCollected: number;
    paymentCount: number;
    monthCollected?: number;
    pendingTransfers?: number;
  };
  feeCollection: Array<{ label: string; value: number; percent?: number; color: string }>;
  collectionTarget: number;
  bars: Array<{ name: string; incomeLakhs: number; expenseLakhs: number }>;
  transactions: Array<{
    date: string;
    type: string;
    description: string;
    category: string;
    amount: number;
    status: string;
    studentName?: string;
    method?: string;
  }>;
  duesByClass?: Array<{ className: string; total: number; dueCount: number; dueAmount: number }>;
  expenseBreakdown?: Array<{ category: string; amount: number }>;
  collectionByMethod?: Array<{ method: string; amount: number }>;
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

/**
 * The finance dashboard scans the whole fee-summary collection (~440 docs), so
 * it must not re-read on every visit. Keep the last payload per user + range +
 * active campus/branch in sessionStorage and serve it on mount/navigation; only
 * the explicit Refresh button bypasses this cache.
 */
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
    // sessionStorage full/blocked — the page still works, it just re-reads.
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
  const [data, setData] = useState<FinanceDashboardPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const range = useMemo(() => rangeForMode(rangeMode), [rangeMode]);
  const transactions = data?.transactions ?? [];
  const kpis = data?.kpis;

  const visibleSuiteModules = useMemo(() => {
    const clean = suiteQuery.trim().toLowerCase();
    return FINANCE_MODULE_DIRECTORY.filter((entry) => {
      if (!isAdminHrefEnabled(entry.href, portalConfig)) return false;
      if (!isRoleAllowedForPath(entry.href, role, rolePermissions, entry.module)) return false;
      if (!clean) return true;
      return `${entry.label} ${entry.description} ${entry.keywords} ${entry.href}`.toLowerCase().includes(clean);
    });
  }, [portalConfig, role, rolePermissions, suiteQuery]);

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

  const exportTransactions = () => {
    if (!transactions.length) return;
    const rows = [
      ["Date", "Type", "Description", "Category", "Amount", "Status"],
      ...transactions.map((tx) => [tx.date, tx.type, tx.description, tx.category, String(tx.amount), tx.status])
    ];
    const csv = rows.map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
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
      label: "Month Collection",
      value: formatINR(kpis?.monthCollected ?? kpis?.totalIncome ?? 0),
      subtext: `${kpis?.paymentCount ?? 0} payments recorded`,
      bgClass: "bg-emerald-50/60",
      borderClass: "border-emerald-200/80"
    },
    {
      icon: <AlertCircle size={20} className="text-amber-600 dark:text-amber-400" />,
      label: "Total Due",
      value: formatINR(kpis?.outstandingDues ?? 0),
      subtext: `${kpis?.studentsPending ?? 0} students pending`,
      bgClass: "bg-amber-50/60",
      borderClass: "border-amber-200/80"
    },
    {
      icon: <TrendingDown size={20} className="text-rose-600 dark:text-rose-400" />,
      label: "Total Expense",
      value: formatINR(kpis?.totalExpense ?? 0),
      subtext: "Approved & pending expenses",
      bgClass: "bg-rose-50/60",
      borderClass: "border-rose-200/80"
    },
    {
      icon: <Wallet size={20} className="text-indigo-600 dark:text-indigo-400" />,
      label: "Net Balance",
      value: formatINR(kpis?.netBalance ?? 0),
      subtext: (kpis?.netBalance ?? 0) >= 0 ? "Positive balance" : "Deficit",
      bgClass: "bg-indigo-50/50",
      borderClass: "border-indigo-200/80"
    },
    {
      icon: <Landmark size={20} className="text-violet-600 dark:text-violet-400" />,
      label: "Pending Transfers",
      value: String(kpis?.pendingTransfers ?? 0),
      subtext: "Bank transfers to verify",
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
      label: "Add Expense",
      icon: <TrendingDown size={16} />,
      onClick: () => router.push("/admin/finance/expenses")
    },
    {
      label: "Concessions",
      icon: <HandCoins size={16} />,
      onClick: () => router.push("/admin/fee-concessions")
    },
    {
      label: "Manual Due Reminder",
      icon: <Send size={16} />,
      onClick: () => router.push("/admin/finance/reminders")
    },
    {
      label: "All Finance Modules",
      icon: <Layers size={16} />,
      onClick: () => setActiveTab("suite")
    },
    {
      label: "Export CSV",
      icon: <Download size={16} />,
      onClick: exportTransactions,
      disabled: !transactions.length
    }
  ];

  const transactionColumns = [
    {
      key: "date",
      header: "Date",
      cell: (r: (typeof transactions)[0]) => (
        <span className="whitespace-nowrap text-xs font-semibold text-muted-foreground">{formatSafeDate(r.date)}</span>
      )
    },
    { key: "type", header: "Type", cell: (r: (typeof transactions)[0]) => <TypeBadge type={r.type} /> },
    {
      key: "student",
      header: "Description",
      cell: (r: (typeof transactions)[0]) => (
        <div className="max-w-[210px]" title={r.description}>
          <span className="text-sm font-bold text-foreground">
            {r.studentName ? formatPersonName(r.studentName) : r.description}
          </span>
        </div>
      ),
      className: "max-w-[210px]"
    },
    {
      key: "method",
      header: "Method",
      cell: (r: (typeof transactions)[0]) => <MethodBadge method={r.category || r.method} />,
      hideOnMobile: true
    },
    {
      key: "amount",
      header: "Amount",
      align: "right" as const,
      cell: (r: (typeof transactions)[0]) => (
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
    { key: "status", header: "Status", cell: (r: (typeof transactions)[0]) => <StatusBadge status={r.status} />, hideOnMobile: true },
    {
      key: "actions",
      header: "",
      align: "center" as const,
      cell: () => (
        <Link
          href="/admin/finance/ledger"
          aria-label="Open general ledger"
          className="inline-flex rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-primary"
        >
          <ArrowUpRight size={15} />
        </Link>
      )
    }
  ];

  const renderCardSkeleton = () => (
    <div className="animate-pulse space-y-2" aria-label="Loading">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-4 rounded-full bg-muted" />
      ))}
    </div>
  );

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
                {m.method === "upi" || m.method === "UPI" ? "UPI" : m.method.includes("/") ? m.method : formatLabel(m.method)}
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
    if (error && !data) return <p className="text-sm font-semibold text-destructive">Failed to load.</p>;
    const classes = data?.duesByClass ?? [];
    if (classes.length === 0) return <p className="text-sm text-muted-foreground">No pending dues</p>;
    return (
      <div className="space-y-2">
        {classes.slice(0, 8).map((c) => (
          <Link
            key={c.className}
            href={`/admin/finance/dues?class=${encodeURIComponent(c.className)}`}
            className="flex items-center justify-between rounded-xl border border-transparent bg-muted/50 px-3 py-2 transition hover:border-border hover:bg-muted"
          >
            <span className="text-sm font-bold text-foreground">{formatLabel(c.className)}</span>
            <div className="text-right tabular-nums">
              <span className="text-sm font-extrabold text-rose-600 dark:text-rose-400">{formatINR(c.dueAmount)}</span>
              <span className="ml-2 text-xs text-muted-foreground">({c.dueCount} due)</span>
            </div>
          </Link>
        ))}
      </div>
    );
  };

  const renderExpenseBreakdown = () => {
    if (loading) return renderCardSkeleton();
    if (error && !data) return <p className="text-sm font-semibold text-destructive">Failed to load.</p>;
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
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <div className="min-w-0 space-y-3 xl:col-span-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-muted-foreground">Recent Transactions</h3>
            <Link href="/admin/finance/ledger" className="text-xs font-extrabold text-primary hover:underline">
              Open General Ledger →
            </Link>
          </div>
          <div className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
            <ResponsiveFinanceTable
              columns={transactionColumns}
              rows={transactions.slice(0, 10)}
              rowKey={(r, index) => `${r.date}-${r.description}-${r.amount}-${index}`}
              loading={loading}
              empty="No transactions for this range."
            />
          </div>
        </div>

        <div className="min-w-0 space-y-4">
          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <h4 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">Collection by Method</h4>
            {renderCollectionMethodChart()}
          </div>
          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">Dues by Class</h4>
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

      {/* Quick shortcut bar to previously buried accounting & dues subpages */}
      <div className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-foreground">Finance &amp; Accounting Shortcuts</h3>
            <p className="text-xs font-medium text-muted-foreground">
              Jump directly to accounting books, collections, defaulters, reminders &amp; branch accounts.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab("suite")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary/10 px-3 py-1.5 text-xs font-extrabold text-primary transition hover:bg-primary/20"
          >
            <BookOpen size={14} /> Browse All {visibleSuiteModules.length} Modules
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {[
            { href: "/admin/finance/collections", label: "Day-wise Collections" },
            { href: "/admin/finance/defaulters", label: "Defaulters" },
            { href: "/admin/finance/statements", label: "Student Statements" },
            { href: "/admin/finance/cash-book", label: "Cash Book" },
            { href: "/admin/finance/trial-balance", label: "Trial Balance" },
            { href: "/admin/finance/profit-loss", label: "Profit & Loss" },
            { href: "/admin/finance/vendors", label: "Vendors & Payables" },
            { href: "/admin/finance/branch-accounts", label: "Branch Accounts" },
            { href: "/admin/fee-reports", label: "Fee Reports" },
            { href: "/admin/finance/deleted-bills", label: "Deleted Bills" }
          ]
            .filter((item) => isAdminHrefEnabled(item.href, portalConfig) && isRoleAllowedForPath(item.href, role, rolePermissions))
            .map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-muted/40 px-3 py-1.5 text-xs font-bold text-foreground transition hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
              >
                {item.label}
                <ArrowUpRight size={13} className="opacity-65" />
              </Link>
            ))}
        </div>
      </div>
    </div>
  );

  const renderSuiteTab = () => (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-base font-extrabold text-foreground">All Finance &amp; Accounting Modules</h3>
          <p className="text-xs font-medium text-muted-foreground">
            Every collection desk, due tracker, automated/manual reminder workflow, and accounting statement in one place.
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

  const renderCollectionTab = () => (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
        <h3 className="text-base font-extrabold text-foreground">Fee Collection Desk</h3>
        <p className="mt-1 text-sm text-muted-foreground">Search student, verify concession balance, and collect cash/UPI/card fees.</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link
            href="/admin/payments?collect=1"
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground shadow-sm transition hover:opacity-95"
          >
            <ReceiptIndianRupee size={17} />
            Collect Fee Now
          </Link>
          <Link
            href="/admin/finance/collections"
            className="inline-flex items-center gap-2 rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-bold text-foreground transition hover:bg-muted"
          >
            Day-wise Collections
          </Link>
        </div>
      </div>
      <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
        <h3 className="text-base font-extrabold text-foreground">Billing, Challans &amp; Concessions</h3>
        <p className="mt-1 text-sm text-muted-foreground">Manage fee challans, invoices, installment plans &amp; concession approvals.</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link href="/admin/fee-challans" className="btn-secondary text-xs">Fee Challans</Link>
          <Link href="/admin/finance/invoices" className="btn-secondary text-xs">Invoices</Link>
          <Link href="/admin/finance/installments" className="btn-secondary text-xs">Installments</Link>
          <Link href="/admin/fee-concessions" className="btn-secondary text-xs">Concessions</Link>
        </div>
      </div>
    </div>
  );

  const renderPaymentsTab = () => (
    <FinanceEmptyState
      icon={<CreditCard size={28} />}
      title="Payment History & Registers"
      description="Inspect all fee payments, filter by method/class, or open day-wise cashier totals."
      action={
        <div className="flex flex-wrap justify-center gap-2">
          <Link
            href="/admin/payments"
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground transition hover:opacity-95"
          >
            <ReceiptIndianRupee size={16} /> View Payments
          </Link>
          <Link href="/admin/finance/statements" className="btn-secondary text-sm">
            <Printer size={15} /> Student Statements
          </Link>
        </div>
      }
    />
  );

  const renderDuesTab = () => {
    const classes = data?.duesByClass ?? [];
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold uppercase tracking-wider text-muted-foreground">Class-wise Dues</h3>
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/finance/defaulters" className="btn-secondary text-xs">Fee Defaulters</Link>
            <Link href="/admin/finance/reminders" className="btn-secondary text-xs">Manual Due Reminders</Link>
          </div>
        </div>
        {classes.length === 0 && !loading ? (
          <FinanceEmptyState icon={<Users size={28} />} title="No dues found" description="All students are up to date with fee payments." />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {classes.map((c) => (
              <div
                key={c.className}
                className="rounded-2xl border border-border bg-card p-4 shadow-sm transition-shadow hover:shadow-md"
              >
                <p className="text-sm font-extrabold text-foreground">{formatLabel(c.className)}</p>
                <p className="mt-3 text-2xl font-extrabold tabular-nums text-rose-600 dark:text-rose-400">
                  {formatINR(c.dueAmount)}
                </p>
                <p className="mt-1 text-xs font-medium text-muted-foreground">
                  {c.dueCount} of {c.total} students due
                </p>
                <Link
                  href={`/admin/finance/dues?class=${encodeURIComponent(c.className)}`}
                  className="mt-3 block w-full rounded-xl border border-border bg-muted/40 px-3 py-2 text-center text-xs font-extrabold text-primary transition hover:bg-primary/10"
                >
                  View Details
                </Link>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderExpensesTab = () => (
    <FinanceEmptyState
      icon={<FileText size={28} />}
      title="Expenses, Vendors & Payables"
      description="Track school operating expenses, vendor invoices, payables & receivables."
      action={
        <div className="flex flex-wrap justify-center gap-2">
          <Link
            href="/admin/finance/expenses"
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground transition hover:opacity-95"
          >
            <TrendingDown size={16} /> Manage Expenses
          </Link>
          <Link href="/admin/finance/vendors" className="btn-secondary text-sm">Vendors</Link>
          <Link href="/admin/finance/payables" className="btn-secondary text-sm">Payables</Link>
        </div>
      }
    />
  );

  const renderSettlementsTab = () => (
    <FinanceEmptyState
      icon={<ClipboardList size={28} />}
      title="Daily Collections & Cash Book"
      description="Verify cash, UPI, and bank totals in Day-wise Collections and Cash Book."
      action={
        <div className="flex flex-wrap justify-center gap-2">
          <Link
            href="/admin/finance/collections"
            className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground transition hover:opacity-95"
          >
            Open Day-wise Collections
          </Link>
          <Link href="/admin/finance/cash-book" className="btn-secondary text-sm">Cash Book</Link>
        </div>
      }
    />
  );

  const renderReceiptsTab = () => (
    <FinanceEmptyState
      icon={<Receipt size={28} />}
      title="Receipt Management & Void Audit"
      description="Search, reprint, or request cancellation for fee receipts, or inspect deleted bills."
      action={
        <div className="flex flex-wrap justify-center gap-2">
          <Link
            href="/admin/payments"
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground transition hover:opacity-95"
          >
            <Receipt size={16} /> Manage Receipts
          </Link>
          <Link href="/admin/finance/deleted-bills" className="btn-secondary text-sm">Deleted Bills</Link>
        </div>
      }
    />
  );

  const renderTransfersTab = () => (
    <FinanceEmptyState
      icon={<Banknote size={28} />}
      title="Bank Accounts & Transfers"
      description="Inspect bank statements, UTR entries, and account balances."
      action={
        <div className="flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={() => void loadDashboard(true)}
            className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground transition hover:opacity-95"
          >
            Refresh Transfers
          </button>
          <Link href="/admin/finance/banking" className="btn-secondary text-sm">Bank Book</Link>
        </div>
      }
    />
  );

  const tabContent: Record<string, () => React.ReactNode> = {
    overview: renderOverview,
    suite: renderSuiteTab,
    collection: renderCollectionTab,
    payments: renderPaymentsTab,
    dues: renderDuesTab,
    expenses: renderExpensesTab,
    settlements: renderSettlementsTab,
    receipts: renderReceiptsTab,
    transfers: renderTransfersTab
  };

  return (
    <FinanceShell
      title="Fees & Finance"
      description="Manage fee collections, dues, reminders, accounting books & branch accounts."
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
            title="Refresh dashboard"
            className="grid h-9 w-9 place-items-center rounded-xl border border-border bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
          >
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
          </button>
          <button
            type="button"
            onClick={exportTransactions}
            disabled={!transactions.length}
            aria-label="Export transactions CSV"
            title={transactions.length ? "Export transactions CSV" : "No transactions to export"}
            className="grid h-9 w-9 place-items-center rounded-xl border border-border bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download size={16} />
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
    </FinanceShell>
  );
}
