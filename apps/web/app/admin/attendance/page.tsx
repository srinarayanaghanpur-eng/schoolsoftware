"use client";

import { PageHeader } from "@/components/PageHeader";
import { useAdminSession } from "@/components/AdminSessionContext";
import { useAcademicYears } from "@/components/AcademicYearContext";
import { usePopup } from "@/components/CenterPopup";
import RowContextMenu, { type ContextMenuItem } from "@/components/RowContextMenu";
import { DateRangeFilter, formatDateForDisplay } from "@/components/DateRangeFilter";
import { StatusBadge } from "@/components/StatusBadge";
import { auth, storage } from "@sri-narayana/shared/firebase/client";
import { getDownloadURL, ref } from "firebase/storage";
import {
  createAttendanceDocumentId,
  isHolidayActive,
  type AttendanceEditAudit,
  type AttendanceRecord,
  type AttendanceStatus,
  type Holiday,
  type Teacher
} from "@sri-narayana/shared";
import Link from "next/link";
import { adminApiRequest } from "@/lib/adminApiClient";
import { formatAuditActorLabel, fromLocalDatetimeInput, toLocalDateKey, toLocalDatetimeInput } from "@/lib/dateKeyUtils";
import { CalendarOff, ClipboardList, ChevronDown, Eye, Fingerprint, Pencil, Save, Search, Smartphone, Trash2, X } from "lucide-react";
import type { FormEvent } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type AttendancePayload = {
  records: AttendanceRecord[];
  teachers: Teacher[];
  audits: AttendanceEditAudit[];
  pageSize?: number;
  nextCursor?: string | null;
  hasMore?: boolean;
};

type EditForm = {
  attendanceId: string;
  teacherId: string;
  date: string;
  status: AttendanceStatus;
  checkInTime: string;
  checkOutTime: string;
  lateMinutes: string;
  remarks: string;
  reason: string;
  selfieStoragePath?: string;
  accuracyFlagged?: boolean;
};

const statuses: AttendanceStatus[] = ["present", "late", "cl", "holiday", "absent", "not_marked"];

function toDatetimeLocal(value?: string) {
  return toLocalDatetimeInput(value);
}

function fromDatetimeLocal(value: string) {
  return fromLocalDatetimeInput(value);
}

function createEditForm(record: AttendanceRecord): EditForm {
  return {
    attendanceId: createAttendanceDocumentId(record.teacherId, record.date),
    teacherId: record.teacherId,
    date: record.date,
    status: record.status,
    checkInTime: toDatetimeLocal(record.checkInTime),
    checkOutTime: toDatetimeLocal(record.checkOutTime),
    lateMinutes: String(record.lateMinutes ?? 0),
    remarks: record.remarks ?? "",
    reason: "",
    selfieStoragePath: record.selfieStoragePath,
    accuracyFlagged: record.accuracyFlagged
  };
}

