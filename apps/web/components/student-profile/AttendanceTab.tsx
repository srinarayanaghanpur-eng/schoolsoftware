"use client";

import { useAcademicYears } from "@/components/AcademicYearContext";
import { adminApiRequest } from "@/lib/adminApiClient";
import { formatDateForDisplay } from "@/components/DateRangeFilter";
import { STUDENT_ATTENDANCE_LABELS, type StudentAttendanceStatus } from "@/lib/studentAttendance";
import { CalendarCheck, CalendarDays, ClipboardCheck, Percent } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

type AttendanceRow = {
  id: string;
  date: string;
  status: StudentAttendanceStatus;
  remark?: string;
  markedByName?: string;
};

type AttendanceSummary = {
  total: number;
  marked: number;
  present: number;
  absent: number;
  late: number;
  halfDay: number;
  leave: number;
};

const STATUS_BADGE: Record<StudentAttendanceStatus, string> = {
  present: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300",
  absent: "bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300",
  late: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
  half_day: "bg-sky-100 text-sky-700 dark:bg-sky-900/30 dark:text-sky-300",
  leave: "bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300",
  holiday: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
};

export function AttendanceTab({ student }: { student: Record<string, unknown> }) {
  const { selectedYear } = useAcademicYears();
  const studentId = String(student.id || "");
  const studentName = String(student.studentName || "this student");

  const [records, setRecords] = useState<AttendanceRow[]>([]);
  const [summary, setSummary] = useState<AttendanceSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!studentId) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ studentId, limit: "90" });
    if (selectedYear?.id) params.set("academicYearId", selectedYear.id);

    adminApiRequest<{ ok: true; records: AttendanceRow[]; summary: AttendanceSummary }>(
      `/api/admin/student-attendance?${params}`
    )
      .then((res) => {
        if (!active) return;
        setRecords(res.records ?? []);
        setSummary(res.summary ?? null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load student attendance.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [studentId, selectedYear?.id]);

  const totalMarked = records.length;
  const presentEquivalent = summary
    ? summary.present + summary.late + summary.halfDay * 0.5
    : 0;
  const attendancePct = totalMarked > 0 ? Math.round((presentEquivalent / totalMarked) * 100) : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
        <div>
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary/10 text-primary">
              <CalendarCheck size={16} />
            </span>
            <h2 className="text-lg font-extrabold text-foreground">Attendance</h2>
          </div>
          <p className="mt-1 text-sm font-medium text-muted-foreground">
            Daily attendance register records for {studentName}
          </p>
        </div>
        <Link href="/admin/student-attendance" className="btn-secondary self-start text-xs">
          <ClipboardCheck size={14} /> Open Attendance Register
        </Link>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          {error}
        </div>
      )}

      <div className="stagger grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="profile-stat card p-5">
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-muted-foreground">Marked Days</p>
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-primary/10 text-primary">
              <CalendarDays size={17} />
            </div>
          </div>
          <p className="mt-4 text-2xl font-extrabold text-foreground">{loading ? "…" : totalMarked}</p>
          <p className="mt-1 text-xs font-medium text-muted-foreground">Recent 90-day register entries</p>
        </div>
        <div className="profile-stat card p-5">
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-muted-foreground">Present / Late</p>
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
              <CalendarCheck size={17} />
            </div>
          </div>
          <p className="mt-4 text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
            {loading ? "…" : (summary?.present ?? 0) + (summary?.late ?? 0)}
          </p>
          <p className="mt-1 text-xs font-medium text-muted-foreground">
            {summary ? `${summary.absent} absent · ${summary.leave} leave` : "From student attendance register"}
          </p>
        </div>
        <div className="profile-stat card p-5">
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-muted-foreground">Attendance %</p>
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">
              <Percent size={17} />
            </div>
          </div>
          <p className="mt-4 text-2xl font-extrabold text-primary">
            {loading ? "…" : attendancePct !== null ? `${attendancePct}%` : "—"}
          </p>
          <p className="mt-1 text-xs font-medium text-muted-foreground">Weighted across marked sessions</p>
        </div>
      </div>

      {loading ? (
        <div className="card p-8 text-center text-sm font-medium text-muted-foreground">Loading attendance records…</div>
      ) : records.length === 0 ? (
        <div className="card p-8 text-center">
          <p className="text-sm font-bold text-foreground">No attendance marked yet for {studentName}</p>
          <p className="mx-auto mt-1 max-w-md text-xs font-medium text-muted-foreground">
            Records appear here once attendance is marked in the Student Attendance Register for this student&apos;s class.
          </p>
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[460px] text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs font-bold uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Remarks</th>
              </tr>
            </thead>
            <tbody>
              {records.map((rec) => (
                <tr key={rec.id} className="border-b border-border/60 last:border-b-0">
                  <td className="px-4 py-3 font-semibold text-foreground">{formatDateForDisplay(rec.date) || rec.date}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${STATUS_BADGE[rec.status] || "bg-muted text-muted-foreground"}`}>
                      {STUDENT_ATTENDANCE_LABELS[rec.status] || rec.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{rec.remark || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
