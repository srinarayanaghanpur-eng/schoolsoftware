"use client";

import { PageHeader } from "@/components/PageHeader";
import { useAdminSession } from "@/components/AdminSessionContext";
import { useAcademicYears } from "@/components/AcademicYearContext";
import OverlayPortal from "@/components/OverlayPortal";
import { adminApiRequest } from "@/lib/adminApiClient";
import { CLASS_LABELS, CLASS_SELECTOR_CLASSES } from "@/lib/studentClasses";
import { useClassSections } from "@/lib/useClassSections";
import { auth } from "@sri-narayana/shared/firebase/client";
import { type AcademicYear } from "@sri-narayana/shared";
import { EmailAuthProvider, reauthenticateWithCredential } from "firebase/auth";
import {
  AlertCircle, ArrowDown, ArrowRight, ArrowUpDown, Ban, CheckCircle2, ChevronDown,
  Circle, Clock, GraduationCap, History, ListRestart, Loader2, LockKeyhole, Plus, RotateCcw,
  Search, SlidersHorizontal, Users, X
} from "lucide-react";
import { useMemo, useState, useEffect, type FormEvent } from "react";

const CLASS_ORDER = CLASS_SELECTOR_CLASSES.map((c) => c.id);

function nextClass(current: string): string {
  const idx = CLASS_ORDER.indexOf(current);
  if (idx === -1 || idx >= CLASS_ORDER.length - 1) return "";
  return CLASS_ORDER[idx + 1];
}

function prevClass(current: string): string {
  const idx = CLASS_ORDER.indexOf(current);
  if (idx <= 0) return "";
  return CLASS_ORDER[idx - 1];
}

type Tab = "promote" | "demote" | "detain" | "section" | "history";
type PromotionType = "promote" | "demote" | "detain" | "section_change";

type Student = {
  id: string;
  admissionNumber: string;
  studentName: string;
  class: string;
  section: string;
  fatherName?: string;
  totalFeesDue?: number;
  totalFeesPaid?: number;
  feeStatus?: string;
};

type PromotionRecord = {
  id?: string;
  promotionType: PromotionType;
  academicYearId: string;
  studentId: string;
  studentName: string;
  admissionNumber: string;
  fromClass: string;
  fromSection: string;
  toClass?: string;
  toSection?: string;
  feeBalanceCarriedForward: number;
  notes?: string;
  status: string;
  approvalId?: string;
  createdBy: string;
  createdAt: string;
};