function AttendanceSelfie({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setUrl(null);
    setFailed(false);
    getDownloadURL(ref(storage, path))
      .then((value) => {
        if (!cancelled) setUrl(value);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [path]);

  if (failed) {
    return <p className="text-sm font-medium text-stone-500">Selfie could not be loaded.</p>;
  }
  if (!url) {
    return <p className="text-sm font-medium text-stone-500">Loading selfie…</p>;
  }
  return (
    <img
      src={url}
      alt="Attendance selfie"
      className="max-h-72 rounded-xl border border-stone-200 object-cover"
    />
  );
}

export default function AttendancePage() {
  const { selectedYear } = useAcademicYears();
  const { hasPermission } = useAdminSession();
  // Accountant + principal see attendance but can never edit it (they lack
  // attendance.edit; the API also rejects them server-side).
  const canEditAttendance = hasPermission("attendance.edit");
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [audits, setAudits] = useState<AttendanceEditAudit[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [teacherFilter, setTeacherFilter] = useState("all");
  const [fromDate, setFromDate] = useState(() => {
    // Default to a recent window — full history stays available via filters.
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return toLocalDateKey(d);
  });
  const [toDate, setToDate] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [editing, setEditing] = useState<EditForm | null>(null);
  const popup = usePopup();
  // Right-click menu on attendance records.
  const [rowMenu, setRowMenu] = useState<{ x: number; y: number; items: ContextMenuItem[] } | null>(null);

  const rowMenuFor = (record: AttendanceRecord): ContextMenuItem[] => {
    const items: ContextMenuItem[] = [];
    items.push({ label: "View details", icon: <Eye size={15} />, onSelect: () => void setEditing(createEditForm(record)) });
    items.push({ label: "Edit", icon: <Pencil size={15} />, disabled: !canEditAttendance || loading, onSelect: () => void setEditing(createEditForm(record)) });
    if (canEditAttendance) {
      items.push({ label: "Delete", icon: <Trash2 size={15} />, danger: true, disabled: loading, onSelect: () => void deleteAttendance(record) });
    }
    return items;
  };
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cursorRef = useRef<string | null>(null);
  const hasMoreRef = useRef(false);
  const fetchIdRef = useRef(0);
  const [allTeachers, setAllTeachers] = useState<Teacher[]>([]);
  const [faceKioskEnabled, setFaceKioskEnabled] = useState(false);

  useEffect(() => {
    let active = true;
    adminApiRequest<{ settings?: { enabled?: boolean } }>("/api/settings/face-attendance")
      .then((res) => {
        if (active && typeof res?.settings?.enabled === "boolean") {
          setFaceKioskEnabled(res.settings.enabled);
        }
      })
      .catch(() => {
        // Non-blocking status check for quick kiosk link.
      });
    return () => {
      active = false;
    };
  }, []);

  const todayStr = useMemo(() => toLocalDateKey(new Date()), []);

  const managementHolidayByDate = useMemo(
    () =>
      new Map(
        holidays
          .filter((holiday) => holiday.type === "management_declared" && isHolidayActive(holiday))
          .map((holiday) => [holiday.date.slice(0, 10), holiday])
      ),
    [holidays]
  );

  const todayHoliday = managementHolidayByDate.get(todayStr) ?? null;

  // Stable serialised filter key to detect changes and trigger refetch
  const filterKey = JSON.stringify({
    academicYearId: selectedYear?.id,
    teacherId: teacherFilter,
    status: statusFilter,
    fromDate,
    toDate
  });

  const selectedTeacherName = useMemo(
    () => (teacherFilter !== "all" ? (allTeachers.find((t) => t.id === teacherFilter)?.fullName ?? teacherFilter) : null),
    [allTeachers, teacherFilter]
  );

  const apiRequest = async <T,>(path: string, init?: RequestInit): Promise<T> => {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error("Please sign in as admin again.");
    const response = await fetch(path, {
      ...init,
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${token}`,
        ...(init?.headers ?? {})
      }
    });
    const result = await response.json();
    if (!response.ok || result.ok === false) throw new Error(result.error ?? "Request failed");
    return result;
  };

  // Load all teachers list once (for the teacher dropdown and filter chip)
  useEffect(() => {
    let cancelled = false;
    apiRequest<{ teachers: Teacher[] }>("/api/admin/teachers?pageSize=500")
      .then((res) => { if (!cancelled) setAllTeachers(res.teachers ?? []); })
      .catch(() => {});
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Build URL search params from current filters (excludes cursor for fresh requests)
  const buildUrl = useCallback((cursor?: string | null) => {
    if (!selectedYear?.id) return null;
    const params = new URLSearchParams();
    params.set("academicYearId", selectedYear.id);
    params.set("pageSize", "50");
    if (teacherFilter !== "all") params.set("teacherId", teacherFilter);
    if (statusFilter !== "all") params.set("status", statusFilter);
    if (fromDate) params.set("dateFrom", fromDate);
    if (toDate) params.set("dateTo", toDate);
    if (cursor) params.set("cursor", cursor);
    return params;
  }, [selectedYear?.id, teacherFilter, statusFilter, fromDate, toDate]);

  // Fetch first page — resets pagination
  const loadAttendance = useCallback(async () => {
    const params = buildUrl();
    if (!params) {
      setRecords([]);
      setTeachers([]);
      setAudits([]);
      return;
    }
    const fetchId = ++fetchIdRef.current;
    setLoading(true);
    setError(null);
    setRecords([]);
    cursorRef.current = null;
    hasMoreRef.current = false;
    try {
      const [result, holidayResult] = await Promise.all([
        apiRequest<AttendancePayload>(`/api/admin/attendance?${params}`),
        apiRequest<{ holidays: Holiday[] }>("/api/admin/holidays").catch(() => ({ holidays: [] as Holiday[] }))
      ]);
      if (fetchId !== fetchIdRef.current) return;
      setRecords(result.records);
      setTeachers(result.teachers);
      setAudits(result.audits);
      setHolidays(holidayResult.holidays);
      cursorRef.current = result.nextCursor ?? null;
      hasMoreRef.current = Boolean(result.hasMore);
    } catch (err) {
      if (fetchId !== fetchIdRef.current) return;
      setError(err instanceof Error ? err.message : "Unable to load attendance");
    } finally {
      if (fetchId === fetchIdRef.current) setLoading(false);
    }
  }, [buildUrl]);

  // Fetch next page — appends to existing records. Holidays/audits were loaded
  // with the first page and don't change per page, so only records are fetched.
  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMoreRef.current) return;
    const params = buildUrl(cursorRef.current);
    if (!params) return;
    const fetchId = ++fetchIdRef.current;
    setLoadingMore(true);
    try {
      const result = await apiRequest<AttendancePayload>(`/api/admin/attendance?${params}`);
      if (fetchId !== fetchIdRef.current) return;
      setRecords((prev) => [...prev, ...result.records]);
      setTeachers((prev) => {
        const existing = new Map(prev.map((t) => [t.id, t]));
        for (const t of result.teachers) existing.set(t.id, t);
        return [...existing.values()];
      });
      cursorRef.current = result.nextCursor ?? null;
      hasMoreRef.current = Boolean(result.hasMore);
    } catch (err) {
      if (fetchId !== fetchIdRef.current) return;
    } finally {
      if (fetchId === fetchIdRef.current) setLoadingMore(false);
    }
  }, [buildUrl, loadingMore]);

  // Refetch on filter changes
  useEffect(() => {
    void loadAttendance();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey]);

  // Search is purely frontend on already-filtered records
  const searchedRecords = useMemo(() => {
    if (!searchQuery) return records;
    return records.filter((record) => {
      const teacher = teachers.find((t) => t.id === record.teacherId);
      return (
        record.date.toLowerCase().includes(searchQuery.toLowerCase()) ||
        record.teacherId.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (teacher?.fullName?.toLowerCase().includes(searchQuery.toLowerCase()) ?? false) ||
        (teacher?.subject?.toLowerCase().includes(searchQuery.toLowerCase()) ?? false) ||
        record.status.toLowerCase().includes(searchQuery.toLowerCase())
      );
    });
  }, [records, teachers, searchQuery]);

  const submitEdit = async (event: FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    setLoading(true);
    setError(null);
    setMessage(null);
    const payload = {
      ...editing,
      checkInTime: fromDatetimeLocal(editing.checkInTime),
      checkOutTime: fromDatetimeLocal(editing.checkOutTime),
      lateMinutes: Number(editing.lateMinutes || 0)
    };

    try {
      const result = await apiRequest<{ message?: string }>("/api/admin/attendance", {
        method: "PATCH",
        body: JSON.stringify(payload)
      });
      setEditing(null);
      setMessage(result.message ?? "Attendance updated.");
      await loadAttendance();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update attendance");
    } finally {
      setLoading(false);
    }
  };

  const emptyMessage = teacherFilter !== "all"
    ? "No attendance record found for this teacher in the selected date range."
    : "No attendance records found.";

  const deleteAttendance = async (record: AttendanceRecord) => {
    const teacher = teachers.find((t) => t.id === record.teacherId);
    const ok = await popup.confirm(
      "Delete attendance record?",
      `${teacher?.fullName ?? record.teacherId} · ${record.date} — this cannot be undone.`,
      { okLabel: "Delete", danger: true }
    );
    if (!ok) return;
    setLoading(true);
    setError(null);
    setMessage(null);
    try {
      const result = await apiRequest<{ message?: string }>("/api/admin/attendance", {
        method: "DELETE",
        body: JSON.stringify({
          attendanceId: createAttendanceDocumentId(record.teacherId, record.date),
          teacherId: record.teacherId,
          date: record.date,
          reason: "Deleted from attendance records page"
        })
      });
      setMessage(result.message ?? "Attendance record deleted.");
      await loadAttendance();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete attendance record");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Attendance Records"
        description="Review, filter, and manually override attendance with a required audit reason."
        action={
          <div className="flex flex-wrap gap-2">
            <Link
              href="/admin/biometric"
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#dfe3f1] bg-white px-3.5 text-sm font-bold text-[#303247] hover:bg-[#f6f7fc]"
            >
              <Fingerprint size={15} /> eSSL Biometric Logs
            </Link>
            <Link
              href="/admin/face-attendance"
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#dfe3f1] bg-white px-3.5 text-sm font-bold text-[#303247] hover:bg-[#f6f7fc]"
            >
              <Smartphone size={15} /> Face Attendance
            </Link>
            {faceKioskEnabled && (
              <Link
                href="/admin/face-attendance/kiosk"
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-3.5 text-sm font-bold text-white"
              >
                <Smartphone size={15} /> Launch Face Kiosk
              </Link>
            )}
          </div>
        }
      />
      <section className="space-y-5 p-4 md:p-7">
        {!selectedYear?.id && <div className="card p-5 text-sm font-semibold text-[#7d86a8]">Select an academic year to load attendance.</div>}
        {message && <div className="rounded-2xl border border-[#c8f0dc] bg-[#e6f8ef] px-4 py-3 text-sm font-semibold text-[#0f8d52]">{message}</div>}
        {error && <div className="rounded-2xl border border-[#ffd5da] bg-[#ffebed] px-4 py-3 text-sm font-semibold text-[#c83f4d]">{error}</div>}

        <div className="card grid gap-3 p-4 md:grid-cols-4">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8490b9]" />
            <input
              className="field pl-10"
              placeholder="Search by date, teacher ID, name, subject, or status"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
            />
          </div>
          <select className="field" value={teacherFilter} onChange={(event) => setTeacherFilter(event.target.value)}>
            <option value="all">All teachers</option>
            {allTeachers.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.fullName}</option>)}
          </select>
          <select className="field" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="all">All statuses</option>
            {statuses.map((status) => <option key={status} value={status}>{status}</option>)}
          </select>
          <button className="btn-secondary" onClick={() => loadAttendance()} disabled={loading}>
            <ClipboardList size={16} /> {loading ? "Loading..." : "Refresh"}
          </button>
        </div>

        {/* Active filter chip when a specific teacher is selected */}
        {teacherFilter !== "all" && selectedTeacherName && (
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#3033a1]/20 bg-[#3033a1]/10 px-3 py-1 text-xs font-bold text-[#3033a1]">
              Teacher: {selectedTeacherName}
              <button
                type="button"
                className="ml-0.5 rounded-full p-0.5 hover:bg-[#3033a1]/20"
                onClick={() => setTeacherFilter("all")}
              >
                <X size={14} />
              </button>
            </span>
          </div>
        )}

        <DateRangeFilter
          from={fromDate}
          to={toDate}
          onChange={({ from, to }) => { setFromDate(from); setToDate(to); }}
          onApply={({ from, to }) => { setFromDate(from); setToDate(to); }}
          loading={loading}
        />

        <div className="rounded-2xl border px-4 py-3 flex items-center gap-3 text-sm font-bold"
          style={todayHoliday ? { borderColor: '#ffe1a6', backgroundColor: '#fff8e8', color: '#a76e08' } : { borderColor: '#c8f0dc', backgroundColor: '#e6f8ef', color: '#0f8d52' }}
        >
          {todayHoliday ? (
            <>
              <CalendarOff size={16} />
              <span>Today: Holiday — Reason: {todayHoliday.reason || todayHoliday.title}. Attendance marking is disabled for this date.</span>
            </>
          ) : (
            <>
              <ClipboardList size={16} />
              <span>Today: Working Day — Attendance marking is active.</span>
            </>
          )}
        </div>

        {editing && (
          <form
            onSubmit={(e) => {
              if (!canEditAttendance) {
                e.preventDefault();
                return;
              }
              void submitEdit(e);
            }}
            className="card p-4"
          >
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h2 className="font-bold text-[#1f2136]">{canEditAttendance ? "Edit attendance" : "Attendance details"}</h2>
                <p className="text-sm font-medium text-[#7d86a8]">{teachers.find((teacher) => teacher.id === editing.teacherId)?.fullName ?? "Staff member"} · {formatDateForDisplay(editing.date) || editing.date}</p>
              </div>
              <button type="button" className="grid h-9 w-9 place-items-center rounded-xl text-[#7d86a8] hover:bg-[#f4f5fb] hover:text-[#3033a1]" onClick={() => setEditing(null)}>
                <X size={18} />
              </button>
            </div>
            {editing.accuracyFlagged ? (
              <p className="mb-4 rounded-xl border border-[#ffe1a6] bg-[#fff8e8] px-4 py-3 text-sm font-semibold text-[#a76e08]">
                GPS accuracy was above the review threshold for this mark.
              </p>
            ) : null}
            {editing.selfieStoragePath ? (
              <div className="mb-4 space-y-2">
                <p className="text-xs font-bold uppercase tracking-wide text-[#8490b9]">Attendance selfie</p>
                <AttendanceSelfie path={editing.selfieStoragePath} />
              </div>
            ) : null}
            <div className="grid gap-3 md:grid-cols-3">
              <select className="field" disabled={!canEditAttendance} value={editing.status} onChange={(event) => setEditing({ ...editing, status: event.target.value as AttendanceStatus })}>
                {statuses.map((status) => <option key={status} value={status}>{status}</option>)}
              </select>
              <input className="field" disabled={!canEditAttendance} type="datetime-local" value={editing.checkInTime} onChange={(event) => setEditing({ ...editing, checkInTime: event.target.value })} />
              <input className="field" disabled={!canEditAttendance} type="datetime-local" value={editing.checkOutTime} onChange={(event) => setEditing({ ...editing, checkOutTime: event.target.value })} />
              <input className="field" disabled={!canEditAttendance} type="number" min="0" value={editing.lateMinutes} onChange={(event) => setEditing({ ...editing, lateMinutes: event.target.value })} placeholder="Late minutes" />
              <input className="field" disabled={!canEditAttendance} value={editing.remarks} onChange={(event) => setEditing({ ...editing, remarks: event.target.value })} placeholder="Remarks" />
              {canEditAttendance && (
                <input className="field" value={editing.reason} onChange={(event) => setEditing({ ...editing, reason: event.target.value })} placeholder="Audit reason" required />
              )}
            </div>
            {canEditAttendance && (
              <button className="btn-primary mt-4" disabled={loading}>
                <Save size={16} /> Save audited edit
              </button>
            )}
          </form>
        )}

        {/* Dynamic table heading */}
        <div className="flex items-center justify-between">
          <h2 className="text-base font-extrabold text-[#1f2136]">
            {selectedTeacherName ? `Attendance records for ${selectedTeacherName}` : "All attendance records"}
          </h2>
          <span className="text-xs font-semibold text-[#7d86a8]">{searchedRecords.length} record{searchedRecords.length !== 1 ? "s" : ""}</span>
        </div>

        {/* Mobile: attendance record cards */}
        <div className="space-y-3 md:hidden">
          {searchedRecords.map((record) => {
            const teacher = teachers.find((item) => item.id === record.teacherId);
            const attendanceId = createAttendanceDocumentId(record.teacherId, record.date);
            const managementHoliday = managementHolidayByDate.get(record.date);
            return (
              <div key={attendanceId} className="card p-4" onContextMenu={(e) => {
                e.preventDefault();
                const items: ContextMenuItem[] = [
                  { label: "View details", icon: <Eye size={15} />, onSelect: () => void setEditing(createEditForm(record)) },
                  { label: "Edit", icon: <Pencil size={15} />, disabled: !canEditAttendance || loading, onSelect: () => void setEditing(createEditForm(record)) },
                  { label: "Delete", icon: <Trash2 size={15} />, danger: true, disabled: !canEditAttendance || loading, onSelect: () => void deleteAttendance(record) }
                ];
                setRowMenu({ x: e.clientX, y: e.clientY, items });
              }}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-base font-bold text-[#1f2136]">{teacher?.fullName ?? record.teacherId}</p>
                    <p className="mt-0.5 text-xs font-medium text-[#7d86a8]">{teacher?.subject ?? "--"} · {formatDateForDisplay(record.date) || record.date}</p>
                  </div>
                  {managementHoliday ? (
                    <span className="shrink-0 text-right" title={`Reason: ${managementHoliday.reason || managementHoliday.title}`}>
                      <StatusBadge status="holiday" />
                    </span>
                  ) : (
                    <span className="shrink-0"><StatusBadge status={record.status} /></span>
                  )}
                  {record.syncedLate ? (
                    <span
                      className="shrink-0 rounded-full bg-[#fef3c7] px-2 py-0.5 text-[11px] font-bold text-[#a76e08]"
                      title={`Offline sync — captured ${record.capturedAt ?? "unknown"} · synced ${record.syncedAt ?? "unknown"}`}
                    >
                      Synced late
                    </span>
                  ) : null}
                </div>
                <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-[#f7f8fd] p-2">
                    <dt className="text-[10px] font-semibold uppercase text-[#8490b9]">Check-in</dt>
                    <dd className="text-xs font-bold text-[#303247]">{record.checkInTime ? new Date(record.checkInTime).toLocaleTimeString() : "-"}</dd>
                  </div>
                  <div className="rounded-lg bg-[#f7f8fd] p-2">
                    <dt className="text-[10px] font-semibold uppercase text-[#8490b9]">Check-out</dt>
                    <dd className="text-xs font-bold text-[#303247]">{record.checkOutTime ? new Date(record.checkOutTime).toLocaleTimeString() : "-"}</dd>
                  </div>
                  <div className="rounded-lg bg-[#f7f8fd] p-2">
                    <dt className="text-[10px] font-semibold uppercase text-[#8490b9]">Late</dt>
                    <dd className="text-xs font-bold text-[#303247]">{record.lateMinutes} min</dd>
                  </div>
                </dl>
                {canEditAttendance && (
                  <button className="btn-secondary mt-3 w-full" onClick={() => setEditing(createEditForm(record))}><Pencil size={15} /> Edit record</button>
                )}
              </div>
            );
          })}
          {!searchedRecords.length && !loading && (
            <div className="card p-8 text-center text-sm font-medium text-[#7d86a8]">{emptyMessage}</div>
          )}
        </div>

        {/* Desktop / tablet: table */}
        <div className="card hidden overflow-x-auto md:block">
          <table className="w-full min-w-[980px] text-left text-sm">
            <thead className="bg-stone-50 text-xs uppercase text-stone-500">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Teacher</th>
                <th className="px-4 py-3">Subject</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Check-in</th>
                <th className="px-4 py-3">Check-out</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">Late</th>
                <th className="px-4 py-3">Audit</th>
                {canEditAttendance && <th className="px-4 py-3">Action</th>}
              </tr>
            </thead>
            <tbody>
              {searchedRecords.map((record) => {
                const teacher = teachers.find((item) => item.id === record.teacherId);
                const attendanceId = createAttendanceDocumentId(record.teacherId, record.date);
                const managementHoliday = managementHolidayByDate.get(record.date);
                return (
                  <tr key={attendanceId} className="border-t border-stone-100" onContextMenu={(e) => {
                    e.preventDefault();
                    const items: ContextMenuItem[] = [
                      { label: "View details", icon: <Eye size={15} />, onSelect: () => void setEditing(createEditForm(record)) },
                      { label: "Edit", icon: <Pencil size={15} />, disabled: !canEditAttendance || loading, onSelect: () => void setEditing(createEditForm(record)) },
                      { label: "Delete", icon: <Trash2 size={15} />, danger: true, disabled: !canEditAttendance || loading, onSelect: () => void deleteAttendance(record) }
                    ];
                    setRowMenu({ x: e.clientX, y: e.clientY, items });
                  }}>
                    <td className="px-4 py-3">{formatDateForDisplay(record.date) || record.date}</td>
                    <td className="px-4 py-3 font-medium">{teacher?.fullName ?? record.teacherId}</td>
                    <td className="px-4 py-3">{teacher?.subject ?? "--"}</td>
                    <td className="px-4 py-3">
                      {managementHoliday ? (
                        <span title={`Reason: ${managementHoliday.reason || managementHoliday.title}`}>
                          <StatusBadge status="holiday" />
                          <span className="mt-1 block text-[11px] font-semibold text-[#a76e08]">Management Holiday</span>
                        </span>
                      ) : (
                        <StatusBadge status={record.status} />
                      )}
                      {record.syncedLate ? (
                        <span
                          className="mt-1 block text-[11px] font-semibold text-[#a76e08]"
                          title={`Offline sync — captured ${record.capturedAt ?? "unknown"} · synced ${record.syncedAt ?? "unknown"}`}
                        >
                          Synced late
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">{record.checkInTime ? new Date(record.checkInTime).toLocaleTimeString() : "-"}</td>
                    <td className="px-4 py-3">{record.checkOutTime ? new Date(record.checkOutTime).toLocaleTimeString() : "-"}</td>
                    <td className="px-4 py-3">{record.sourcesUsed.join(", ")}</td>
                    <td className="px-4 py-3">{record.lateMinutes} min</td>
                    <td className="px-4 py-3">{record.adminEdited ? record.editReason ?? "Edited" : "--"}</td>
                    <td className="px-4 py-3">{canEditAttendance && (<button className="btn-secondary" onClick={() => setEditing(createEditForm(record))}><Pencil size={15} /> Edit</button>)}</td>
                  </tr>
                );
              })}
              {!searchedRecords.length && !loading && (
                <tr><td className="px-4 py-8 text-center text-sm font-medium text-[#7d86a8]" colSpan={10}>{emptyMessage}</td></tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Load more (visible on both mobile cards and desktop table) */}
        {hasMoreRef.current && searchedRecords.length > 0 && (
          <div className="flex justify-center">
            <button className="btn-secondary" onClick={loadMore} disabled={loadingMore}>
              <ChevronDown size={16} /> {loadingMore ? "Loading..." : "Load more"}
            </button>
          </div>
        )}

        <div className="card overflow-x-auto">
          <div className="border-b border-stone-100 px-4 py-3 font-semibold">Recent attendance edit audit</div>
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-stone-50 text-xs uppercase text-stone-500">
              <tr><th className="px-4 py-3">Date</th><th className="px-4 py-3">Staff Member</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Reason</th><th className="px-4 py-3">Edited By</th></tr>
            </thead>
            <tbody>
              {audits.map((audit) => {
                const auditTeacher = teachers.find((t) => t.id === audit.teacherId) ?? allTeachers.find((t) => t.id === audit.teacherId);
                return (
                <tr key={audit.id ?? `${audit.attendanceId}_${audit.editedAt}`} className="border-t border-stone-100">
                  <td className="px-4 py-3">{formatDateForDisplay(audit.date) || audit.date}</td>
                  <td className="px-4 py-3 font-medium">{formatAuditActorLabel(auditTeacher?.fullName, audit.teacherId, "Staff Member")}</td>
                  <td className="px-4 py-3">{audit.previousStatus ? `${audit.previousStatus} -> ${audit.newStatus}` : audit.newStatus}</td>
                  <td className="px-4 py-3">{audit.reason}</td>
                  <td className="px-4 py-3">{formatAuditActorLabel(undefined, audit.editedBy, "Admin")}</td>
                </tr>
                );
              })}
              {!audits.length && <tr><td className="px-4 py-6 text-center text-sm font-medium text-[#7d86a8]" colSpan={5}>No audit entries yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <RowContextMenu menu={rowMenu} onClose={() => setRowMenu(null)} />
    </>
  );
}
