"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Loader2, Search, UserCheck, X } from "lucide-react";
import { adminApiRequest } from "@/lib/adminApiClient";
import { CLASS_LABELS, CLASS_SELECTOR_CLASSES } from "@/lib/studentClasses";
import { useClassSections } from "@/lib/useClassSections";

export type StudentPickerOption = {
  id: string;
  admissionNumber?: string;
  studentName: string;
  class?: string;
  section?: string;
  fatherName?: string;
  fatherPhone?: string;
  phone?: string;
  totalFeeAmount?: number;
  totalFeesPaid?: number;
  totalFeesDue?: number;
  feeStatus?: string;
};

type StudentSearchPickerProps = {
  academicYearId: string;
  value: string;
  onSelect: (student: StudentPickerOption | null) => void;
  selectedStudent?: StudentPickerOption | null;
  placeholder?: string;
  showClassFilter?: boolean;
  showDueBadge?: boolean;
  disabled?: boolean;
  label?: string;
  required?: boolean;
};

export function StudentSearchPicker({
  academicYearId,
  value,
  onSelect,
  selectedStudent: controlledSelected,
  placeholder = "Type student name, admission no., or parent phone...",
  showClassFilter = false,
  showDueBadge = true,
  disabled = false,
  label,
  required = false
}: StudentSearchPickerProps) {
  const { sectionsFor } = useClassSections();
  const [query, setQuery] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [sectionFilter, setSectionFilter] = useState("");
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<StudentPickerOption[]>([]);
  const [internalSelected, setInternalSelected] = useState<StudentPickerOption | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const requestSeq = useRef(0);

  const selected = controlledSelected !== undefined ? controlledSelected : internalSelected;
  const availableSections = classFilter ? sectionsFor(classFilter) : [];

  useEffect(() => {
    if (!classFilter) setSectionFilter("");
    else if (sectionFilter && !availableSections.includes(sectionFilter)) setSectionFilter("");
  }, [classFilter, sectionFilter, availableSections]);

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  useEffect(() => {
    if (!value) {
      setInternalSelected(null);
      return;
    }
    if (controlledSelected && controlledSelected.id === value) return;
    if (internalSelected?.id === value) return;
    adminApiRequest<{ success?: boolean; data?: Record<string, unknown> }>(
      `/api/admin/students/${encodeURIComponent(value)}`
    )
      .then((res) => {
        const d = res.data;
        if (!d) return;
        setInternalSelected({
          id: value,
          admissionNumber: String(d.admissionNumber || d.admissionNo || ""),
          studentName: String(d.studentName || "Student"),
          class: String(d.class || ""),
          section: String(d.section || ""),
          fatherName: String(d.fatherName || ""),
          fatherPhone: String(d.fatherPhone || ""),
          phone: String(d.phone || ""),
          totalFeeAmount: Number(d.totalFeeAmount || 0),
          totalFeesPaid: Number(d.totalFeesPaid || 0),
          totalFeesDue: Number(d.totalFeesDue || 0),
          feeStatus: String(d.feeStatus || "")
        });
      })
      .catch(() => undefined);
  }, [value, controlledSelected, internalSelected?.id]);

  useEffect(() => {
    if (!open || !academicYearId) return;
    const seq = ++requestSeq.current;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          academicYearId,
          pageSize: "20"
        });
        if (query.trim()) params.set("q", query.trim());
        if (classFilter) params.set("class", classFilter);
        if (sectionFilter) params.set("section", sectionFilter);
        const res = await adminApiRequest<{ success?: boolean; data?: StudentPickerOption[] }>(
          `/api/admin/students?${params.toString()}`
        );
        if (requestSeq.current === seq) {
          setResults(Array.isArray(res.data) ? res.data : []);
        }
      } catch {
        if (requestSeq.current === seq) setResults([]);
      } finally {
        if (requestSeq.current === seq) setLoading(false);
      }
    }, 220);
    return () => window.clearTimeout(timer);
  }, [open, academicYearId, query, classFilter, sectionFilter]);

  function choose(student: StudentPickerOption) {
    setInternalSelected(student);
    setOpen(false);
    setQuery("");
    onSelect(student);
  }

  function clear() {
    setInternalSelected(null);
    setQuery("");
    onSelect(null);
    setOpen(true);
  }

  return (
    <div ref={rootRef} className="relative space-y-2">
      {label && (
        <span className="block text-sm font-semibold text-foreground">
          {label}
          {required ? " *" : ""}
        </span>
      )}

      {selected && value ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 px-3.5 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary text-white">
              <UserCheck size={16} />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold text-foreground">
                {selected.studentName}
                {selected.admissionNumber ? ` (${selected.admissionNumber})` : ""}
              </p>
              <p className="truncate text-xs font-medium text-muted-foreground">
                {selected.class ? `Class ${CLASS_LABELS[selected.class] ?? selected.class}` : "Student"}
                {selected.section ? ` - ${selected.section}` : ""}
                {selected.fatherName ? ` · C/o ${selected.fatherName}` : ""}
                {showDueBadge && typeof selected.totalFeesDue === "number"
                  ? ` · Due ₹${Math.max(0, selected.totalFeesDue).toLocaleString("en-IN")}`
                  : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={disabled}
            onClick={clear}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-bold text-foreground hover:bg-muted disabled:opacity-50"
          >
            <X size={13} /> Change
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          {showClassFilter && (
            <div className="grid grid-cols-2 gap-2">
              <select
                value={classFilter}
                onChange={(e) => {
                  setClassFilter(e.target.value);
                  setOpen(true);
                }}
                disabled={disabled || !academicYearId}
                className="field text-xs"
                aria-label="Filter student search by class"
              >
                <option value="">All Classes</option>
                {CLASS_SELECTOR_CLASSES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
              <select
                value={sectionFilter}
                onChange={(e) => {
                  setSectionFilter(e.target.value);
                  setOpen(true);
                }}
                disabled={disabled || !classFilter || !academicYearId}
                className="field text-xs"
                aria-label="Filter student search by section"
              >
                <option value="">All Sections</option>
                {availableSections.map((sec) => (
                  <option key={sec} value={sec}>
                    Section {sec}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="relative">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={query}
              disabled={disabled || !academicYearId}
              onFocus={() => setOpen(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setOpen(true);
              }}
              placeholder={academicYearId ? placeholder : "Select an academic year first"}
              className="field !pl-9 pr-8"
              aria-label={label || "Search student"}
            />
            {loading && (
              <Loader2 size={15} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-primary" />
            )}
          </div>
        </div>
      )}

      {open && academicYearId && (!selected || !value) && (
        <div className="absolute left-0 right-0 z-40 mt-1 max-h-72 overflow-y-auto rounded-2xl border border-border bg-card p-1.5 shadow-xl">
          {loading && results.length === 0 ? (
            <div className="flex items-center justify-center gap-2 p-4 text-xs font-semibold text-muted-foreground">
              <Loader2 size={14} className="animate-spin" /> Searching students...
            </div>
          ) : results.length === 0 ? (
            <p className="p-4 text-center text-xs font-semibold text-muted-foreground">
              No matching students found{query.trim() ? ` for "${query.trim()}"` : ""}.
            </p>
          ) : (
            results.map((student) => {
              const isSelected = student.id === value;
              const due = Math.max(0, Number(student.totalFeesDue ?? 0));
              return (
                <button
                  key={student.id}
                  type="button"
                  onClick={() => choose(student)}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition ${
                    isSelected ? "bg-primary/10 text-primary" : "hover:bg-muted"
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-foreground">
                      {student.studentName}
                      {student.admissionNumber ? (
                        <span className="ml-1.5 font-mono text-xs font-semibold text-muted-foreground">
                          #{student.admissionNumber}
                        </span>
                      ) : null}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {student.class ? `Class ${CLASS_LABELS[student.class] ?? student.class}` : "—"}
                      {student.section ? `-${student.section}` : ""}
                      {student.fatherName ? ` · ${student.fatherName}` : ""}
                      {student.fatherPhone || student.phone ? ` · ${student.fatherPhone || student.phone}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {showDueBadge && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          due > 0 ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {due > 0 ? `Due ₹${due.toLocaleString("en-IN")}` : "Settled"}
                      </span>
                    )}
                    {isSelected && <Check size={14} className="text-primary" />}
                  </div>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
