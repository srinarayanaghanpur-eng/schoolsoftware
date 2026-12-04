"use client";

import { PageHeader } from "@/components/PageHeader";
import { useAdminSession } from "@/components/AdminSessionContext";
import { useAcademicYears } from "@/components/AcademicYearContext";
import { usePopup } from "@/components/CenterPopup";
import { PaginationControls } from "@/components/PaginationControls";
import { StudentSearchPicker, type StudentPickerOption } from "@/components/StudentSearchPicker";
import { adminApiRequest, AdminApiError } from "@/lib/adminApiClient";
import { openInternalRoute } from "@/lib/desktopBridge";
import { toLocalDateKey } from "@/lib/dateKeyUtils";
import { CLASS_LABELS, CLASS_SELECTOR_CLASSES } from "@/lib/studentClasses";
import { useClassSections } from "@/lib/useClassSections";
import { formatLabel } from "@sri-narayana/shared";
import { Plus, X, Search, FileText, Eye, Printer, Trash2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";

type Certificate = {
  id: string;
  certificateType: string;
  certificateNumber: string;
  studentId: string;
  studentName: string;
  className: string;
  section?: string;
  issueDate: string;
  status: string;
  issuedByName?: string;
  remarks?: string;
  printCount?: number;
};

const CERT_TYPES = [
  { value: "transfer", label: "Transfer Certificate" },
  { value: "character", label: "Character Certificate" },
  { value: "bonafide", label: "Bonafide Certificate" },
  { value: "studyConductDob", label: "Study, Conduct & DOB Certificate" },
  { value: "conduct", label: "Conduct Certificate" },
  { value: "general", label: "General Certificate" }
];

const typeStyles: Record<string, string> = {
  studyConductDob: "bg-teal-100 text-teal-700 dark:bg-teal-900/30 dark:text-teal-400",
  transfer: "bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-400",
  character: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400",
  bonafide: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400",
  conduct: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
  general: "bg-gray-100 text-gray-700 dark:bg-gray-900/30 dark:text-gray-400"
};

const statusStyles: Record<string, string> = {
  draft: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
  issued: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400",
  cancelled: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400"
};

const PAGE_SIZE = 25;

const createEmptyForm = () => ({
  certificateType: "bonafide",
  certificateNumber: "",
  studentId: "",
  studentName: "",
  className: "",
  section: "",
  issueDate: toLocalDateKey(new Date()),
  template: "default",
  conduct: "Good",
  reason: "",
  leavingDate: "",
  workingDays: "",
  attendedDays: "",
  issuedByName: "",
  remarks: ""
});

export default function CertificatesPage() {
  const { hasPermission } = useAdminSession();
  const { selectedYear } = useAcademicYears();
  const popup = usePopup();
  const { sectionsFor } = useClassSections();

  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState<StudentPickerOption | null>(null);
  const [form, setForm] = useState(createEmptyForm);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      const params = new URLSearchParams();
      if (selectedYear?.id) params.set("academicYearId", selectedYear.id);
      if (typeFilter) params.set("type", typeFilter);
      if (statusFilter) params.set("status", statusFilter);
      const data = await adminApiRequest<{ certificates: Certificate[] }>(`/api/admin/certificates?${params}`);
      setCertificates(data.certificates || []);
      setPage(0);
    } catch (e) {
      setCertificates([]);
      setError(e instanceof AdminApiError ? e.message : "Failed to load certificates");
    } finally {
      setLoading(false);
    }
  }, [selectedYear?.id, typeFilter, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSelectStudent = (student: StudentPickerOption | null) => {
    setSelectedStudent(student);
    setForm((prev) => ({
      ...prev,
      studentId: student?.id || "",
      studentName: student?.studentName || "",
      className: student?.class || "",
      section: student?.section || ""
    }));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.studentId.trim() || !form.studentName.trim() || !form.className.trim()) {
      setError("Select a student before issuing a certificate.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const extraData: Record<string, unknown> = {};
      if (form.conduct.trim()) extraData.conduct = form.conduct.trim();
      if (form.reason.trim()) extraData.reason = form.reason.trim();
      if (form.leavingDate.trim()) extraData.leavingDate = form.leavingDate.trim();
      if (form.workingDays.trim()) extraData.daysTotal = form.workingDays.trim();
      if (form.attendedDays.trim()) extraData.daysAttended = form.attendedDays.trim();

      await adminApiRequest("/api/admin/certificates", {
        method: "POST",
        body: JSON.stringify({
          certificateType: form.certificateType,
          certificateNumber: form.certificateNumber,
          studentId: form.studentId,
          studentName: form.studentName,
          className: form.className,
          section: form.section,
          issueDate: form.issueDate,
          template: form.template,
          issuedByName: form.issuedByName,
          remarks: form.remarks,
          academicYearId: selectedYear?.id || "",
          data: extraData
        })
      });
      popup.success("Certificate issued.");
      setShowForm(false);
      setSelectedStudent(null);
      setForm(createEmptyForm());
      await load();
    } catch (e) {
      const msg = e instanceof AdminApiError ? e.message : "Failed to create certificate";
      setError(msg);
      popup.error("Unable to issue certificate", msg);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (cert: Certificate) => {
    const confirmed = await popup.confirm(
      "Delete certificate?",
      `Delete ${formatLabel(cert.certificateType)} (${cert.certificateNumber}) for ${cert.studentName}? This cannot be undone.`,
      { okLabel: "Delete", danger: true }
    );
    if (!confirmed) return;
    try {
      await adminApiRequest(`/api/admin/certificates/${cert.id}`, { method: "DELETE" });
      popup.success("Certificate deleted.");
      await load();
    } catch (e) {
      const msg = e instanceof AdminApiError ? e.message : "Failed to delete certificate";
      setError(msg);
      popup.error("Delete failed", msg);
    }
  };

  const markIssued = async (id: string) => {
    try {
      await adminApiRequest(`/api/admin/certificates/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "issued" })
      });
      popup.success("Marked as issued.");
      await load();
    } catch (e) {
      const msg = e instanceof AdminApiError ? e.message : "Failed to mark issued";
      setError(msg);
      popup.error("Update failed", msg);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return certificates.filter(
      (c) =>
        !q ||
        c.studentName.toLowerCase().includes(q) ||
        c.certificateNumber.toLowerCase().includes(q) ||
        c.className.toLowerCase().includes(q)
    );
  }, [certificates, search]);

  useEffect(() => {
    setPage(0);
  }, [search]);

  const paged = useMemo(
    () => filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE),
    [filtered, page]
  );

  if (!hasPermission("certificates.view")) {
    return (
      <section className="p-7">
        <div className="card p-5 font-semibold text-red-500">Access denied.</div>
      </section>
    );
  }

  return (
    <>
      <PageHeader title="Certificates" description="Issue and manage student certificates" />

      <section className="space-y-4 p-4 md:p-7">
        {error && (
          <div className="card border-l-4 border-l-red-500 p-4 text-sm font-semibold text-red-500">{error}</div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-1 flex-wrap items-center gap-3">
            <div className="relative max-w-xs flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                className="field !pl-9"
                placeholder="Search by name, no., class..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select className="field w-auto" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
              <option value="">All Types</option>
              {CERT_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
            <select className="field w-auto" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">All Status</option>
              <option value="draft">Draft</option>
              <option value="issued">Issued</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {hasPermission("settings.view") && (
              <Link href="/admin/templates" className="btn-secondary inline-flex items-center gap-1.5">
                <FileText size={15} /> Template Studio
              </Link>
            )}
            <Link
              href="/admin/certificates/manual-template"
              onClick={(event) => {
                event.preventDefault();
                openInternalRoute("/admin/certificates/manual-template");
              }}
              className="btn-secondary inline-flex items-center gap-1.5"
            >
              <Printer size={15} /> Manual Template
            </Link>
            {hasPermission("certificates.create") && (
              <button className="btn-primary" onClick={() => setShowForm((v) => !v)}>
                {showForm ? <X size={16} /> : <Plus size={16} />} Issue Certificate
              </button>
            )}
          </div>
        </div>

        {showForm && (
          <form onSubmit={submit} className="card space-y-4 p-5">
            <div className="border-b border-border pb-3">
              <h3 className="text-base font-extrabold text-foreground">New Certificate</h3>
              <p className="text-xs text-muted-foreground">
                Search for the student below — parent details, DOB, and admission number load automatically.
              </p>
            </div>

            <div className="max-w-xl">
              <StudentSearchPicker
                value={form.studentId}
                selectedStudent={selectedStudent}
                academicYearId={selectedYear?.id ?? ""}
                label="Select Student *"
                showClassFilter
                onSelect={handleSelectStudent}
              />
              {selectedStudent && (
                <p className="mt-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  Selected: {selectedStudent.studentName} · Adm #{selectedStudent.admissionNumber} · Class{" "}
                  {(selectedStudent.class ? CLASS_LABELS[selectedStudent.class] : "") || selectedStudent.class || "—"}
                  {selectedStudent.section ? `-${selectedStudent.section}` : ""}
                </p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <label className="text-sm font-semibold">
                Certificate Type
                <select
                  className="field mt-1"
                  required
                  value={form.certificateType}
                  onChange={(e) => setForm({ ...form, certificateType: e.target.value })}
                >
                  {CERT_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-semibold">
                Certificate #
                <input
                  className="field mt-1"
                  value={form.certificateNumber}
                  onChange={(e) => setForm({ ...form, certificateNumber: e.target.value })}
                  placeholder="Auto-generated if left blank"
                />
              </label>
              <label className="text-sm font-semibold">
                Issue Date
                <input
                  className="field mt-1"
                  type="date"
                  required
                  value={form.issueDate}
                  onChange={(e) => setForm({ ...form, issueDate: e.target.value })}
                />
              </label>
              <label className="text-sm font-semibold">
                Class
                <select
                  className="field mt-1"
                  required
                  value={form.className}
                  onChange={(e) => setForm({ ...form, className: e.target.value, section: "" })}
                >
                  <option value="">Select class</option>
                  {CLASS_SELECTOR_CLASSES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-semibold">
                Section
                <select
                  className="field mt-1"
                  value={form.section}
                  onChange={(e) => setForm({ ...form, section: e.target.value })}
                >
                  <option value="">All / none</option>
                  {(form.className ? sectionsFor(form.className) : ["A", "B", "C", "D"]).map((sec) => (
                    <option key={sec} value={sec}>
                      {sec}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-semibold">
                Conduct
                <select
                  className="field mt-1"
                  value={form.conduct}
                  onChange={(e) => setForm({ ...form, conduct: e.target.value })}
                >
                  <option value="Good">Good</option>
                  <option value="Excellent">Excellent</option>
                  <option value="Satisfactory">Satisfactory</option>
                </select>
              </label>
              <label className="text-sm font-semibold">
                Reason / Purpose
                <input
                  className="field mt-1"
                  value={form.reason}
                  onChange={(e) => setForm({ ...form, reason: e.target.value })}
                  placeholder="e.g. Scholarship / Higher studies"
                />
              </label>
              <label className="text-sm font-semibold">
                Issued By
                <input
                  className="field mt-1"
                  value={form.issuedByName}
                  onChange={(e) => setForm({ ...form, issuedByName: e.target.value })}
                  placeholder="Principal Name"
                />
              </label>
              <label className="text-sm font-semibold">
                Template
                <select
                  className="field mt-1"
                  value={form.template}
                  onChange={(e) => setForm({ ...form, template: e.target.value })}
                >
                  <option value="default">Default</option>
                  <option value="detailed">Detailed</option>
                </select>
              </label>
              {form.certificateType === "transfer" && (
                <>
                  <label className="text-sm font-semibold">
                    Leaving Date
                    <input
                      className="field mt-1"
                      type="date"
                      value={form.leavingDate}
                      onChange={(e) => setForm({ ...form, leavingDate: e.target.value })}
                    />
                  </label>
                  <label className="text-sm font-semibold">
                    School Working Days
                    <input
                      className="field mt-1"
                      type="number"
                      min="0"
                      value={form.workingDays}
                      onChange={(e) => setForm({ ...form, workingDays: e.target.value })}
                    />
                  </label>
                  <label className="text-sm font-semibold">
                    Days Attended
                    <input
                      className="field mt-1"
                      type="number"
                      min="0"
                      value={form.attendedDays}
                      onChange={(e) => setForm({ ...form, attendedDays: e.target.value })}
                    />
                  </label>
                </>
              )}
              <label className="text-sm font-semibold sm:col-span-2 lg:col-span-3">
                Remarks
                <input
                  className="field mt-1"
                  value={form.remarks}
                  onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                  placeholder="Optional internal or printed note"
                />
              </label>
            </div>

            <div className="flex items-end justify-end gap-3">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setShowForm(false);
                  setSelectedStudent(null);
                  setForm(createEmptyForm());
                }}
              >
                Cancel
              </button>
              <button className="btn-primary" disabled={saving || !form.studentId}>
                {saving ? "Saving..." : "Issue Certificate"}
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <div className="flex items-center justify-center p-12">
            <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="card p-8 text-center text-sm text-muted-foreground">
            {certificates.length === 0 ? "No certificates issued yet." : "No certificates match your filters."}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="card overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-secondary/50 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Certificate #</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Class</th>
                    <th className="px-4 py-3">Issue Date</th>
                    <th className="px-4 py-3">Issued By</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3"></th>
                  </tr>
                </thead>
                <tbody>
                  {paged.map((c) => (
                    <tr key={c.id} className="border-t border-border hover:bg-secondary/20">
                      <td className="px-4 py-3 font-mono text-xs font-bold">{c.certificateNumber}</td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${typeStyles[c.certificateType] || ""}`}>
                          {formatLabel(c.certificateType)}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-semibold">{c.studentName}</td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {(() => {
                          const raw = CLASS_LABELS[c.className] ?? c.className ?? "";
                          const cleaned = raw.replace(/^Class\s+/i, "").trim();
                          return `${raw.match(/^(Nur|Nursery|LKG|UKG|PP)/i) ? raw : `Class ${cleaned}`}${c.section ? `-${c.section}` : ""}`;
                        })()}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{c.issueDate}</td>
                      <td className="px-4 py-3 text-muted-foreground">{c.issuedByName || "-"}</td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${statusStyles[c.status] || ""}`}>
                          {formatLabel(c.status)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          {c.studentId && !(c.certificateType === "bonafide" && Number(c.printCount || 0) > 0) && (
                            <Link
                              href={`/admin/student/${c.studentId}/certificate/${c.id}`}
                              onClick={(event) => {
                                event.preventDefault();
                                openInternalRoute(`/admin/student/${c.studentId}/certificate/${c.id}`);
                              }}
                              className="rounded-lg p-1.5 text-primary hover:bg-primary/10"
                              title="Print certificate"
                            >
                              <Printer size={14} />
                            </Link>
                          )}
                          {c.studentId && c.certificateType === "bonafide" && Number(c.printCount || 0) > 0 && (
                            <span
                              className="rounded-lg p-1.5 text-muted-foreground/40"
                              title="Bonafide already printed — print link expired"
                            >
                              <Printer size={14} />
                            </span>
                          )}
                          {c.status === "draft" && hasPermission("certificates.edit") && (
                            <button
                              onClick={() => void markIssued(c.id)}
                              className="rounded-lg bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary hover:bg-primary/20"
                            >
                              <Eye size={12} className="inline" /> Issue
                            </button>
                          )}
                          {hasPermission("certificates.delete") && (
                            <button
                              onClick={() => void remove(c)}
                              className="rounded-lg p-1.5 text-red-400 hover:bg-red-50 hover:text-red-600"
                              title="Delete certificate"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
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
          </div>
        )}
      </section>
    </>
  );
}
