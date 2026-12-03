"use client";

import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { usePopup } from "@/components/CenterPopup";
import { useAdminSession } from "@/components/AdminSessionContext";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";
import { CLASS_SELECTOR_CLASSES, CLASS_LABELS } from "@/lib/studentClasses";
import {
  BookOpen,
  BookOpenCheck,
  CalendarDays,
  ClipboardCheck,
  FileText,
  GraduationCap,
  NotebookPen,
  Plus,
  ScrollText,
  Search,
  Trash2,
  Users,
  X
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";

type Subject = { id: string; name: string; code?: string; className?: string };
type Period = { id: string; label: string; startTime: string; endTime: string; order: number };

export default function AcademicsPage() {
  const { role, hasPermission: dynamicHasPermission } = useAdminSession();
  const toast = usePopup();
  const canCreate = dynamicHasPermission( "academics.create");
  const canEdit = dynamicHasPermission( "academics.edit");

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [subjectForm, setSubjectForm] = useState({ name: "", code: "", className: "" });
  const [periodForm, setPeriodForm] = useState({ label: "", startTime: "09:00", endTime: "09:45", order: "1" });
  const [showSubject, setShowSubject] = useState(false);
  const [showPeriod, setShowPeriod] = useState(false);
  const [subjectSearch, setSubjectSearch] = useState("");
  const [classFilter, setClassFilter] = useState("all");

  const filteredSubjects = useMemo(() => {
    const q = subjectSearch.trim().toLowerCase();
    return subjects.filter((subject) => {
      if (classFilter === "global" && subject.className) return false;
      if (classFilter !== "all" && classFilter !== "global" && subject.className !== classFilter) return false;
      if (!q) return true;
      return `${subject.name} ${subject.code || ""} ${subject.className || ""}`.toLowerCase().includes(q);
    });
  }, [subjects, subjectSearch, classFilter]);

  const sortedPeriods = useMemo(
    () => [...periods].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [periods]
  );

  const academicModules = [
    { href: "/admin/academics/assignments", title: "Subject Assignments", desc: "Map class teachers & subject faculty", icon: Users },
    { href: "/admin/timetable", title: "Class Timetable", desc: "Weekly periods, breaks & rooms", icon: CalendarDays },
    { href: "/admin/student-attendance", title: "Student Attendance", desc: "Daily roll call & summaries", icon: ClipboardCheck },
    { href: "/admin/homework", title: "Homework & Tasks", desc: "Classwork, worksheets & uploads", icon: NotebookPen },
    { href: "/admin/exams", title: "Exams & Marks", desc: "Schedules, marks entry & publish", icon: BookOpenCheck },
    { href: "/admin/report-cards", title: "Report Cards", desc: "Print official academic progress cards", icon: ScrollText },
    { href: "/admin/online-exams", title: "Online Exams", desc: "Objective tests & scoreboards", icon: FileText },
    { href: "/admin/promotions", title: "Promotions", desc: "Promote, detain & section transfers", icon: GraduationCap }
  ] as const;

  async function load() {
    try {
      const [s, p] = await Promise.all([
        adminApiRequest<{ subjects: Subject[] }>("/api/admin/subjects"),
        adminApiRequest<{ periods: Period[] }>("/api/admin/periods")
      ]);
      setSubjects(s.subjects);
      setPeriods(p.periods);
    } catch (error) {
      toast.error("Failed to load academics", error instanceof AdminApiError ? error.message : undefined);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function addSubject(event: FormEvent) {
    event.preventDefault();
    try {
      await adminApiRequest("/api/admin/subjects", {
        method: "POST",
        body: JSON.stringify(subjectForm)
      });
      setSubjectForm({ name: "", code: "", className: "" });
      setShowSubject(false);
      toast.success("Subject added");
      await load();
    } catch (error) {
      toast.error("Failed to add subject", error instanceof AdminApiError ? error.message : undefined);
    }
  }

  async function addPeriod(event: FormEvent) {
    event.preventDefault();
    try {
      await adminApiRequest("/api/admin/periods", {
        method: "POST",
        body: JSON.stringify({ ...periodForm, order: Number(periodForm.order) })
      });
      setPeriodForm({ label: "", startTime: "09:00", endTime: "09:45", order: String(periods.length + 2) });
      setShowPeriod(false);
      toast.success("Period added");
      await load();
    } catch (error) {
      toast.error("Failed to add period", error instanceof AdminApiError ? error.message : undefined);
    }
  }

  async function remove(kind: "subjects" | "periods", id: string, label: string) {
    const ok = await toast.confirm(`Delete ${label}?`, "This cannot be undone.", { okLabel: "Delete", danger: true });
    if (!ok) return;
    try {
      await adminApiRequest(`/api/admin/${kind}/${id}`, { method: "DELETE" });
      toast.success("Deleted");
      await load();
    } catch (error) {
      toast.error("Failed to delete", error instanceof AdminApiError ? error.message : undefined);
    }
  }

  if (!dynamicHasPermission( "academics.view")) {
    return (
      <section className="p-7">
        <div className="card p-5 font-semibold text-[#ed515d]">Access denied.</div>
      </section>
    );
  }

  return (
    <>
      <PageHeader
        title="Day-School Academics"
        description="Unified command center for subjects, daily periods, timetable, teacher assignments, homework, exams, and promotions."
      />
      <section className="space-y-5 p-4 md:p-7">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {academicModules.map((mod) => {
            const Icon = mod.icon;
            return (
              <Link
                key={mod.href}
                href={mod.href}
                className="card flex items-start gap-3 p-4 transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                  <Icon size={18} />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-extrabold text-[#1f2136]">{mod.title}</span>
                  <span className="mt-0.5 block text-xs font-medium text-[#7d86a8]">{mod.desc}</span>
                </span>
              </Link>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {canCreate && (
              <>
                <button className="btn-primary" onClick={() => setShowSubject((v) => !v)}>
                  {showSubject ? <X size={16} /> : <Plus size={16} />} Add subject
                </button>
                <button className="btn-secondary" onClick={() => setShowPeriod((v) => !v)}>
                  {showPeriod ? <X size={16} /> : <Plus size={16} />} Add period
                </button>
              </>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#6f789b]">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#eef2ff] px-3 py-1 text-[#3033a1]">
              <BookOpen size={13} /> {subjects.length} Subjects
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e6f8ef] px-3 py-1 text-[#14a762]">
              <CalendarDays size={13} /> {periods.length} Periods / Day
            </span>
          </div>
        </div>

        {showSubject && (
          <form onSubmit={addSubject} className="card grid gap-2 p-5 sm:grid-cols-4">
            <input
              className="field"
              placeholder="Subject name"
              required
              value={subjectForm.name}
              onChange={(e) => setSubjectForm({ ...subjectForm, name: e.target.value })}
            />
            <input
              className="field"
              placeholder="Code (optional)"
              value={subjectForm.code}
              onChange={(e) => setSubjectForm({ ...subjectForm, code: e.target.value })}
            />
            <select
              className="field"
              value={subjectForm.className}
              onChange={(e) => setSubjectForm({ ...subjectForm, className: e.target.value })}
            >
              <option value="">All classes</option>
              {CLASS_SELECTOR_CLASSES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
            <button className="btn-primary">Add subject</button>
          </form>
        )}

        {showPeriod && (
          <form onSubmit={addPeriod} className="card grid gap-2 p-5 sm:grid-cols-5">
            <input
              className="field"
              placeholder="Label (e.g. Period 1)"
              required
              value={periodForm.label}
              onChange={(e) => setPeriodForm({ ...periodForm, label: e.target.value })}
            />
            <input
              className="field"
              type="time"
              required
              value={periodForm.startTime}
              onChange={(e) => setPeriodForm({ ...periodForm, startTime: e.target.value })}
            />
            <input
              className="field"
              type="time"
              required
              value={periodForm.endTime}
              onChange={(e) => setPeriodForm({ ...periodForm, endTime: e.target.value })}
            />
            <input
              className="field"
              type="number"
              min="0"
              max="100"
              required
              value={periodForm.order}
              onChange={(e) => setPeriodForm({ ...periodForm, order: e.target.value })}
            />
            <button className="btn-primary">Add period</button>
          </form>
        )}

        <div className="grid gap-5 xl:grid-cols-2">
          <article className="card overflow-x-auto">
            <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-bold text-[#1f2136]">Subjects</h2>
                <p className="text-xs text-stone-400">
                  {filteredSubjects.length} of {subjects.length} configured
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <div className="relative">
                  <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-stone-400" />
                  <input
                    className="field h-9 w-44 !pl-8 text-xs"
                    placeholder="Filter subjects..."
                    value={subjectSearch}
                    onChange={(e) => setSubjectSearch(e.target.value)}
                  />
                </div>
                <select
                  className="field h-9 text-xs font-semibold"
                  value={classFilter}
                  onChange={(e) => setClassFilter(e.target.value)}
                  aria-label="Filter subjects by class"
                >
                  <option value="all">All Classes</option>
                  <option value="global">Common (All)</option>
                  {CLASS_SELECTOR_CLASSES.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <table className="w-full text-left text-sm">
              <thead className="bg-stone-50 text-xs uppercase text-stone-500">
                <tr>
                  <th className="px-4 py-2">Subject</th>
                  <th className="px-4 py-2">Code</th>
                  <th className="px-4 py-2">Class</th>
                  {canEdit && <th className="px-4 py-2 text-right">Action</th>}
                </tr>
              </thead>
              <tbody>
                {filteredSubjects.length === 0 ? (
                  <tr>
                    <td colSpan={canEdit ? 4 : 3} className="px-4 py-8 text-center text-stone-400">
                      {subjects.length === 0 ? "No subjects yet" : "No subjects match your filter"}
                    </td>
                  </tr>
                ) : (
                  filteredSubjects.map((subject) => (
                    <tr key={subject.id} className="border-t border-stone-100">
                      <td className="px-4 py-2 font-semibold">{subject.name}</td>
                      <td className="px-4 py-2 text-stone-500">{subject.code || "—"}</td>
                      <td className="px-4 py-2 text-stone-500">
                        {subject.className ? CLASS_LABELS[subject.className] ?? subject.className : "All"}
                      </td>
                      {canEdit && (
                        <td className="px-4 py-2 text-right">
                          <button
                            className="inline-flex items-center gap-1 rounded-lg bg-[#ffebed] px-2 py-1 text-xs font-bold text-[#ed515d]"
                            onClick={() => void remove("subjects", subject.id, subject.name)}
                          >
                            <Trash2 size={13} /> Delete
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </article>

          <article className="card overflow-x-auto">
            <div className="px-4 py-3">
              <h2 className="font-bold text-[#1f2136]">Periods</h2>
              <p className="text-xs text-stone-400">{sortedPeriods.length} configured</p>
            </div>
            <table className="w-full text-left text-sm">
              <thead className="bg-stone-50 text-xs uppercase text-stone-500">
                <tr>
                  <th className="px-4 py-2">#</th>
                  <th className="px-4 py-2">Label</th>
                  <th className="px-4 py-2">Start</th>
                  <th className="px-4 py-2">End</th>
                  {canEdit && <th className="px-4 py-2 text-right">Action</th>}
                </tr>
              </thead>
              <tbody>
                {sortedPeriods.length === 0 ? (
                  <tr>
                    <td colSpan={canEdit ? 5 : 4} className="px-4 py-8 text-center text-stone-400">No periods yet</td>
                  </tr>
                ) : (
                  sortedPeriods.map((period) => (
                    <tr key={period.id} className="border-t border-stone-100">
                      <td className="px-4 py-2 text-stone-400">{period.order}</td>
                      <td className="px-4 py-2 font-semibold">{period.label}</td>
                      <td className="px-4 py-2 text-stone-500">{period.startTime}</td>
                      <td className="px-4 py-2 text-stone-500">{period.endTime}</td>
                      {canEdit && (
                        <td className="px-4 py-2 text-right">
                          <button
                            className="inline-flex items-center gap-1 rounded-lg bg-[#ffebed] px-2 py-1 text-xs font-bold text-[#ed515d]"
                            onClick={() => void remove("periods", period.id, period.label)}
                          >
                            <Trash2 size={13} /> Delete
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </article>
        </div>
      </section>
    </>
  );
}
