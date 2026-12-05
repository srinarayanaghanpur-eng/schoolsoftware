"use client";

import { PageHeader } from "@/components/PageHeader";
import { useAcademicYears } from "@/components/AcademicYearContext";
import { useAdminSession } from "@/components/AdminSessionContext";
import { PaginationControls } from "@/components/PaginationControls";
import { ResponsiveTable, type Column } from "@/components/ResponsiveTable";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";
import { CLASS_LABELS, CLASS_SELECTOR_CLASSES } from "@/lib/studentClasses";
import { Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

type Defaulter = {
  id: string;
  studentName: string;
  className: string;
  admissionNumber: string;
  totalDue: number;
  lastPaymentDate: string | null;
  daysOverdue: number;
};

const PAGE_SIZE = 25;

function inr(n: number) {
  return `₹${(n || 0).toLocaleString("en-IN")}`;
}

function fmt(d: string | null) {
  if (!d) return "—";
  try {
    return new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  } catch {
    return d;
  }
}

export default function DefaultersPage() {
  const { dynamicHasPermission } = { dynamicHasPermission: useAdminSession().hasPermission };
  const { selectedYear } = useAcademicYears();
  const [data, setData] = useState<Defaulter[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [error, setError] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);

  const fetchData = async (cls: string) => {
    if (!selectedYear?.id) {
      setData([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ academicYearId: selectedYear.id, pageSize: "200" });
      if (cls) params.set("class", cls);
      const r = await adminApiRequest<{ data: Defaulter[] }>(`/api/admin/finance/defaulters?${params}`);
      setData(r.data || []);
      setHasLoaded(true);
      setPage(0);
    } catch (e) {
      setError(e instanceof AdminApiError ? e.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setData([]);
    setHasLoaded(false);
  }, [selectedYear?.id]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.filter(
      (d) =>
        !q ||
        d.studentName.toLowerCase().includes(q) ||
        d.admissionNumber.toLowerCase().includes(q) ||
        d.className.toLowerCase().includes(q)
    );
  }, [data, search]);

  useEffect(() => {
    setPage(0);
  }, [search]);

  const paged = useMemo(
    () => filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE),
    [filtered, page]
  );

  if (!dynamicHasPermission("fees.view")) {
    return (
      <section className="p-7">
        <div className="card p-5 font-semibold text-[#ed515d]">Access denied.</div>
      </section>
    );
  }

  const columns: Column<Defaulter>[] = [
    {
      key: "studentName",
      header: "Student Name",
      primary: true,
      cell: (d) => <span className="font-semibold text-foreground">{d.studentName}</span>
    },
    {
      key: "className",
      header: "Class",
      cell: (d) => <span className="text-muted-foreground">{CLASS_LABELS[d.className] ?? d.className}</span>
    },
    {
      key: "admissionNumber",
      header: "Admission No",
      cell: (d) => <span className="font-mono text-xs text-muted-foreground">{d.admissionNumber}</span>
    },
    {
      key: "totalDue",
      header: "Total Due",
      align: "right",
      cell: (d) => <span className="font-bold text-[#ed515d]">{inr(d.totalDue)}</span>
    },
    {
      key: "lastPayment",
      header: "Last Payment",
      cell: (d) => <span className="text-muted-foreground">{fmt(d.lastPaymentDate)}</span>
    },
    {
      key: "daysOverdue",
      header: "Overdue",
      align: "right",
      cell: (d) => (
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
            d.daysOverdue > 90
              ? "bg-[#ffebed] text-[#ed515d]"
              : d.daysOverdue > 30
                ? "bg-[#fff4df] text-[#e29813]"
                : "bg-[#e6f8ef] text-[#14a762]"
          }`}
        >
          {d.daysOverdue > 0 ? `${d.daysOverdue}d` : "—"}
        </span>
      )
    },
    {
      key: "action",
      header: "",
      hideLabelOnCard: true,
      align: "right",
      cell: (d) => (
        <Link
          href={`/admin/payments?studentId=${encodeURIComponent(d.id)}&collect=1`}
          className="inline-flex items-center rounded-lg bg-[#e9f8f0] px-2.5 py-1 text-xs font-bold text-[#0d8f5b] hover:bg-[#d7f3e4]"
        >
          Collect
        </Link>
      )
    }
  ];

  return (
    <>
      <PageHeader
        title="Defaulters List"
        description="Students with outstanding fee dues."
        action={
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/finance/dues" className="btn-secondary text-xs">
              Dues &amp; Due Slips
            </Link>
            <Link href="/admin/finance/reminders" className="btn-primary text-xs">
              Send Reminders
            </Link>
          </div>
        }
      />
      <section className="space-y-5 p-4 md:p-7">
        {!selectedYear?.id && (
          <div className="card p-5 text-sm font-semibold text-muted-foreground">
            Select an academic year to load defaulters.
          </div>
        )}
        {error && (
          <div className="card border-l-4 border-l-[#ed515d] p-4 text-sm font-semibold text-[#ed515d]">{error}</div>
        )}

        <div className="card flex flex-wrap items-center gap-3 p-4">
          <div className="relative min-w-[220px] flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              className="field pl-9"
              placeholder="Search student or admission no..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <label className="flex items-center gap-2 text-sm font-semibold text-foreground">
            Class
            <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className="field w-36">
              <option value="">All Classes</option>
              {CLASS_SELECTOR_CLASSES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={loading || !selectedYear?.id}
            onClick={() => void fetchData(classFilter)}
            className="btn-primary text-xs"
          >
            {loading ? "Loading…" : hasLoaded ? "Reload Defaulters" : "Load Defaulters"}
          </button>
          <span className="text-sm font-medium text-muted-foreground">
            {filtered.length} student{filtered.length !== 1 ? "s" : ""}
          </span>
        </div>

        {loading ? (
          <div className="card p-8 text-center text-sm font-medium text-muted-foreground">Loading…</div>
        ) : !hasLoaded ? (
          <div className="card p-8 text-center text-sm font-medium text-muted-foreground">
            Choose optional class filter above and click <b>Load Defaulters</b> to query pending student balances.
          </div>
        ) : (
          <ResponsiveTable
            columns={columns}
            rows={paged}
            rowKey={(d) => d.id}
            empty={<span className="text-sm font-medium text-muted-foreground">No defaulters found</span>}
            cardFooter={(d) => (
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Last paid: {fmt(d.lastPaymentDate)}</span>
                <Link
                  href={`/admin/payments?studentId=${encodeURIComponent(d.id)}&collect=1`}
                  className="rounded-lg bg-[#e9f8f0] px-2.5 py-1 font-bold text-[#0d8f5b]"
                >
                  Collect Fee
                </Link>
              </div>
            )}
          />
        )}

        {filtered.length > PAGE_SIZE && (
          <PaginationControls
            page={page}
            pageSize={PAGE_SIZE}
            itemCount={paged.length}
            totalItems={filtered.length}
            hasPrevious={page > 0}
            hasNext={(page + 1) * PAGE_SIZE < filtered.length}
            onPrevious={() => setPage((p) => Math.max(0, p - 1))}
            onNext={() => setPage((p) => p + 1)}
          />
        )}
      </section>
    </>
  );
}
