"use client";

import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";
import { CLASS_LABELS } from "@/lib/studentClasses";
import { useClassSections } from "@/lib/useClassSections";
import {
  STUDENT_ATTENDANCE_LABELS,
  type StudentAttendanceStatus
} from "@/lib/studentAttendance";
import { CalendarDays, CheckCircle2, Loader2, Lock, Save } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { localIsoDate } from "@/lib/utils/localDate";

type RosterRow = {
  studentId: string;
  studentName: string;
  admissionNumber: string;
  rollNumber: string;
  status: StudentAttendanceStatus | "";
};

type Assignment = {
  id: string;
  kind: "subject" | "elective" | "class_teacher";
  className: string;
  section?: string;
};

const MARKABLE: StudentAttendanceStatus[] = ["present", "absent", "late", "leave"];

const statusStyles: Record<string, string> = {
  present: "bg-[#e6f8ef] text-[#14a762] ring-[#14a762]",
  absent: "bg-[#ffeaec] text-[#dd5369] ring-[#dd5369]",
  late: "bg-[#fff6e5] text-[#c47f00] ring-[#c47f00]",
  leave: "bg-[#eeefff] text-[#3033a1] ring-[#3033a1]",
  half_day: "bg-[#f3f4fb] text-[#6f7899] ring-[#6f7899]",
  holiday: "bg-[#f3f4fb] text-[#6f7899] ring-[#6f7899]"
};

function today() {
  return localIsoDate();
}

