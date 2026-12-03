"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { Plus, Search, X } from "lucide-react";
import type { Concession } from "@/types/fee.types";
import { ConcessionListItem, FeeStatusBadge } from "@/components/FeeComponents";
import { PageHeader } from "@/components/PageHeader";
import OverlayPortal from "@/components/OverlayPortal";
import { usePopup } from "@/components/CenterPopup";
import { useAcademicYears } from "@/components/AcademicYearContext";
import { useAdminSession } from "@/components/AdminSessionContext";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";
import { CLASS_SELECTOR_CLASSES } from "@/lib/studentClasses";
import { getClassDisplayName } from "@/lib/classUtils";

export default function ConcessionsPage() {
  const { role, hasPermission } = useAdminSession();
  const { selectedYear } = useAcademicYears();
  const popup = usePopup();
  const canCreateConcession = role === "super_admin";
  const canApproveConcession = hasPermission("fees.approve");

  const [concessions, setConcessions] = useState<Concession[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [viewTarget, setViewTarget] = useState<Concession | null>(null);
  const [decidingId, setDecidingId] = useState<string | null>(null);

  const fetchConcessions = async () => {
    if (!selectedYear?.id) {
      setConcessions([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const params = new URLSearchParams({ academicYearId: selectedYear.id, pageSize: "100" });
      const data = await adminApiRequest<{ success?: boolean; data: Concession[] }>(`/api/admin/concessions?${params}`);
      setConcessions(data.data ?? []);
    } catch (error) {
      popup.error("Failed to fetch concessions", error instanceof AdminApiError ? error.message : undefined);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchConcessions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedYear?.id]);

  const filteredConcessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return concessions.filter((c) => {
      if (statusFilter && c.status !== statusFilter) return false;
      if (classFilter && c.class !== classFilter) return false;
      if (!q) return true;
      return `${c.studentName} ${c.admissionNumber || ""} ${c.reason || ""}`.toLowerCase().includes(q);
    });
  }, [concessions, statusFilter, classFilter, searchQuery]);

  async function decideConcession(concession: Concession, nextStatus: "approved" | "rejected") {
    const label = nextStatus === "approved" ? "Approve" : "Reject";
    const ok = await popup.confirm(
      `${label} concession for ${concession.studentName}?`,
      `Class ${getClassDisplayName(concession.class)}-${concession.section} · ${
        concession.concessionType === "percentage" ? `${concession.concessionPercent}%` : `₹${concession.concessionAmount}`
      }`,
      { okLabel: label, danger: nextStatus === "rejected" }
    );
    if (!ok) return;

    setDecidingId(concession.id);
    try {
      await adminApiRequest(`/api/admin/concessions/${encodeURIComponent(concession.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus })
      });
      popup.success(`Concession ${nextStatus}`);
      setViewTarget(null);
      await fetchConcessions();
    } catch (err) {
      popup.error(`Failed to ${label.toLowerCase()}`, err instanceof AdminApiError ? err.message : undefined);
    } finally {
      setDecidingId(null);
    }
  }

  const stats = {
    total: concessions.length,
    pending: concessions.filter((c) => c.status === "pending").length,
    approved: concessions.filter((c) => c.status === "approved").length,
    rejected: concessions.filter((c) => c.status === "rejected").length
  };

  const totalAmount = concessions
    .filter((c) => c.status === "approved")
    .reduce((sum, c) => sum + (c.concessionAmount || 0), 0);

  return (
    <>
      <PageHeader
        title="Legacy Fee Concessions"
        description="Review, approve, or reject legacy fee concession requests."
        action={
          canCreateConcession ? (
            <Link href="/admin/fee-concessions/create" className="btn-primary">
              <Plus size={18} />
              Create Legacy Request
            </Link>
          ) : null
        }
      />

      <section className="space-y-5 p-4 md:p-7">
        {!selectedYear?.id && (
          <div className="card p-5 text-sm font-semibold text-muted-foreground">
            Select an academic year to load concessions.
          </div>
        )}
        <div className="rounded-2xl border border-[#ffe1ab] bg-[#fff8ea] p-4 text-sm font-semibold text-[#9f7116]">
          This page is kept for existing concession records. New fee management uses the annual enrollment + commitment fee model.
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: "Total Concessions", value: stats.total },
            { label: "Pending Approval", value: stats.pending },
            { label: "Approved", value: stats.approved },
            { label: "Total Amount", value: `₹${totalAmount.toLocaleString("en-IN")}` }
          ].map((stat) => (
            <div key={stat.label} className="card p-5">
              <p className="text-sm font-semibold text-muted-foreground">{stat.label}</p>
              <p className="mt-3 text-[32px] font-extrabold leading-none text-foreground">{stat.value}</p>
            </div>
          ))}
        </div>

        <div className="card grid gap-3 p-4 md:grid-cols-3">
          <label className="text-sm font-semibold text-foreground">
            Search
            <div className="relative mt-1">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Student name, admission no., reason..."
                className="field !pl-9"
              />
            </div>
          </label>
          <label className="text-sm font-semibold text-foreground">
            Status
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="field mt-1">
              <option value="">All Status</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
            </select>
          </label>
          <label className="text-sm font-semibold text-foreground">
            Class
            <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className="field mt-1">
              <option value="">All Classes</option>
              {CLASS_SELECTOR_CLASSES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="space-y-3">
          {loading ? (
            <div className="card py-8 text-center text-sm font-medium text-muted-foreground">Loading...</div>
          ) : filteredConcessions.length === 0 ? (
            <div className="card py-8 text-center text-sm font-medium text-muted-foreground">
              No concessions found matching the current filters.
            </div>
          ) : (
            filteredConcessions.map((concession) => (
              <ConcessionListItem
                key={concession.id}
                concession={concession}
                onView={() => setViewTarget(concession)}
                onApprove={canApproveConcession && !decidingId ? () => void decideConcession(concession, "approved") : undefined}
                onReject={canApproveConcession && !decidingId ? () => void decideConcession(concession, "rejected") : undefined}
              />
            ))
          )}
        </div>
      </section>

      {viewTarget && (
        <OverlayPortal>
          <div
            className="fixed inset-0 z-[120] grid place-items-center bg-black/45 p-4 backdrop-blur-xs"
            onClick={() => setViewTarget(null)}
          >
            <div
              className="card max-h-[90vh] w-full max-w-md overflow-y-auto p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-extrabold text-foreground">{viewTarget.studentName}</h3>
                  <p className="text-xs font-medium text-muted-foreground">
                    {viewTarget.admissionNumber} · {getClassDisplayName(viewTarget.class)}-{viewTarget.section}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setViewTarget(null)}
                  className="grid h-8 w-8 place-items-center rounded-lg text-muted-foreground hover:bg-muted"
                  aria-label="Close concession details"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="mt-4 space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <span className="font-semibold text-muted-foreground">Status</span>
                  <FeeStatusBadge status={viewTarget.status} size="sm" />
                </div>
                <div className="flex justify-between">
                  <span className="font-semibold text-muted-foreground">Concession Value</span>
                  <span className="font-bold text-foreground">
                    {viewTarget.concessionType === "percentage"
                      ? `${viewTarget.concessionPercent}%`
                      : `₹${Number(viewTarget.concessionAmount || 0).toLocaleString("en-IN")}`}
                  </span>
                </div>
                <div>
                  <p className="font-semibold text-muted-foreground">Reason</p>
                  <p className="mt-1 rounded-xl bg-muted/50 p-3 text-xs font-medium text-foreground">
                    {viewTarget.reason || "No reason noted"}
                  </p>
                </div>
              </div>

              {viewTarget.status === "pending" && canApproveConcession && (
                <div className="mt-5 flex justify-end gap-2 border-t border-border pt-4">
                  <button
                    type="button"
                    disabled={decidingId === viewTarget.id}
                    onClick={() => void decideConcession(viewTarget, "rejected")}
                    className="btn-secondary text-rose-600"
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    disabled={decidingId === viewTarget.id}
                    onClick={() => void decideConcession(viewTarget, "approved")}
                    className="btn-primary"
                  >
                    {decidingId === viewTarget.id ? "Saving..." : "Approve"}
                  </button>
                </div>
              )}
            </div>
          </div>
        </OverlayPortal>
      )}
    </>
  );
}
