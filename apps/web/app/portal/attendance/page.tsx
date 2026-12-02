"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarDays, CheckCircle2, Clock, RefreshCw, XCircle } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/PageHeader";
import { usePortalChild } from "@/components/PortalChildContext";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";

type AttendanceRow = {
  id: string;
  date: string;
  status: string;
  checkIn?: string;
  checkOut?: string;
};

type AttendanceResponse = {
  ok: boolean;
  student: { id: string; name: string; className: string; section: string };
  summary: { present: number; absent: number; late: number; total: number; percentage: number };
  attendance: AttendanceRow[];
};

function currentMonthValue() {
  return new Date().toISOString().slice(0, 7);
}

const STATUS_BADGE: Record<string, string> = {
  present: "bg-[#e6f8ef] text-[#0f8d52] dark:bg-emerald-950/50 dark:text-emerald-300",
  absent: "bg-[#ffebed] text-[#c83f4d] dark:bg-red-950/50 dark:text-red-300",
  late: "bg-[#fff4df] text-[#b8791a] dark:bg-amber-950/50 dark:text-amber-300",
  half_day: "bg-[#eef3ff] text-[#3d64c4] dark:bg-blue-950/50 dark:text-blue-300",
  leave: "bg-muted text-muted-foreground"
};

function AttendanceView() {
  const { selectedChildId, selectedChild, children, switchChild } = usePortalChild();
  const [month, setMonth] = useState(currentMonthValue);
  const [data, setData] = useState<AttendanceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!selectedChildId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await adminApiRequest<AttendanceResponse>(
        `/api/portal/attendance?studentId=${encodeURIComponent(selectedChildId)}&month=${encodeURIComponent(month)}`
      );
      setData(res);
    } catch (err) {
      setData(null);
      setError(err instanceof AdminApiError ? err.message : "Could not load attendance records.");
    } finally {
      setLoading(false);
    }
  }, [month, selectedChildId]);

  useEffect(() => {
    void load();
  }, [load]);

  const summary = data?.summary ?? { present: 0, absent: 0, late: 0, total: 0, percentage: 0 };
  const rows = data?.attendance ?? [];

  return (
    <>
      <PageHeader
        title="Attendance"
        description={selectedChild ? `${selectedChild.name} · Class ${selectedChild.className}` : "Daily attendance summary"}
      />

      <div className="space-y-4 p-4 md:p-7">
        <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-wrap items-center gap-3">
            {children.length > 1 && (
              <select
                className="field !w-auto"
                value={selectedChildId}
                onChange={(e) => switchChild(e.target.value)}
                aria-label="Select student"
              >
                {children.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.className})
                  </option>
                ))}
              </select>
            )}
            <label className="inline-flex items-center gap-2 text-xs font-bold text-muted-foreground">
              <CalendarDays size={15} />
              <span>Month</span>
              <input
                type="month"
                className="field !w-auto !py-1.5"
                value={month}
                onChange={(e) => setMonth(e.target.value || currentMonthValue())}
              />
            </label>
          </div>
          <button type="button" className="btn-secondary !py-1.5 text-xs" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        </div>

        {error && (
          <div className="card flex flex-wrap items-center justify-between gap-3 border-l-4 border-l-destructive p-4 text-sm font-semibold text-destructive">
            <span>{error}</span>
            <button type="button" className="btn-secondary !py-1.5 text-xs" onClick={() => void load()}>
              Retry
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <div className="card p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Attendance %</p>
            <p className="mt-1 text-2xl font-extrabold text-foreground">{summary.percentage}%</p>
            <p className="mt-1 text-xs font-medium text-muted-foreground">{summary.total} recorded days</p>
          </div>
          <div className="card p-4">
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
              <CheckCircle2 size={14} className="text-[#0f8d52]" /> Present
            </p>
            <p className="mt-1 text-2xl font-extrabold text-foreground">{summary.present}</p>
          </div>
          <div className="card p-4">
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
              <Clock size={14} className="text-[#b8791a]" /> Late
            </p>
            <p className="mt-1 text-2xl font-extrabold text-foreground">{summary.late}</p>
          </div>
          <div className="card p-4">
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
              <XCircle size={14} className="text-[#c83f4d]" /> Absent
            </p>
            <p className="mt-1 text-2xl font-extrabold text-foreground">{summary.absent}</p>
          </div>
        </div>

        <div className="card overflow-hidden">
          {loading ? (
            <div className="p-8 text-center text-sm font-semibold text-muted-foreground">Loading attendance records…</div>
          ) : rows.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-base font-extrabold text-foreground">No attendance marked for {month}</p>
              <p className="mt-1 text-sm font-medium text-muted-foreground">
                Daily attendance records will appear here once marked by your child&apos;s class teacher or school office.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-muted">
                  <tr>
                    <th className="px-4 py-3 text-xs font-bold uppercase text-muted-foreground">Date</th>
                    <th className="px-4 py-3 text-xs font-bold uppercase text-muted-foreground">Status</th>
                    <th className="px-4 py-3 text-xs font-bold uppercase text-muted-foreground">Check-in</th>
                    <th className="px-4 py-3 text-xs font-bold uppercase text-muted-foreground">Check-out</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id} className="border-b border-border last:border-b-0">
                      <td className="px-4 py-3 font-bold text-foreground">{row.date}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-extrabold capitalize ${STATUS_BADGE[row.status] ?? "bg-muted text-muted-foreground"}`}>
                          {String(row.status || "unknown").replace("_", " ")}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-muted-foreground">{row.checkIn || "--"}</td>
                      <td className="px-4 py-3 text-xs font-medium text-muted-foreground">{row.checkOut || "--"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

export default function PortalAttendancePage() {
  return (
    <AppShell>
      <AttendanceView />
    </AppShell>
  );
}
