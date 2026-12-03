"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Fingerprint,
  Info,
  RefreshCw,
  Search,
  Users
} from "lucide-react";
import { ResponsiveTable, type Column } from "@/components/ResponsiveTable";
import { PaginationControls } from "@/components/PaginationControls";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";
import type { BiometricLogSummary, EnrichedBiometricLog } from "@/lib/biometricLogHelpers";

type LogsResponse = {
  ok: boolean;
  logs?: EnrichedBiometricLog[];
  summary?: BiometricLogSummary;
  syncEndpoint?: string;
};

const PAGE_SIZE = 25;

const EMPTY_SUMMARY: BiometricLogSummary = {
  total: 0,
  mapped: 0,
  unmapped: 0,
  processed: 0,
  pending: 0,
  teachersCount: 0,
  driversCount: 0,
  supportCount: 0,
  unmappedIds: []
};

function formatPunchTime(value: string): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
}

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

function categoryBadge(category: EnrichedBiometricLog["staffCategory"]) {
  if (category === "teacher") return { label: "Teacher", cls: "bg-indigo-50 text-indigo-700" };
  if (category === "driver") return { label: "Driver", cls: "bg-amber-100 text-amber-800" };
  if (category === "support") return { label: "Office & Support", cls: "bg-emerald-50 text-emerald-700" };
  return { label: "Unmapped Bio ID", cls: "bg-rose-100 text-rose-700" };
}

function punchBadgeCls(punchType: EnrichedBiometricLog["punchType"]): string {
  if (punchType === "CHECK-IN") return "bg-emerald-100 text-emerald-800";
  if (punchType === "CHECK-OUT") return "bg-amber-100 text-amber-800";
  return "bg-slate-100 text-slate-700";
}