function formatDate(dateStr: string) {
  if (!dateStr) return "--";
  const d = new Date(dateStr);
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    completed: "bg-[#e6f8ef] text-[#0f8d52]",
    pending: "bg-[#fff7e5] text-[#b8860b]",
    approved: "bg-[#e6f8ef] text-[#0f8d52]",
    rejected: "bg-[#ffebed] text-[#c83f4d]"
  };
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${styles[status] || "bg-[#eef0f7] text-[#7d86a8]"}`}>
      {status === "completed" && <CheckCircle2 size={12} />}
      {status === "pending" && <Clock size={12} />}
      {status}
    </span>
  );
}

function AccessNotice() {
  return (
    <section className="p-4 md:p-7">
      <div className="card flex max-w-2xl items-start gap-4 p-5">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#ffebed] text-[#d84d5b]">
          <AlertCircle size={22} />
        </span>
        <div>
          <h2 className="text-lg font-extrabold text-[#1f2136]">Access denied</h2>
          <p className="mt-1 text-sm font-medium text-[#7d86a8]">Your role cannot view promotions.</p>
        </div>
      </div>
    </section>
  );
}

export default function PromotionsPage() {
  const { role, hasPermission: dynamicHasPermission } = useAdminSession();
  const { years, selectedYear } = useAcademicYears();

  const canView = Boolean(role && dynamicHasPermission( "promotions.view"));
  const canCreate = Boolean(canView && (role === "principal" || role === "super_admin"));

  const [tab, setTab] = useState<Tab>("promote");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [students, setStudents] = useState<Student[]>([]);
  const [filteredStudents, setFilteredStudents] = useState<Student[]>([]);
  const { sectionsFor } = useClassSections();
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(new Set());
  const [selectAll, setSelectAll] = useState(false);

  const [fromClass, setFromClass] = useState("");
  const [fromSection, setFromSection] = useState("");
  const [toSection, setToSection] = useState("");
  const [targetYearId, setTargetYearId] = useState("");
  const [feeCarryForward, setFeeCarryForward] = useState(false);
  const [notes, setNotes] = useState("");

  const [pendingSubmit, setPendingSubmit] = useState<"all" | "selected" | null>(null);
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [verifyingPassword, setVerifyingPassword] = useState(false);

  const [history, setHistory] = useState<PromotionRecord[]>([]);
  const [historyFilter, setHistoryFilter] = useState("");

  useEffect(() => {
    if (selectedYear?.id) setTargetYearId(selectedYear.id);
  }, [selectedYear?.id]);

  useEffect(() => {
    if (canView && selectedYear?.id) fetchStudents();
    else setStudents([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canView, selectedYear?.id, fromClass, fromSection]);

  useEffect(() => {
    let filtered = students;
    if (fromClass) filtered = filtered.filter((s) => s.class === fromClass);
    if (fromSection) filtered = filtered.filter((s) => s.section === fromSection);
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      filtered = filtered.filter((s) =>
        s.studentName.toLowerCase().includes(term) || s.admissionNumber.includes(term)
      );
    }
    setFilteredStudents(filtered);
  }, [students, fromClass, fromSection, searchTerm]);

  const fetchStudents = async () => {
    if (!selectedYear?.id) {
      setStudents([]);
      return;
    }
    try {
      setLoading(true);
      const params = new URLSearchParams({ academicYearId: selectedYear.id, pageSize: "300" });
      if (fromClass) params.set("class", fromClass);
      if (fromSection) params.set("section", fromSection);
      const data = await adminApiRequest<{ success?: boolean; data: Student[] }>(`/api/admin/students?${params}`);
      setStudents(data.data ?? []);
    } catch {
      setError("Failed to fetch students");
    } finally {
      setLoading(false);
    }
  };

  const fetchHistory = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (historyFilter) params.set("class", historyFilter);
      if (!selectedYear?.id) {
        setHistory([]);
        return;
      }
      params.set("academicYearId", selectedYear.id);
      params.set("pageSize", "25");
      const data = await adminApiRequest<{ ok: boolean; records: PromotionRecord[] }>(`/api/admin/promotions/history?${params}`);
      if (data.ok) setHistory(data.records);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch promotion history");
    } finally {
      setLoading(false);
    }
  };

  const resolvedToClass = tab === "promote"
    ? (fromClass ? nextClass(fromClass) : "")
    : tab === "demote"
      ? (fromClass ? prevClass(fromClass) : "")
      : fromClass;
  const resolvedToSection = tab === "section" ? (toSection || fromSection || "A") : tab === "detain" ? "" : (toSection || "");

  const toggleStudent = (id: string) => {
    setSelectedStudentIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectAll) {
      setSelectedStudentIds(new Set());
      setSelectAll(false);
    } else {
      setSelectedStudentIds(new Set(filteredStudents.map((s) => s.id)));
      setSelectAll(true);
    }
  };

  const resetForm = () => {
    setSelectedStudentIds(new Set());
    setSelectAll(false);
    setToSection("");
    setFeeCarryForward(false);
    setNotes("");
    setError(null);
    setSuccess(null);
    setPendingSubmit(null);
    setConfirmPassword("");
    setPasswordError(null);
  };

  const openPasswordConfirm = (scope: "all" | "selected") => {
    if (!canCreate) { setError("Only Principal or Super Admin can submit promotion actions."); return; }
    if (!fromClass) { setError("Select a source class first."); return; }
    if ((tab === "promote" || tab === "demote") && !resolvedToClass) {
      setError(tab === "promote" ? "No higher target class available for the selected class." : "No lower target class available for the selected class.");
      return;
    }
    if (tab === "section" && !toSection) { setError("Select a target section."); return; }
    if (!targetYearId) { setError("Select a target academic year."); return; }
    if (scope === "all" && filteredStudents.length === 0) {
      setError("No students found for the selected class.");
      return;
    }
    if (scope === "selected" && selectedStudentIds.size === 0) {
      setError("Select at least one student.");
      return;
    }
    setError(null);
    setSuccess(null);
    setPasswordError(null);
    setConfirmPassword("");
    setPendingSubmit(scope);
  };

  const closePasswordConfirm = () => {
    if (verifyingPassword) return;
    setPendingSubmit(null);
    setConfirmPassword("");
    setPasswordError(null);
  };

  const confirmAndSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!pendingSubmit) return;
    if (!confirmPassword.trim()) {
      setPasswordError("Enter your account password to continue.");
      return;
    }
    const user = auth.currentUser;
    if (!user?.email) {
      setPasswordError("Your session cannot be re-authenticated. Please sign in again.");
      return;
    }

    setVerifyingPassword(true);
    setPasswordError(null);
    try {
      await reauthenticateWithCredential(
        user,
        EmailAuthProvider.credential(user.email, confirmPassword)
      );
      const scope = pendingSubmit;
      setPendingSubmit(null);
      setConfirmPassword("");
      if (scope === "all") await submitAllClassWise();
      else await submitSelected();
    } catch (err) {
      const code = (err as { code?: string }).code;
      setPasswordError(
        code === "auth/wrong-password" || code === "auth/invalid-credential"
          ? "Incorrect password. Please try again."
          : code === "auth/too-many-requests"
            ? "Too many attempts. Wait a moment and try again."
            : err instanceof Error
              ? err.message
              : "Could not verify your password."
      );
    } finally {
      setVerifyingPassword(false);
    }
  };

  const submitAllClassWise = async () => {
    if (!fromClass) { setError("Select a source class first."); return; }
    if (!targetYearId) { setError("Select a target academic year."); return; }
    if (filteredStudents.length === 0) { setError("No students found for the selected class."); return; }

    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const studentIds = filteredStudents.map((s) => s.id);
      const data = await adminApiRequest<{ ok: boolean; count: number; message?: string }>("/api/admin/promotions", {
        method: "POST",
        body: JSON.stringify({
          promotionType: tab as PromotionType,
          academicYearId: targetYearId,
          studentIds,
          fromClass,
          fromSection,
          toClass: resolvedToClass,
          toSection: resolvedToSection,
          feeBalanceCarryForward: feeCarryForward,
          notes: notes || `Class-wise ${tab} from ${fromClass}`
        })
      });
      if (data.ok) {
        resetForm();
        setSuccess(data.message ?? `Submitted ${data.count} student(s) for super-admin approval.`);
        fetchStudents();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Promotion failed");
    } finally {
      setLoading(false);
    }
  };

  const submitSelected = async () => {
    if (selectedStudentIds.size === 0) { setError("Select at least one student."); return; }
    if (!targetYearId) { setError("Select a target academic year."); return; }

    setLoading(true);
    setError(null);
    setSuccess(null);
    try {
      const data = await adminApiRequest<{ ok: boolean; count: number; message?: string }>("/api/admin/promotions", {
        method: "POST",
        body: JSON.stringify({
          promotionType: tab as PromotionType,
          academicYearId: targetYearId,
          studentIds: Array.from(selectedStudentIds),
          fromClass,
          fromSection,
          toClass: resolvedToClass,
          toSection: resolvedToSection,
          feeBalanceCarryForward: feeCarryForward,
          notes: notes || `Selected ${tab} from ${fromClass}`
        })
      });
      if (data.ok) {
        resetForm();
        setSuccess(data.message ?? `Submitted ${data.count} student(s) for super-admin approval.`);
        fetchStudents();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Promotion failed");
    } finally {
      setLoading(false);
    }
  };

  const handlePromoteAllClassWise = () => openPasswordConfirm("all");
  const handlePromoteSelected = () => openPasswordConfirm("selected");

  useEffect(() => {
    if (tab === "history" && canView) fetchHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, historyFilter, canView, selectedYear?.id]);

  if (!canView) {
    return (
      <>
        <PageHeader title="Promotion" description="Manage student class promotions, section changes, and holds." />
        <AccessNotice />
      </>
    );
  }

  const tabs: { key: Tab; label: string; icon: typeof GraduationCap }[] = [
    { key: "promote", label: "Promote", icon: GraduationCap },
    { key: "demote", label: "Demote", icon: ArrowDown },
    { key: "detain", label: "Detain / Hold", icon: Ban },
    { key: "section", label: "Section Change", icon: ArrowUpDown },
    { key: "history", label: "History", icon: History }
  ];

  return (
    <>
      <PageHeader
        title="Promotion"
        description={
          selectedYear
            ? `Managing promotions for ${selectedYear.name}`
            : "Select an academic year to begin promotions"
        }
      />

      <div className="flex flex-wrap gap-2 px-4 pt-4 md:px-7">
        {tabs.filter(Boolean).map((t) => {
          const active = tab === t.key;
          const Icon = t.icon ?? Circle;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => { setTab(t.key); resetForm(); }}
              className={`inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold transition ${
                active
                  ? "bg-[#2d3094] text-white shadow-sm"
                  : "bg-white text-[#475067] ring-1 ring-[#e3e6f0] hover:bg-[#f3f4fb]"
              }`}
            >
              <Icon size={16} />
              {t.label}
            </button>
          );
        })}
      </div>

      <section className="space-y-5 p-4 md:p-7">
        {error && (
          <div className="rounded-2xl border border-[#ffd5da] bg-[#ffebed] px-4 py-3 text-sm font-semibold text-[#c83f4d]">{error}</div>
        )}
        {success && (
          <div className="rounded-2xl border border-[#c8f0dc] bg-[#e6f8ef] px-4 py-3 text-sm font-semibold text-[#0f8d52]">{success}</div>
        )}

        {tab !== "history" && (
          <div className="card overflow-hidden p-5 md:p-6">
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-extrabold text-[#1f2136]">
                  {tab === "promote" && "Promote Students"}
                  {tab === "demote" && "Demote Students"}
                  {tab === "detain" && "Detain / Hold Students"}
                  {tab === "section" && "Change Section"}
                </h3>
                <p className="mt-1 text-sm font-medium text-[#7d86a8]">
                  {tab === "promote" && "Move students exactly one class forward. Target class is locked."}
                  {tab === "demote" && "Move students exactly one class back. Target class is locked."}
                  {tab === "detain" && "Retain students in their current class."}
                  {tab === "section" && "Change section within the same class."}
                </p>
                <p className="mt-2 inline-flex items-center gap-2 rounded-xl bg-[#fff7e5] px-3 py-1.5 text-xs font-bold text-[#b8860b]">
                  <Clock size={13} /> Super-admin approval required — classes change only after approval.
                </p>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-4">
              <label className="space-y-1 text-sm font-semibold text-[#303247]">
                <span>From Class</span>
                <select className="field" value={fromClass} onChange={(e) => { setFromClass(e.target.value); setFromSection(""); setSelectedStudentIds(new Set()); setSelectAll(false); }}>
                  <option value="">Select class</option>
                  {CLASS_SELECTOR_CLASSES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-sm font-semibold text-[#303247]">
                <span>From Section</span>
                <select className="field" value={fromSection} onChange={(e) => setFromSection(e.target.value)}>
                  <option value="">All sections</option>
                  {(fromClass ? sectionsFor(fromClass) : ["A", "B", "C", "D"]).map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              {(tab === "promote" || tab === "demote") && (
                <>
                  <div className="space-y-1 text-sm font-semibold text-[#303247]">
                    <span>New Class</span>
                    <div className="field flex items-center justify-between bg-[#f7f8fd] text-[#5f6888]">
                      <span>
                        {resolvedToClass
                          ? CLASS_LABELS[resolvedToClass] ?? resolvedToClass
                          : fromClass
                            ? "No class available"
                            : "Select a class"}
                      </span>
                      <LockKeyhole size={14} className="text-[#9aa3c0]" />
                    </div>
                  </div>
                  <label className="space-y-1 text-sm font-semibold text-[#303247]">
                    <span>To Section</span>
                    <select className="field" value={toSection} onChange={(e) => setToSection(e.target.value)}>
                      <option value="">Keep current</option>
                      {sectionsFor(resolvedToClass || fromClass || "1").map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </label>
                </>
              )}
              {tab === "section" && (
                <>
                  <label className="space-y-1 text-sm font-semibold text-[#303247]">
                    <span>New Section</span>
                    <select className="field" value={toSection} onChange={(e) => setToSection(e.target.value)} required>
                      <option value="">Select section</option>
                      {sectionsFor(fromClass || "1").map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </label>
                  <div />
                </>
              )}
              {tab === "detain" && (
                <>
                  <div className="text-sm font-medium text-[#7d86a8] pt-6">Students will remain in their current class.</div>
                  <div />
                </>
              )}
            </div>

            <div className="mt-4 grid gap-4 md:grid-cols-3">
              <label className="space-y-1 text-sm font-semibold text-[#303247]">
                <span>Target Academic Year</span>
                <select className="field" value={targetYearId} onChange={(e) => setTargetYearId(e.target.value)}>
                  {years.length === 0 && <option value="">No years available</option>}
                  {years.map((y: AcademicYear) => (
                    <option key={y.id} value={y.id ?? ""}>{y.name}{y.isActive ? " (Active)" : ""}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-sm font-semibold text-[#303247]">
                <span>Notes</span>
                <input className="field" placeholder="Reason for promotion..." value={notes} onChange={(e) => setNotes(e.target.value)} />
              </label>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-sm font-semibold text-[#303247] cursor-pointer">
                <input type="checkbox" className="h-5 w-5 rounded border-[#dfe3f1] accent-[#3033a1]" checked={feeCarryForward} onChange={(e) => setFeeCarryForward(e.target.checked)} />
                Carry forward fee balance
              </label>
            </div>

            {fromClass && (
              <div className="mt-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="relative flex-1 max-w-xs">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8490b9]" />
                    <input
                      className="field pl-9"
                      placeholder="Search students..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                    />
                  </div>
                  <div className="flex items-center gap-2 text-sm font-medium text-[#7d86a8]">
                    <Users size={16} />
                    {filteredStudents.length} student(s)
                  </div>
                </div>

                {loading ? (
                  <div className="flex items-center justify-center gap-2 p-8 text-sm font-semibold text-[#7d86a8]">
                    <Loader2 size={18} className="animate-spin" />
                    Loading students...
                  </div>
                ) : filteredStudents.length === 0 ? (
                  <div className="p-8 text-center text-sm font-medium text-[#7d86a8]">
                    {students.length === 0 ? "No students found. Select a class to load students." : "No students match the current filters."}
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-[#edf0f7]">
                    <table className="w-full min-w-[600px] text-left text-sm">
                      <thead className="border-b border-[#edf0f7] bg-[#f7f8fd]">
                        <tr>
                          <th className="w-10 px-4 py-3">
                            <input
                              type="checkbox"
                              className="h-4 w-4 rounded border-[#dfe3f1] accent-[#3033a1]"
                              checked={selectAll && filteredStudents.length > 0}
                              onChange={toggleSelectAll}
                            />
                          </th>
                          <th className="px-4 py-3 text-xs font-bold uppercase tracking-[0.03em] text-[#6f7898]">Adm No.</th>
                          <th className="px-4 py-3 text-xs font-bold uppercase tracking-[0.03em] text-[#6f7898]">Name</th>
                          <th className="px-4 py-3 text-xs font-bold uppercase tracking-[0.03em] text-[#6f7898]">Class</th>
                          <th className="px-4 py-3 text-xs font-bold uppercase tracking-[0.03em] text-[#6f7898]">Father</th>
                          <th className="px-4 py-3 text-xs font-bold uppercase tracking-[0.03em] text-[#6f7898]">Fee Due</th>
                          <th className="px-4 py-3 text-right text-xs font-bold uppercase tracking-[0.03em] text-[#6f7898]">
                            {tab === "promote" && "→ " + (resolvedToClass || "?")}
                            {tab === "demote" && "→ " + (resolvedToClass || "?")}
                            {tab === "detain" && "Stay"}
                            {tab === "section" && "→ " + (resolvedToSection || "?")}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredStudents.map((student) => (
                          <tr key={student.id} className="border-b border-[#edf0f7] last:border-b-0 hover:bg-[#fafbff]">
                            <td className="px-4 py-3">
                              <input
                                type="checkbox"
                                className="h-4 w-4 rounded border-[#dfe3f1] accent-[#3033a1]"
                                checked={selectedStudentIds.has(student.id)}
                                onChange={() => toggleStudent(student.id)}
                              />
                            </td>
                            <td className="px-4 py-3 font-bold text-[#303247]">{student.admissionNumber}</td>
                            <td className="px-4 py-3 font-semibold text-[#303247]">{student.studentName}</td>
                            <td className="px-4 py-3 font-medium text-[#7d86a8]">{student.class}-{student.section}</td>
                            <td className="px-4 py-3 font-medium text-[#7d86a8]">{student.fatherName || "--"}</td>
                            <td className="px-4 py-3 font-medium text-[#7d86a8]">
                              {student.totalFeesDue ? `₹${student.totalFeesDue.toLocaleString("en-IN")}` : "—"}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <span className="inline-flex items-center gap-1 text-xs font-bold text-[#3033a1]">
                                {tab === "promote" && <><ArrowRight size={14} /> {resolvedToClass || "?"}{resolvedToSection ? "-" + resolvedToSection : ""}</>}
                                {tab === "demote" && <><ArrowDown size={14} /> {resolvedToClass || "?"}{resolvedToSection ? "-" + resolvedToSection : ""}</>}
                                {tab === "detain" && <><Ban size={14} /> Same class</>}
                                {tab === "section" && <><ArrowUpDown size={14} /> {resolvedToSection || "?"}</>}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="mt-4 flex flex-wrap gap-3">
                  {canCreate && (
                    <>
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={handlePromoteAllClassWise}
                        disabled={loading || !fromClass || filteredStudents.length === 0}
                      >
                        {loading ? <Loader2 size={16} className="animate-spin" /> : <ListRestart size={16} />}
                        {tab === "promote" && ` Promote All (${filteredStudents.length})`}
                        {tab === "demote" && ` Demote All (${filteredStudents.length})`}
                        {tab === "detain" && ` Detain All (${filteredStudents.length})`}
                        {tab === "section" && ` Change All (${filteredStudents.length})`}
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={handlePromoteSelected}
                        disabled={loading || selectedStudentIds.size === 0}
                      >
                        {loading ? <Loader2 size={16} className="animate-spin" /> : <Users size={16} />}
                        Process Selected ({selectedStudentIds.size})
                      </button>
                    </>
                  )}
                  <button type="button" className="btn-secondary" onClick={resetForm}>
                    <RotateCcw size={16} /> Reset
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "history" && (
          <div className="card overflow-hidden p-5 md:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-extrabold text-[#1f2136]">Promotion History</h3>
                <p className="mt-1 text-sm font-medium text-[#7d86a8]">Past promotions, demotions, detentions, and section changes.</p>
              </div>
              <div className="flex items-center gap-2">
                <SlidersHorizontal size={16} className="text-[#8490b9]" />
                <select className="field max-w-[160px]" value={historyFilter} onChange={(e) => setHistoryFilter(e.target.value)}>
                  <option value="">All classes</option>
                  {CLASS_SELECTOR_CLASSES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
                <button type="button" className="btn-secondary" onClick={fetchHistory}>
                  <RotateCcw size={15} /> Refresh
                </button>
              </div>
            </div>

            {loading ? (
              <div className="flex items-center justify-center gap-2 p-8 text-sm font-semibold text-[#7d86a8]">
                <Loader2 size={18} className="animate-spin" /> Loading history...
              </div>
            ) : history.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-10 text-center">
                <span className="grid h-14 w-14 place-items-center rounded-2xl bg-[#eef0ff] text-[#3033a1]">
                  <History size={26} />
                </span>
                <h2 className="mt-4 text-lg font-extrabold text-[#1f2136]">No promotion records yet</h2>
                <p className="mt-1 text-sm font-medium text-[#7d86a8]">Promotions will appear here once processed.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-left text-sm">
                  <thead className="border-b border-[#edf0f7] bg-[#f7f8fd]">
                    <tr>
                      <th className="px-4 py-3 text-xs font-bold uppercase tracking-[0.03em] text-[#6f7898]">Date</th>
                      <th className="px-4 py-3 text-xs font-bold uppercase tracking-[0.03em] text-[#6f7898]">Student</th>
                      <th className="px-4 py-3 text-xs font-bold uppercase tracking-[0.03em] text-[#6f7898]">From</th>
                      <th className="px-4 py-3 text-xs font-bold uppercase tracking-[0.03em] text-[#6f7898]">To</th>
                      <th className="px-4 py-3 text-xs font-bold uppercase tracking-[0.03em] text-[#6f7898]">Type</th>
                      <th className="px-4 py-3 text-xs font-bold uppercase tracking-[0.03em] text-[#6f7898]">Fee CF</th>
                      <th className="px-4 py-3 text-xs font-bold uppercase tracking-[0.03em] text-[#6f7898]">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((rec) => (
                      <tr key={rec.id} className="border-b border-[#edf0f7] last:border-b-0 hover:bg-[#fafbff]">
                        <td className="px-4 py-3 text-xs font-medium text-[#7d86a8]">{formatDate(rec.createdAt)}</td>
                        <td className="px-4 py-3">
                          <p className="font-bold text-[#303247]">{rec.studentName}</p>
                          <p className="text-xs text-[#7d86a8]">#{rec.admissionNumber}</p>
                        </td>
                        <td className="px-4 py-3 font-medium text-[#7d86a8]">{rec.fromClass}-{rec.fromSection}</td>
                        <td className="px-4 py-3 font-medium text-[#7d86a8]">
                          {rec.toClass ? `${rec.toClass}${rec.toSection ? "-" + rec.toSection : ""}` : "—"}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${
                            rec.promotionType === "promote" ? "bg-[#e6f8ef] text-[#0f8d52]" :
                            rec.promotionType === "demote" ? "bg-[#ffebed] text-[#c83f4d]" :
                            rec.promotionType === "detain" ? "bg-[#fff7e5] text-[#b8860b]" :
                            "bg-[#eef6ff] text-[#3069a1]"
                          }`}>
                            {rec.promotionType === "promote" && <GraduationCap size={12} />}
                            {rec.promotionType === "demote" && <ArrowDown size={12} />}
                            {rec.promotionType === "detain" && <Ban size={12} />}
                            {rec.promotionType === "section_change" && <ArrowUpDown size={12} />}
                            {rec.promotionType === "promote" ? "Promoted" : rec.promotionType === "demote" ? "Demoted" : rec.promotionType === "detain" ? "Detained" : "Section"}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-medium text-[#7d86a8]">
                          {rec.feeBalanceCarriedForward > 0 ? `₹${rec.feeBalanceCarriedForward.toLocaleString("en-IN")}` : "—"}
                        </td>
                        <td className="px-4 py-3"><StatusBadge status={rec.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      {pendingSubmit && (
        <OverlayPortal>
          <div
            className="fixed inset-0 z-[110] grid place-items-center bg-black/45 p-4"
            onClick={closePasswordConfirm}
            role="presentation"
          >
            <form
              className="card w-full max-w-md p-6"
              onClick={(e) => e.stopPropagation()}
              onSubmit={confirmAndSubmit}
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="promotion-confirm-title"
              aria-describedby="promotion-confirm-desc"
            >
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#fff7e5] text-[#b8860b]">
                  <LockKeyhole size={18} />
                </span>
                <h2 id="promotion-confirm-title" className="text-base font-extrabold text-[#1f2136]">
                  Confirm with your password
                </h2>
              </div>
              <p id="promotion-confirm-desc" className="mt-3 text-sm font-medium text-[#5f6888]">
                Submit{" "}
                <b>
                  {pendingSubmit === "all" ? filteredStudents.length : selectedStudentIds.size} student(s)
                </b>{" "}
                for {tab === "section" ? "section change" : tab} from{" "}
                <b>
                  {CLASS_LABELS[fromClass] ?? fromClass}
                  {fromSection ? `-${fromSection}` : ""}
                </b>
                . Classes change only after super-admin approval.
              </p>
              <label className="mt-4 block space-y-1 text-sm font-semibold text-[#303247]">
                <span>Account password</span>
                <input
                  type="password"
                  className="field"
                  autoComplete="current-password"
                  value={confirmPassword}
                  onChange={(e) => { setConfirmPassword(e.target.value); setPasswordError(null); }}
                  placeholder="Enter your password"
                  autoFocus
                  disabled={verifyingPassword || loading}
                />
              </label>
              {passwordError && (
                <p className="mt-2 rounded-xl border border-[#ffd5da] bg-[#ffebed] px-3 py-2 text-xs font-bold text-[#c83f4d]">
                  {passwordError}
                </p>
              )}
              <p className="mt-3 text-xs font-medium text-[#7d86a8]">
                Your password is used only to re-authenticate this sensitive action.
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={closePasswordConfirm}
                  disabled={verifyingPassword || loading}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={verifyingPassword || loading || !confirmPassword.trim()}
                >
                  {verifyingPassword || loading ? <Loader2 size={16} className="animate-spin" /> : <LockKeyhole size={16} />}
                  {verifyingPassword ? "Verifying…" : loading ? "Submitting…" : "Confirm & submit"}
                </button>
              </div>
            </form>
          </div>
        </OverlayPortal>
      )}
    </>
  );
}
