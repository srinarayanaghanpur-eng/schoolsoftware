"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, IndianRupee, ReceiptText, AlertCircle, Search, UserPlus, Pencil, FileText, X } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { useAdminSession } from "@/components/AdminSessionContext";
import { useAcademicYears } from "@/components/AcademicYearContext";
import { adminApiRequest } from "@/lib/adminApiClient";
import {
  CLASS_SELECTOR_CLASSES,
  CLASS_LABELS,
  classIdToSlug,
  type StudentClassCardConfig
} from "@/lib/studentClasses";

/**
 * Students overview (landing page for /admin/students).
 *
 * Deliberately shows NO student rows and NO active/archived student status —
 * each class has its own strict URL page (e.g. /admin/students/class-1) that
 * owns the student list. This page only:
 *   1. links to every class page
 *   2. shows the latest fee collections at the bottom
 */
type RecentPayment = {
  id: string;
  studentName?: string;
  admissionNumber?: string;
  amountPaid?: number;
  class?: string;
  section?: string;
  receiptNumber?: string;
  paymentType?: string;
  paymentMethod?: string;
  createdAt?: string | number | { toDate?: () => Date };
};

function formatWhen(value: RecentPayment["createdAt"]): string {
  try {
    let date: Date | null = null;
    if (value && typeof value === "object" && typeof value.toDate === "function") {
      date = value.toDate();
    } else if (typeof value === "string" || typeof value === "number") {
      date = new Date(value);
    }
    if (!date || Number.isNaN(date.getTime())) return "—";
    return date.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit"
    });
  } catch {
    return "—";
  }
}

function formatAmount(amount: number | undefined): string {
  const value = Number(amount ?? 0);
  return `₹${value.toLocaleString("en-IN")}`;
}

type SearchStudentResult = {
  id: string;
  studentName?: string;
  admissionNumber?: string;
  class?: string;
  section?: string;
  fatherName?: string;
  phone?: string;
};