export default function TeacherAttendancePage() {
  const { sectionsFor } = useClassSections();
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [assignmentsLoaded, setAssignmentsLoaded] = useState(false);
  const [className, setClassName] = useState("");
  const [section, setSection] = useState("");
  const date = today();
  const [students, setStudents] = useState<RosterRow[]>([]);
  const [locked, setLocked] = useState(false);
  const [submittedByName, setSubmittedByName] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    void adminApiRequest<{ assignments?: Assignment[] }>("/api/teacher/assignments", undefined, { fresh: true })
      .then((res) => {
        if (!active) return;
        const list = res.assignments ?? [];
        setAssignments(list);
        setAssignmentsLoaded(true);
        const primary = list.find((a) => a.kind === "class_teacher") ?? list[0];
        if (primary?.className) {
          setClassName(primary.className);
          if (primary.section) setSection(primary.section);
        }
      })
      .catch(() => {
        if (!active) return;
        setAssignments([]);
        setAssignmentsLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const assignedClasses = useMemo(
    () => Array.from(new Set(assignments.map((a) => a.className.trim()).filter(Boolean))),
    [assignments]
  );

  const sectionOptions = useMemo(() => {
    if (!className) return [];
    const matching = assignments.filter((a) => a.className.trim() === className);
    if (matching.some((a) => !a.section?.trim())) return sectionsFor(className);
    const explicit = Array.from(new Set(matching.map((a) => (a.section ?? "").trim()).filter(Boolean)));
    return explicit.length > 0 ? explicit : sectionsFor(className);
  }, [assignments, className, sectionsFor]);

  useEffect(() => {
    if (sectionOptions.length > 0 && !sectionOptions.includes(section)) {
      setSection(sectionOptions[0]);
    }
  }, [section, sectionOptions]);

  useEffect(() => {
    if (!assignmentsLoaded || assignedClasses.length === 0 || !className || !section) return;
    let active = true;
    setLoading(true);
    setNotice("");
    void adminApiRequest<{ students: RosterRow[]; locked?: boolean; submittedByName?: string }>(
      `/api/admin/student-attendance?date=${date}&class=${encodeURIComponent(className)}&section=${encodeURIComponent(section)}`,
      undefined,
      { fresh: true }
    )
      .then((data) => {
        if (!active) return;
        const list = data.students ?? [];
        setStudents(list);
        setLocked(Boolean(data.locked) || list.some((s) => Boolean(s.status)));
        setSubmittedByName(data.submittedByName ?? "");
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof AdminApiError ? err.message : "Unable to load roster");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [assignedClasses.length, assignmentsLoaded, className, section, date]);

  const setStatus = (studentId: string, status: StudentAttendanceStatus) => {
    if (locked || saving) return;
    setStudents((current) =>
      current.map((student) =>
        student.studentId === studentId
          ? { ...student, status: student.status === status ? "" : status }
          : student
      )
    );
  };

  const markAll = (status: StudentAttendanceStatus) => {
    if (locked || saving) return;
    setStudents((current) => current.map((student) => ({ ...student, status })));
  };

  const save = async () => {
    if (locked || saving || !className || !section) return;
    const records = students
      .filter((student) => student.status)
      .map((student) => ({ studentId: student.studentId, status: student.status as StudentAttendanceStatus }));
    if (records.length === 0) {
      setNotice("Mark at least one student first.");
      return;
    }
    setSaving(true);
    try {
      await adminApiRequest("/api/admin/student-attendance", {
        method: "POST",
        body: JSON.stringify({ date, class: className, section, records })
      });
      setLocked(true);
      setNotice(`Submitted & locked ${records.length} record(s) for ${CLASS_LABELS[className] ?? className} - ${section} today.`);
      setError("");
    } catch (err) {
      setError(err instanceof AdminApiError ? err.message : "Unable to save attendance");
    } finally {
      setSaving(false);
    }
  };

  const marked = students.filter((student) => student.status);
  const present = marked.filter((student) => student.status === "present").length;

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#f8f9fd] px-4 py-6 md:px-8">
      <header className="mb-5">
        <p className="text-xs font-bold uppercase tracking-widest text-[#6f7899]">Daily Ops</p>
        <h1 className="text-2xl font-black tracking-tight text-[#151a3c]">Mark Student Attendance</h1>
        <p className="mt-1 text-sm font-medium text-[#6f7899]">
          Assigned classes only · Can be submitted once per day.
        </p>
      </header>

      {error && <div className="mb-4 rounded-2xl bg-[#ffeaec] px-4 py-3 text-sm font-bold text-[#dd5369]">{error}</div>}
      {notice && <div className="mb-4 rounded-2xl bg-[#e6f8ef] px-4 py-3 text-sm font-bold text-[#14a762]">{notice}</div>}

      {assignmentsLoaded && assignedClasses.length === 0 ? (
        <section className="rounded-3xl bg-white p-8 text-center shadow-sm ring-1 ring-[#e6e8f2]">
          <Lock className="mx-auto mb-3 text-[#6f7899]" size={28} />
          <p className="text-base font-extrabold text-[#151a3c]">No Class Assigned</p>
          <p className="mt-1 text-sm font-medium text-[#6f7899]">
            Only teachers assigned to a class can view or mark student attendance. Contact the school office to assign your class.
          </p>
        </section>
      ) : (
        <>
          <section className="mb-4 grid gap-3 rounded-3xl bg-white p-4 shadow-sm ring-1 ring-[#e6e8f2] sm:grid-cols-3">
            <label className="text-sm font-bold text-[#151a3c]">
              Assigned Class
              <select className="mt-1 w-full rounded-xl border border-[#e6e8f2] bg-white px-3 py-2.5 text-sm font-semibold" value={className} onChange={(event) => setClassName(event.target.value)}>
                <option value="">Select class</option>
                {assignedClasses.map((id) => (
                  <option key={id} value={id}>{CLASS_LABELS[id] ?? id}</option>
                ))}
              </select>
            </label>
            <label className="text-sm font-bold text-[#151a3c]">
              Section
              <select className="mt-1 w-full rounded-xl border border-[#e6e8f2] bg-white px-3 py-2.5 text-sm font-semibold" value={section} onChange={(event) => setSection(event.target.value)}>
                <option value="">Select section</option>
                {sectionOptions.map((item) => (
                  <option key={item} value={item}>{item}</option>
                ))}
              </select>
            </label>
            <label className="text-sm font-bold text-[#151a3c]">
              Date (Today Only)
              <div className="relative mt-1">
                <CalendarDays className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#9aa2bd]" size={16} />
                <input type="date" readOnly disabled className="w-full cursor-not-allowed rounded-xl border border-[#e6e8f2] bg-[#f8f9fd] py-2.5 pl-9 pr-3 text-sm font-semibold text-[#6f7899]" value={date} />
              </div>
            </label>
          </section>

          {locked && (
            <div className="mb-4 flex items-center gap-3 rounded-2xl border border-[#14a762]/30 bg-[#e6f8ef] px-4 py-3 text-sm font-bold text-[#14a762]">
              <Lock size={18} />
              <span>
                Submitted &amp; Locked for Today{submittedByName ? ` by ${submittedByName}` : ""}. Contact Admin for any corrections.
              </span>
            </div>
          )}

          <section className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-[#e6e8f2]">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-bold text-[#151a3c]">
                {students.length} student(s) · {marked.length} marked · {present} present
              </p>
              {!locked && (
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="rounded-xl bg-[#e6f8ef] px-3 py-2 text-xs font-bold text-[#14a762]" onClick={() => markAll("present")}>
                    All present
                  </button>
                  <button type="button" className="rounded-xl bg-[#ffeaec] px-3 py-2 text-xs font-bold text-[#dd5369]" onClick={() => markAll("absent")}>
                    All absent
                  </button>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#3033a1] px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
                    disabled={saving || marked.length === 0}
                    onClick={() => void save()}
                  >
                    {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Submit &amp; Lock
                  </button>
                </div>
              )}
            </div>

            {loading ? (
              <div className="flex items-center justify-center p-12"><Loader2 className="animate-spin text-[#3033a1]" /></div>
            ) : !className || !section ? (
              <p className="p-8 text-center text-sm font-semibold text-[#6f7899]">Select an assigned class and section to load the roster.</p>
            ) : students.length === 0 ? (
              <p className="p-8 text-center text-sm font-semibold text-[#6f7899]">No active students in this class/section.</p>
            ) : (
              <ul className="divide-y divide-[#eef0f7]">
                {students.map((student) => (
                  <li key={student.studentId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate font-bold text-[#151a3c]">{student.studentName}</p>
                      <p className="text-xs font-semibold text-[#9aa2bd]">
                        {student.admissionNumber}{student.rollNumber ? ` · Roll ${student.rollNumber}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {MARKABLE.map((status) => {
                        const active = student.status === status;
                        return (
                          <button
                            key={status}
                            type="button"
                            disabled={locked || saving}
                            onClick={() => setStatus(student.studentId, status)}
                            className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold ring-1 transition ${active ? statusStyles[status] : "bg-white text-[#6f7899] ring-[#e6e8f2] hover:bg-[#f3f4fb]"} ${locked ? "cursor-not-allowed opacity-75" : ""}`}
                          >
                            {active && <CheckCircle2 size={12} />}
                            {STUDENT_ATTENDANCE_LABELS[status]}
                          </button>
                        );
                      })}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