export function BiometricLogsPanel() {
  const [logs, setLogs] = useState<EnrichedBiometricLog[]>([]);
  const [summary, setSummary] = useState<BiometricLogSummary>(EMPTY_SUMMARY);
  const [syncEndpoint, setSyncEndpoint] = useState("/api/biometric/log");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showBridgeInfo, setShowBridgeInfo] = useState(false);

  const [categoryFilter, setCategoryFilter] = useState<"all" | "teacher" | "driver" | "support" | "unmapped">("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "processed" | "pending">("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await adminApiRequest<LogsResponse>("/api/admin/biometric/logs?limit=350");
      setLogs(Array.isArray(res.logs) ? res.logs : []);
      setSummary(res.summary ?? EMPTY_SUMMARY);
      if (res.syncEndpoint) setSyncEndpoint(res.syncEndpoint);
    } catch (err) {
      setError(err instanceof AdminApiError ? err.message : "Unable to load biometric logs.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const filteredLogs = useMemo(() => {
    const query = search.trim().toLowerCase();
    return logs.filter((log) => {
      if (categoryFilter !== "all" && log.staffCategory !== categoryFilter) return false;
      if (statusFilter === "processed" && !log.processed) return false;
      if (statusFilter === "pending" && log.processed) return false;
      if (fromDate && (!log.punchDate || log.punchDate < fromDate)) return false;
      if (toDate && (!log.punchDate || log.punchDate > toDate)) return false;
      if (!query) return true;
      const haystack = [
        log.biometricUserId,
        log.matchedStaffName,
        log.staffName,
        log.deviceSerial,
        log.designation,
        log.verificationMethod,
        log.punchType
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [logs, categoryFilter, statusFilter, fromDate, toDate, search]);

  useEffect(() => {
    setPage(0);
  }, [categoryFilter, statusFilter, fromDate, toDate, search]);

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pagedLogs = useMemo(
    () => filteredLogs.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE),
    [filteredLogs, safePage]
  );

  function exportCsv() {
    const header = ["Device Serial", "Bio User ID", "Staff Name", "Category", "Punch Time", "Verify Mode", "Punch Type", "Status"];
    const lines = [
      header.map(escapeCsvCell).join(","),
      ...filteredLogs.map((log) =>
        [
          log.deviceSerial || "—",
          log.biometricUserId || "—",
          log.matchedStaffName || log.staffName || "Unmapped Staff",
          categoryBadge(log.staffCategory).label,
          formatPunchTime(log.punchTime || log.createdAt),
          log.verificationMethod || "biometric",
          log.punchType,
          log.processed ? "Processed" : "Pending"
        ]
          .map(escapeCsvCell)
          .join(",")
      )
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `essl-biometric-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const columns = useMemo<Column<EnrichedBiometricLog>[]>(
    () => [
      {
        key: "staff",
        header: "Staff & Category",
        primary: true,
        cell: (log) => {
          const badge = categoryBadge(log.staffCategory);
          return (
            <div className="space-y-1">
              <p className="font-bold text-[#1f2440]">
                {log.matchedStaffName || log.staffName || "Unmapped Staff"}
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ${badge.cls}`}>
                  {badge.label}
                </span>
                {log.designation && <span className="text-xs text-[#6f789b]">{log.designation}</span>}
              </div>
            </div>
          );
        }
      },
      {
        key: "device",
        header: "Bio ID & Device",
        cell: (log) => (
          <div className="space-y-0.5 text-xs">
            <p className="font-bold text-[#303247]">Bio ID: {log.biometricUserId || "—"}</p>
            <p className="text-[#7d86a8]">Device: {log.deviceSerial || "Default Device"}</p>
          </div>
        )
      },
      {
        key: "time",
        header: "Punch Time",
        cell: (log) => (
          <span className="text-xs font-semibold text-[#303247]">
            {formatPunchTime(log.punchTime || log.createdAt)}
          </span>
        )
      },
      {
        key: "type",
        header: "Punch & Mode",
        cell: (log) => (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ${punchBadgeCls(log.punchType)}`}>
              {log.punchType}
            </span>
            <span className="rounded-full bg-[#f4f6fb] px-2 py-0.5 text-[11px] font-semibold uppercase text-[#5b6488]">
              {log.verificationMethod || "fingerprint"}
            </span>
          </div>
        )
      },
      {
        key: "processed",
        header: "Attendance Sync",
        cell: (log) =>
          log.processed ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
              <CheckCircle2 size={13} /> Processed
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800">
              <Clock size={13} /> Pending
            </span>
          )
      }
    ],
    []
  );

  return (
    <div className="space-y-5">
      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
          {error}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card p-4">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#7d86a8]">
            <span>Recent Punches</span>
            <Fingerprint size={16} className="text-indigo-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-[#1f2440]">{summary.total}</p>
          <p className="mt-0.5 text-xs text-[#6f789b]">
            {summary.processed} processed · {summary.pending} pending
          </p>
        </div>

        <div className="card p-4">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#7d86a8]">
            <span>Multi-Role Staff Matches</span>
            <Users size={16} className="text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-[#1f2440]">{summary.mapped}</p>
          <p className="mt-0.5 text-xs text-[#6f789b]">
            T: {summary.teachersCount} · D: {summary.driversCount} · Office: {summary.supportCount}
          </p>
        </div>

        <div className="card p-4">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#7d86a8]">
            <span>Unmapped Punch IDs</span>
            <AlertTriangle size={16} className={summary.unmapped > 0 ? "text-rose-600" : "text-slate-400"} />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-[#1f2440]">{summary.unmapped}</p>
          <p className="mt-0.5 text-xs text-[#6f789b]">
            {summary.unmappedIds.length} unique Bio IDs missing link
          </p>
        </div>

        <div className="card flex flex-col justify-between p-4">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#7d86a8]">
            <span>eSSL Bridge Actions</span>
            <Info size={16} className="text-[#5b6488]" />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void loadLogs()}
              disabled={loading}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-bold text-white disabled:opacity-60"
            >
              <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Refresh Logs
            </button>
            <button
              type="button"
              onClick={() => setShowBridgeInfo((prev) => !prev)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#dfe3f1] bg-white px-3 text-xs font-bold text-[#303247] hover:bg-[#f6f7fc]"
            >
              {showBridgeInfo ? "Hide Sync Info" : "eSSL Sync Guide"}
            </button>
          </div>
        </div>
      </div>

      {summary.unmappedIds.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="font-bold">Unmapped eSSL Biometric IDs detected ({summary.unmappedIds.length})</p>
              <p className="mt-0.5 text-xs text-amber-900">
                Bio IDs: <span className="font-mono font-bold">{summary.unmappedIds.join(", ")}</span> — assign `biometricUserId` to the matching teacher, driver, or office staff profile so punches count toward attendance &amp; salary payroll.
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              <Link href="/admin/teachers" className="rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-amber-900 shadow-sm hover:bg-amber-100">
                Assign in Teachers
              </Link>
              <Link href="/admin/transport/drivers" className="rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-amber-900 shadow-sm hover:bg-amber-100">
                Assign in Drivers
              </Link>
            </div>
          </div>
        </div>
      )}

      {showBridgeInfo && (
        <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4 text-xs text-[#2b304d]">
          <p className="text-sm font-bold text-[#1f2440]">eSSL Biometric Machine &amp; Desktop Bridge Setup</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>
              Webhook endpoint: <code className="rounded bg-white px-1.5 py-0.5 font-mono font-bold">{syncEndpoint}</code> (authenticated server-to-server via <code className="rounded bg-white px-1.5 py-0.5 font-mono font-bold">x-biometric-secret</code> header).
            </li>
            <li>
              Secrets are stored exclusively on the server/desktop bridge environment and are never exposed to the browser.
            </li>
            <li>
              Matched punches across Teachers, Drivers, and Office/Support Staff automatically feed Staff Attendance and Salary Payroll calculations.
            </li>
          </ul>
        </div>
      )}

      <div className="card space-y-4 p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-2">
            {([
              { id: "all", label: `All (${summary.total})` },
              { id: "teacher", label: `Teachers (${summary.teachersCount})` },
              { id: "driver", label: `Drivers (${summary.driversCount})` },
              { id: "support", label: `Office & Support (${summary.supportCount})` },
              { id: "unmapped", label: `Unmapped (${summary.unmapped})` }
            ] as const).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setCategoryFilter(item.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  categoryFilter === item.id
                    ? "bg-primary text-white shadow-sm"
                    : "border border-[#dfe3f1] bg-white text-[#4b5375] hover:bg-[#f6f7fc]"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={exportCsv}
            disabled={filteredLogs.length === 0}
            className="inline-flex h-9 items-center gap-1.5 self-start rounded-xl border border-[#dfe3f1] bg-white px-3 text-xs font-bold text-[#303247] hover:bg-[#f6f7fc] disabled:opacity-50"
          >
            <Download size={14} /> Export CSV ({filteredLogs.length})
          </button>
        </div>

        <div className="grid gap-3 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#8c94b4]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search staff name, Bio ID, device serial, check-in/out..."
              className="input h-10 w-full pl-9 text-sm"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "all" | "processed" | "pending")}
            className="input h-10 text-sm font-semibold"
            aria-label="Filter punches by attendance sync status"
          >
            <option value="all">All Sync Status</option>
            <option value="processed">Processed Only</option>
            <option value="pending">Pending Only</option>
          </select>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              aria-label="From date"
              className="input h-10 text-xs"
            />
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              aria-label="To date"
              className="input h-10 text-xs"
            />
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm font-semibold text-[#7d86a8]">Loading eSSL biometric logs...</div>
        ) : (
          <>
            <ResponsiveTable
              columns={columns}
              rows={pagedLogs}
              rowKey={(log) => log.id || `${log.deviceSerial}-${log.biometricUserId}-${log.punchTime}`}
              empty="No biometric punches match the current filters."
            />
            {filteredLogs.length > 0 && (
              <PaginationControls
                page={safePage}
                pageSize={PAGE_SIZE}
                itemCount={pagedLogs.length}
                totalItems={filteredLogs.length}
                itemLabel="biometric punches"
                hasPrevious={safePage > 0}
                hasNext={safePage + 1 < totalPages}
                onPrevious={() => setPage((prev) => Math.max(0, prev - 1))}
                onNext={() => setPage((prev) => Math.min(totalPages - 1, prev + 1))}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}