export default function StudentsOverviewPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { role, hasPermission: dynamicHasPermission } = useAdminSession();
  const { selectedYear } = useAcademicYears();
  const canViewFees = Boolean(role && dynamicHasPermission( "fees.view"));
  const canCreateStudent = Boolean(role && dynamicHasPermission("students.create"));
  const canEditStudent = Boolean(role && dynamicHasPermission("students.edit"));

  const [fees, setFees] = useState<RecentPayment[]>([]);
  const [feesLoading, setFeesLoading] = useState(false);
  const [feesError, setFeesError] = useState("");
  const [admitClassId, setAdmitClassId] = useState(CLASS_SELECTOR_CLASSES[0]?.id ?? "1");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchStudentResult[]>([]);
  const [searching, setSearching] = useState(false);

  // Support deep links `/admin/students?edit=<id>` by resolving the student's class.
  useEffect(() => {
    const editId = searchParams.get("edit");
    if (!editId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await adminApiRequest<{ success?: boolean; data?: { class?: string } }>(
          `/api/admin/students/${encodeURIComponent(editId)}`
        );
        if (!cancelled && res.data?.class) {
          router.replace(`/admin/students/${classIdToSlug(res.data.class)}?edit=${encodeURIComponent(editId)}`);
        }
      } catch {
        // Ignore invalid edit id
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router, searchParams]);

  // Global debounced search across all classes
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q, pageSize: "8" });
        if (selectedYear?.id) params.set("academicYearId", selectedYear.id);
        const res = await adminApiRequest<{ data?: SearchStudentResult[]; students?: SearchStudentResult[] }>(
          `/api/admin/students?${params.toString()}`
        );
        if (!cancelled) setSearchResults(res.data ?? res.students ?? []);
      } catch {
        if (!cancelled) setSearchResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 280);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery, selectedYear?.id]);

  useEffect(() => {
    if (!canViewFees) return;
    let cancelled = false;
    (async () => {
      setFeesLoading(true);
      try {
        const res = await adminApiRequest<{ success?: boolean; data?: RecentPayment[] }>(
          "/api/admin/payments?pageSize=10"
        );
        if (!cancelled) setFees(res.data ?? []);
      } catch (error) {
        if (!cancelled) {
          setFeesError(error instanceof Error ? error.message : "Unable to load recent fee additions");
        }
      } finally {
        if (!cancelled) setFeesLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [canViewFees]);

  const renderClassCard = (item: StudentClassCardConfig) => (
    <div
      key={item.id}
      className={`group flex min-h-[104px] flex-col rounded-2xl border transition hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(31,33,54,0.12)] ${item.accent.border} ${item.accent.background}`}
    >
      <Link
        href={`/admin/students/${classIdToSlug(item.id)}`}
        className="flex flex-1 items-center justify-between gap-3 p-4 pb-2"
      >
        <div className="min-w-0">
          <div className={`truncate text-sm font-extrabold ${item.accent.text}`}>{item.label}</div>
          <div className="mt-1 text-xs font-semibold text-[#7d86a8]">
            View students · Sections {item.availableSections.join(", ")}
          </div>
        </div>
        <span
          className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/80 text-[#303247] transition group-hover:translate-x-0.5 ${item.accent.text}`}
          aria-hidden="true"
        >
          <ArrowRight size={16} />
        </span>
      </Link>
      {canViewFees && (
        <Link
          href={`/admin/fee-structures?className=${item.id}&add=1`}
          className="mx-4 mb-3 inline-flex w-fit items-center gap-1 rounded-lg bg-white/85 px-2.5 py-1 text-[11px] font-extrabold text-[#303247] ring-1 ring-black/5 transition hover:bg-white"
        >
          <IndianRupee size={12} />
          Fee structure
        </Link>
      )}
    </div>
  );

  return (
    <>
      <PageHeader
        title="Students"
        description="Pick a class to open its student list — every class has its own page (e.g. /admin/students/class-1)."
        action={
          canCreateStudent ? (
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Class for new admission"
                className="field !h-10 !py-1.5 text-sm font-semibold"
                value={admitClassId}
                onChange={(e) => setAdmitClassId(e.target.value)}
              >
                {CLASS_SELECTOR_CLASSES.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
              <Link
                href={`/admin/students/${classIdToSlug(admitClassId)}?add=1`}
                className="btn-primary whitespace-nowrap text-sm"
              >
                <UserPlus size={16} /> Admit Student
              </Link>
            </div>
          ) : undefined
        }
      />

      <section className="space-y-6 p-4 md:p-6 lg:p-8">
        <div className="card p-4 md:p-5">
          <div className="relative">
            <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8490b9]" />
            <input
              type="text"
              className="field pl-10 pr-9"
              placeholder="Quick search student across all classes by name, admission number, or phone…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-[#8490b9] hover:text-[#1f2136]"
                aria-label="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>
          {searchQuery.trim().length >= 2 && (
            <div className="mt-3">
              {searching ? (
                <p className="text-xs font-semibold text-[#7d86a8]">Searching students…</p>
              ) : searchResults.length === 0 ? (
                <p className="text-xs font-semibold text-[#7d86a8]">No students found matching &ldquo;{searchQuery.trim()}&rdquo;.</p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {searchResults.map((st) => {
                    const clsId = String(st.class ?? "1");
                    const clsSlug = classIdToSlug(clsId);
                    return (
                      <div
                        key={st.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-[#e7eaf6] bg-[#fafbff] px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <Link
                            href={`/admin/student/${st.id}`}
                            className="block truncate text-sm font-extrabold text-[#1f2136] hover:text-[#3033a1]"
                          >
                            {st.studentName || "Student"}
                          </Link>
                          <p className="truncate text-xs font-semibold text-[#7d86a8]">
                            {st.admissionNumber || "—"} · {CLASS_LABELS[clsId] ?? clsId}
                            {st.section ? `-${st.section}` : ""}
                            {st.fatherName ? ` · S/o ${st.fatherName}` : ""}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <Link
                            href={`/admin/admission-form/${st.id}`}
                            className="rounded-lg border border-[#dfe3f2] bg-white px-2 py-1 text-xs font-bold text-[#303247] hover:bg-[#eef0fb]"
                            title="Admission Form / Print"
                          >
                            <FileText size={13} className="inline" />
                          </Link>
                          {canEditStudent && (
                            <Link
                              href={`/admin/students/${clsSlug}?edit=${st.id}`}
                              className="rounded-lg border border-[#dfe3f2] bg-white px-2.5 py-1 text-xs font-bold text-[#3033a1] hover:bg-[#eef0fb]"
                              title="Edit student"
                            >
                              <Pencil size={13} className="inline" /> Edit
                            </Link>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="card p-4 md:p-5">
          <div className="mb-3 flex items-center gap-2">
            <h3 className="text-sm font-extrabold text-[#1f2136]">Classes</h3>
            <span className="rounded-full bg-[#eef0fb] px-2 py-0.5 text-[11px] font-bold text-[#7d86a8]">
              {CLASS_SELECTOR_CLASSES.length}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {CLASS_SELECTOR_CLASSES.map(renderClassCard)}
          </div>
        </div>

        {canViewFees && (
          <div className="card p-4 md:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-[#ecfdf3] text-[#18765e]">
                  <ReceiptText size={16} />
                </span>
                <div>
                  <h3 className="text-sm font-extrabold text-[#1f2136]">Recent fee additions</h3>
                  <p className="text-xs font-semibold text-[#7d86a8]">Latest 10 fee collections</p>
                </div>
              </div>
              <Link
                href="/admin/finance"
                className="inline-flex items-center gap-1 rounded-lg border border-[#dfe3f1] bg-white px-3 py-1.5 text-xs font-bold text-[#303247] transition hover:bg-[#f4f5fb]"
              >
                Open Finance
                <ArrowRight size={13} />
              </Link>
            </div>

            {feesLoading && (
              <div className="space-y-2" aria-busy="true">
                {[0, 1, 2].map((row) => (
                  <div key={row} className="h-11 animate-pulse rounded-xl bg-[#f2f4fb]" />
                ))}
              </div>
            )}

            {!feesLoading && feesError && (
              <div className="flex items-center gap-2 rounded-xl bg-[#fff7f8] px-3 py-2.5 text-xs font-semibold text-[#b33b51]">
                <AlertCircle size={14} />
                {feesError}
              </div>
            )}

            {!feesLoading && !feesError && fees.length === 0 && (
              <p className="rounded-xl bg-[#f7f8fd] px-3 py-4 text-center text-xs font-semibold text-[#7d86a8]">
                No fee collections recorded yet.
              </p>
            )}

            {!feesLoading && !feesError && fees.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left">
                  <thead>
                    <tr className="border-b border-[#edf0f7] text-[11px] uppercase tracking-wide text-[#8490b9]">
                      <th className="px-2 py-2 font-bold">Student</th>
                      <th className="px-2 py-2 font-bold">Class</th>
                      <th className="px-2 py-2 font-bold">Receipt</th>
                      <th className="px-2 py-2 font-bold">Type</th>
                      <th className="px-2 py-2 font-bold">When</th>
                      <th className="px-2 py-2 text-right font-bold">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fees.map((payment) => {
                      const classId = String(payment.class ?? "");
                      const classLabel = CLASS_LABELS[classId] ?? (classId ? `Class ${classId}` : "—");
                      return (
                        <tr key={payment.id} className="border-b border-[#f2f4fb] last:border-0 hover:bg-[#fafbff]">
                          <td className="px-2 py-2.5">
                            <div className="text-sm font-bold text-[#1f2136]">{payment.studentName || "—"}</div>
                            {payment.admissionNumber && (
                              <div className="text-[11px] font-semibold text-[#8490b9]">{payment.admissionNumber}</div>
                            )}
                          </td>
                          <td className="px-2 py-2.5 text-xs font-semibold text-[#5a6488]">
                            {classLabel}
                            {payment.section ? ` · ${payment.section}` : ""}
                          </td>
                          <td className="px-2 py-2.5 text-xs font-semibold text-[#5a6488]">
                            {payment.receiptNumber || "—"}
                          </td>
                          <td className="px-2 py-2.5 text-xs font-semibold text-[#5a6488]">
                            {payment.paymentType || payment.paymentMethod || "—"}
                          </td>
                          <td className="px-2 py-2.5 text-xs font-semibold text-[#7d86a8]">
                            {formatWhen(payment.createdAt)}
                          </td>
                          <td className="px-2 py-2.5 text-right text-sm font-extrabold text-[#18765e]">
                            {formatAmount(payment.amountPaid)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>
    </>
  );
}
