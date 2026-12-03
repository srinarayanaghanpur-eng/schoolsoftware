"use client";

import { SCHOOL_CONTACT } from "@sri-narayana/shared";
import { FileText, Printer, Save } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useAcademicYears } from "@/components/AcademicYearContext";
import { useAdminSession } from "@/components/AdminSessionContext";
import { PageHeader } from "@/components/PageHeader";
import { DocumentTemplateRenderer } from "@/components/templates/DocumentTemplateRenderer";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";
import { printCurrentPage } from "@/lib/desktopBridge";
import { buildTemplateValues } from "@/lib/templatePlaceholders";
import { useActiveTemplate } from "@/lib/useActiveTemplate";
import { useClassSections } from "@/lib/useClassSections";

type Exam = { id: string; name: string; className: string; section?: string; maxMarks: number; academicYearId?: string; subjects?: string[] };
type Student = { id: string; studentName?: string; admissionNumber?: string; rollNumber?: string; rollNo?: string | number; class?: string; section?: string };
type Mark = { studentId: string; subject: string; marksObtained: number };

const DEFAULT_SUBJECTS = ["Mathematics", "Telugu", "Hindi", "English", "Science", "Social Studies", "General Knowledge", "Computer Science"];
type ReportCardRow = {
  studentId: string;
  studentName: string;
  admissionNumber?: string;
  className: string;
  section?: string;
  examName: string;
  subjects: Array<{ subject: string; marksObtained: number; maxMarks: number; grade?: string; remarks?: string }>;
  totalMarks: number;
  totalMaxMarks: number;
  percentage: number;
  grade: string;
  rank?: number;
  remarks?: string;
};

export default function MarksEntryPage({ params }: { params: { id: string } }) {
  const { hasPermission: dynamicHasPermission } = useAdminSession();
  const { selectedYear } = useAcademicYears();
  const searchParams = useSearchParams();
  const canEdit = dynamicHasPermission("exams.edit");

  const [view, setView] = useState<"marks" | "report-card">(
    searchParams.get("view") === "report-card" ? "report-card" : "marks"
  );
  const [exam, setExam] = useState<Exam | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [sectionFilter, setSectionFilter] = useState("");
  const [subject, setSubject] = useState("Mathematics");
  const [marks, setMarks] = useState<Record<string, string>>({});
  const { sectionsFor } = useClassSections();
  const [reportCards, setReportCards] = useState<ReportCardRow[]>([]);
  const [loadingCards, setLoadingCards] = useState(false);
  const [useCustomTemplate, setUseCustomTemplate] = useState(true);
  const { template: activeReportTemplate, isCustomOverride } = useActiveTemplate("report_card");
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setView(searchParams.get("view") === "report-card" ? "report-card" : "marks");
  }, [searchParams]);

  useEffect(() => {
    (async () => {
      try {
        const e = await adminApiRequest<{ exam: Exam }>(`/api/admin/exams/${params.id}`);
        setExam(e.exam);
        if (e.exam.section) setSectionFilter(e.exam.section);
        let studs: Student[] = [];
        try {
          const query = new URLSearchParams({ pageSize: "300" });
          const academicYearId = e.exam.academicYearId || selectedYear?.id || "";
          if (academicYearId) query.set("academicYearId", academicYearId);
          if (e.exam.className) query.set("class", e.exam.className);
          if (e.exam.section) query.set("section", e.exam.section);
          const r = await adminApiRequest<{ data?: Student[]; students?: Student[] }>(`/api/admin/students?${query}`);
          studs = r.data || r.students || [];
        } catch {
          /* optional */
        }
        setStudents(studs.filter((s) => !e.exam.className || String(s.class) === String(e.exam.className)));
      } catch (e) {
        setError(e instanceof AdminApiError ? e.message : "Failed to load");
      }
    })();
  }, [params.id, selectedYear?.id]);

  // Load existing marks for the chosen subject
  useEffect(() => {
    if (view !== "marks") return;
    (async () => {
      try {
        const r = await adminApiRequest<{ marks: Mark[] }>(`/api/admin/exams/${params.id}/marks`);
        const m: Record<string, string> = {};
        r.marks
          .filter((x) => x.subject === subject)
          .forEach((x) => {
            m[x.studentId] = String(x.marksObtained);
          });
        setMarks(m);
      } catch {
        /* none yet */
      }
    })();
  }, [params.id, subject, view]);

  // Load computed report cards when in report-card tab
  useEffect(() => {
    if (view !== "report-card") return;
    setLoadingCards(true);
    adminApiRequest<{ ok: boolean; reportCards?: ReportCardRow[] }>(`/api/admin/exams/${params.id}/report-card`, undefined, {
      fresh: true
    })
      .then((res) => setReportCards(Array.isArray(res.reportCards) ? res.reportCards : []))
      .catch((e) => setError(e instanceof AdminApiError ? e.message : "Failed to load report cards"))
      .finally(() => setLoadingCards(false));
  }, [params.id, view]);

  async function save() {
    if (!exam) return;
    setSaving(true);
    setError("");
    setMsg("");
    try {
      const payload = Object.entries(marks)
        .filter(([, v]) => v !== "")
        .map(([studentId, v]) => ({ studentId, subject, marksObtained: Number(v), maxMarks: exam.maxMarks }));
      if (payload.length === 0) {
        setError("Enter at least one mark.");
        setSaving(false);
        return;
      }
      const r = await adminApiRequest<{ saved: number }>(`/api/admin/exams/${params.id}/marks`, {
        method: "POST",
        body: JSON.stringify({ marks: payload })
      });
      setMsg(`Saved ${r.saved} mark(s) for ${subject}.`);
    } catch (e) {
      setError(e instanceof AdminApiError ? e.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  }

  if (!dynamicHasPermission("exams.view")) {
    return (
      <section className="p-7">
        <div className="card p-5 font-semibold text-[#ed515d]">Access denied.</div>
      </section>
    );
  }

  return (
    <>
      <div className="no-print">
        <PageHeader
          title={exam ? `${view === "report-card" ? "Report Cards" : "Marks"} · ${exam.name}` : "Exam Workspace"}
          description={exam ? `Class ${exam.className}${exam.section || ""} · max ${exam.maxMarks}` : ""}
        />
      </div>

      <section className="space-y-4 p-4 md:p-7 print:p-0">
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <Link href={view === "report-card" ? "/admin/report-cards" : "/admin/exams"} className="text-sm font-semibold text-[#3033a1] hover:underline">
              ← Back
            </Link>
            <div className="flex gap-1 rounded-xl bg-muted p-1 text-xs font-extrabold">
              <button
                type="button"
                onClick={() => setView("marks")}
                className={`rounded-lg px-3 py-1.5 transition ${
                  view === "marks" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"
                }`}
              >
                Marks Entry
              </button>
              <button
                type="button"
                onClick={() => setView("report-card")}
                className={`rounded-lg px-3 py-1.5 transition ${
                  view === "report-card" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"
                }`}
              >
                <FileText size={13} className="mr-1 inline" /> Report Cards
              </button>
            </div>
          </div>

          {view === "report-card" && (
            <div className="flex flex-wrap items-center gap-2">
              {activeReportTemplate && (
                <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-bold text-muted-foreground">
                  Template: {activeReportTemplate.name}
                </span>
              )}
              {isCustomOverride && activeReportTemplate && activeReportTemplate.format !== "docx" && (
                <label className="flex cursor-pointer items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-[#3033a1]">
                  <input
                    type="checkbox"
                    checked={useCustomTemplate}
                    onChange={(e) => setUseCustomTemplate(e.target.checked)}
                  />
                  Use custom template
                </label>
              )}
              <button type="button" className="btn-primary text-xs" onClick={() => void printCurrentPage()} disabled={reportCards.length === 0}>
                <Printer size={14} /> Print All Report Cards
              </button>
            </div>
          )}
        </div>

        {error && <div className="no-print card border-l-4 border-l-[#ed515d] p-4 text-sm font-semibold text-[#ed515d]">{error}</div>}
        {msg && <div className="no-print card border-l-4 border-l-[#14a762] p-4 text-sm font-semibold text-[#14a762]">{msg}</div>}

        {view === "marks" ? (
          <>
            <div className="card flex flex-wrap items-end gap-3 p-4">
              <label className="text-sm font-semibold text-[#303247]">
                Subject
                <input
                  className="field mt-1"
                  list="exam-subject-options"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Select or type subject"
                />
                <datalist id="exam-subject-options">
                  {Array.from(new Set([...(exam?.subjects || []), ...DEFAULT_SUBJECTS])).map((subj) => (
                    <option key={subj} value={subj} />
                  ))}
                </datalist>
              </label>
              {exam?.className && (
                <label className="text-sm font-semibold text-[#303247]">
                  Section
                  <select
                    className="field mt-1"
                    value={sectionFilter}
                    disabled={Boolean(exam?.section)}
                    onChange={(e) => setSectionFilter(e.target.value)}
                  >
                    <option value="">All sections</option>
                    {sectionsFor(exam.className).map((sec) => (
                      <option key={sec} value={sec}>Section {sec}</option>
                    ))}
                  </select>
                </label>
              )}
              {canEdit && (
                <button className="btn-primary ml-auto" onClick={save} disabled={saving}>
                  <Save size={16} /> {saving ? "Saving…" : "Save marks"}
                </button>
              )}
            </div>

            {(() => {
              const filteredStudents = students.filter(
                (s) => !sectionFilter || String(s.section || "") === sectionFilter
              );
              return (
                <div className="card overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left text-sm">
                    <thead className="bg-stone-50 text-xs uppercase text-stone-500">
                      <tr>
                        <th className="px-4 py-3">Adm / Roll No.</th>
                        <th className="px-4 py-3">Student</th>
                        <th className="px-4 py-3">Sec</th>
                        <th className="w-40 px-4 py-3">Marks (/{exam?.maxMarks ?? "—"})</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredStudents.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-4 py-8 text-center text-stone-400">
                            No students match the selected class/section
                          </td>
                        </tr>
                      ) : (
                        filteredStudents.map((s) => (
                          <tr key={s.id} className="border-t border-stone-100">
                            <td className="px-4 py-3 font-mono text-xs text-stone-500">
                              {s.admissionNumber || s.rollNumber || s.rollNo || "—"}
                            </td>
                            <td className="px-4 py-3 font-semibold text-[#303247]">{s.studentName}</td>
                            <td className="px-4 py-3 text-stone-500">{s.section || "—"}</td>
                            <td className="px-4 py-2">
                              <input
                                className="field !py-1.5"
                                type="number"
                                min="0"
                                max={exam?.maxMarks}
                                disabled={!canEdit}
                                value={marks[s.id] ?? ""}
                                onChange={(e) => setMarks({ ...marks, [s.id]: e.target.value })}
                                placeholder="—"
                              />
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              );
            })()}
          </>
        ) : loadingCards ? (
          <div className="card p-10 text-center text-sm font-semibold text-muted-foreground">Generating report cards…</div>
        ) : reportCards.length === 0 ? (
          <div className="card p-10 text-center text-sm font-semibold text-muted-foreground">
            No marks entered for this exam yet. Switch to Marks Entry to enter student marks first.
          </div>
        ) : (
          <div className="space-y-6 print:space-y-0">
            {reportCards.map((card) => (
              <article
                key={card.studentId}
                className="mx-auto max-w-[210mm] rounded-2xl border border-border bg-white p-6 text-slate-900 shadow-sm print:break-after-page print:rounded-none print:border-0 print:p-6 print:shadow-none"
              >
                {isCustomOverride && activeReportTemplate && activeReportTemplate.format !== "docx" && useCustomTemplate ? (
                  <DocumentTemplateRenderer
                    template={activeReportTemplate}
                    values={buildTemplateValues({
                      student: {
                        studentName: card.studentName,
                        admissionNumber: card.admissionNumber,
                        className: card.className,
                        section: card.section,
                        academicYearName: selectedYear?.name || ""
                      },
                      reportCard: {
                        examName: card.examName,
                        totalMarks: card.totalMarks,
                        maxMarks: card.totalMaxMarks,
                        percentage: card.percentage,
                        grade: card.grade,
                        rank: card.rank
                      },
                      school: SCHOOL_CONTACT
                    })}
                  />
                ) : (
                  <div className="space-y-4">
                    <header className="border-b-2 border-[#1a237e] pb-3 text-center">
                      <h2 className="text-lg font-extrabold uppercase tracking-wide text-[#1a237e]">{SCHOOL_CONTACT.name}</h2>
                      <p className="text-xs text-slate-600">{SCHOOL_CONTACT.address}</p>
                      <p className="mt-1 inline-block rounded bg-[#1a237e] px-3 py-0.5 text-xs font-extrabold uppercase text-white">
                        Progress Report — {card.examName}
                      </p>
                    </header>

                    <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                      <div>
                        <span className="text-slate-500">Student:</span> <strong>{card.studentName || "—"}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500">Admission No:</span> <strong>{card.admissionNumber || "—"}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500">Class:</span>{" "}
                        <strong>
                          {card.className}
                          {card.section ? ` - ${card.section}` : ""}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500">Rank:</span> <strong>{card.rank ? `#${card.rank}` : "—"}</strong>
                      </div>
                    </div>

                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-100 text-left">
                          <th className="border border-slate-300 px-3 py-2">Subject</th>
                          <th className="border border-slate-300 px-3 py-2 text-right">Marks</th>
                          <th className="border border-slate-300 px-3 py-2 text-right">Max</th>
                          <th className="border border-slate-300 px-3 py-2 text-center">Grade</th>
                        </tr>
                      </thead>
                      <tbody>
                        {card.subjects.map((sub) => (
                          <tr key={sub.subject}>
                            <td className="border border-slate-300 px-3 py-1.5 font-semibold">{sub.subject}</td>
                            <td className="border border-slate-300 px-3 py-1.5 text-right">{sub.marksObtained}</td>
                            <td className="border border-slate-300 px-3 py-1.5 text-right">{sub.maxMarks}</td>
                            <td className="border border-slate-300 px-3 py-1.5 text-center font-bold">{sub.grade || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-50 font-extrabold">
                          <td className="border border-slate-300 px-3 py-2">Total / Overall</td>
                          <td className="border border-slate-300 px-3 py-2 text-right">{card.totalMarks}</td>
                          <td className="border border-slate-300 px-3 py-2 text-right">{card.totalMaxMarks}</td>
                          <td className="border border-slate-300 px-3 py-2 text-center">
                            {card.percentage}% ({card.grade})
                          </td>
                        </tr>
                      </tfoot>
                    </table>

                    <footer className="flex justify-between pt-8 text-xs font-bold text-slate-700">
                      <span className="border-t border-slate-400 px-4 pt-1">Class Teacher</span>
                      <span className="border-t border-slate-400 px-4 pt-1">Parent Signature</span>
                      <span className="border-t border-slate-400 px-4 pt-1">Principal</span>
                    </footer>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
