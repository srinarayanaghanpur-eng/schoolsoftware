"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  FileText,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck
} from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import OverlayPortal from "@/components/OverlayPortal";
import { ResponsiveTable, type Column } from "@/components/ResponsiveTable";
import { PaginationControls } from "@/components/PaginationControls";
import { usePopup } from "@/components/CenterPopup";
import { useAdminSession } from "@/components/AdminSessionContext";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";
import type { RecycleBinItem, RecycleBinItemType, RecycleBinSummary } from "@/lib/recycleBinHelpers";

type RecycleBinResponse = {
  ok: boolean;
  items?: RecycleBinItem[];
  summary?: RecycleBinSummary;
};

const PAGE_SIZE = 25;

const EMPTY_SUMMARY: RecycleBinSummary = {
  total: 0,
  restorable: 0,
  permanent: 0,
  totalAmount: 0,
  byType: {
    cancelled_payment: 0,
    rejected_expense: 0,
    rejected_concession: 0,
    decided_approval: 0,
    deleted_audit: 0
  }
};

const TYPE_META: Record<RecycleBinItemType, { label: string; cls: string }> = {
  cancelled_payment: { label: "Cancelled Receipt", cls: "bg-amber-100 text-amber-800" },
  rejected_expense: { label: "Rejected Expense", cls: "bg-rose-100 text-rose-700" },
  rejected_concession: { label: "Rejected Concession", cls: "bg-orange-100 text-orange-800" },
  decided_approval: { label: "Rejected Approval", cls: "bg-indigo-100 text-indigo-700" },
  deleted_audit: { label: "Permanent Deletion Audit", cls: "bg-slate-200 text-slate-700" }
};

function formatDate(value: string): string {
  if (!value) return "—";
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return value;
  return dt.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

export default function RecycleBinPage() {
  const { role } = useAdminSession();
  const popup = usePopup();
  const isAdmin = role === "super_admin" || role === "admin";

  const [items, setItems] = useState<RecycleBinItem[]>([]);
  const [summary, setSummary] = useState<RecycleBinSummary>(EMPTY_SUMMARY);
  const [loading, setLoading] = useState(true);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<RecycleBinItem | null>(null);
  const [restoreReason, setRestoreReason] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | RecycleBinItemType>("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);

  const load = useCallback(async () => {
    if (!isAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await adminApiRequest<RecycleBinResponse>("/api/admin/recycle-bin");
      setItems(Array.isArray(res.items) ? res.items : []);
      setSummary(res.summary ?? EMPTY_SUMMARY);
    } catch (err) {
      setError(err instanceof AdminApiError ? err.message : "Failed to load Recycle Bin items.");
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  const openRestoreModal = useCallback((item: RecycleBinItem) => {
    if (!item.restorable) return;
    setRestoreTarget(item);
    setRestoreReason("");
  }, []);

  async function confirmRestore() {
    if (!restoreTarget) return;
    const trimmed = restoreReason.trim();
    if (trimmed.length < 5) {
      popup.error("Reason required", "Please provide a restore reason of at least 5 characters.");
      return;
    }
    setRestoringId(restoreTarget.id);
    setError("");
    setMessage("");
    try {
      const res = await adminApiRequest<{ ok: boolean; message?: string }>("/api/admin/recycle-bin", {
        method: "POST",
        body: JSON.stringify({
          itemType: restoreTarget.itemType,
          itemId: restoreTarget.id,
          reason: trimmed
        })
      });
      setRestoreTarget(null);
      setRestoreReason("");
      setMessage(res.message || "Record restored successfully.");
      popup.success("Restored", res.message || "Record restored successfully.");
      await load();
    } catch (err) {
      const msg = err instanceof AdminApiError ? err.message : "Restore failed.";
      setError(msg);
      popup.error("Restore failed", msg);
    } finally {
      setRestoringId(null);
    }
  }

  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    return items.filter((item) => {
      if (typeFilter !== "all" && item.itemType !== typeFilter) return false;
      if (!query) return true;
      return [item.title, item.subtitle, item.actorName, item.originalReason, item.id]
        .join(" ")
        .toLowerCase()
        .includes(query);
    });
  }, [items, typeFilter, search]);

  useEffect(() => {
    setPage(0);
  }, [typeFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pagedItems = useMemo(
    () => filteredItems.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE),
    [filteredItems, safePage]
  );

  const columns = useMemo<Column<RecycleBinItem>[]>(
    () => [
      {
        key: "item",
        header: "Record & Type",
        primary: true,
        cell: (item) => {
          const meta = TYPE_META[item.itemType];
          return (
            <div className="space-y-1">
              <p className="font-bold text-[#1f2440]">{item.title}</p>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ${meta.cls}`}>
                  {meta.label}
                </span>
                {item.subtitle && <span className="text-xs text-[#6f789b]">{item.subtitle}</span>}
              </div>
            </div>
          );
        }
      },
      {
        key: "amount",
        header: "Amount",
        align: "right",
        cell: (item) =>
          typeof item.amount === "number" ? (
            <span className="font-bold text-[#1f2440]">₹{item.amount.toLocaleString("en-IN")}</span>
          ) : (
            <span className="text-xs text-[#969fbe]">—</span>
          )
      },
      {
        key: "actor",
        header: "Actor & Reason",
        cell: (item) => (
          <div className="space-y-0.5 text-xs">
            <p className="font-semibold text-[#303247]">{item.actorName || "Admin"}</p>
            <p className="text-[#6f789b]">{item.originalReason || "No reason noted"}</p>
          </div>
        )
      },
      {
        key: "date",
        header: "Timestamp",
        cell: (item) => <span className="text-xs font-medium text-[#5b6488]">{formatDate(item.timestamp)}</span>
      },
      {
        key: "action",
        header: "Recovery",
        align: "right",
        cell: (item) =>
          item.restorable ? (
            <button
              type="button"
              onClick={() => openRestoreModal(item)}
              disabled={restoringId === item.id}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-bold text-white disabled:opacity-60"
            >
              <RotateCcw size={13} /> {restoringId === item.id ? "Restoring..." : "Restore"}
            </button>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
              <Archive size={12} /> Audit Only
            </span>
          )
      }
    ],
    [openRestoreModal, restoringId]
  );

  if (!isAdmin) {
    return (
      <>
        <PageHeader title="Recycle Bin & Undo Center" description="Recover mistakenly cancelled receipts or rejected approvals." />
        <section className="p-4 md:p-7">
          <div className="card flex items-start gap-3 border border-rose-200 bg-rose-50 p-6 text-sm font-semibold text-rose-700">
            <ShieldAlert size={18} className="mt-0.5 shrink-0" />
            <div>
              <p>Access denied.</p>
              <p className="mt-0.5 text-xs font-medium text-rose-600">
                Only Super Admin and Admin accounts may inspect and restore financial/approval reversals.
              </p>
            </div>
          </div>
        </section>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Recycle Bin & Undo Center"
        description="Safely restore mistakenly cancelled receipts, rejected expenses/concessions, and rejected approvals with mandatory audit logging."
        action={
          <div className="flex flex-wrap gap-2">
            <Link
              href="/admin/approvals"
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#dfe3f1] bg-white px-3.5 text-sm font-bold text-[#303247] hover:bg-[#f6f7fc]"
            >
              <ShieldCheck size={15} /> Approvals Queue
            </Link>
            <Link
              href="/admin/finance/deleted-bills"
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#dfe3f1] bg-white px-3.5 text-sm font-bold text-[#303247] hover:bg-[#f6f7fc]"
            >
              <FileText size={15} /> Deleted Bills
            </Link>
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-3.5 text-sm font-bold text-white disabled:opacity-60"
            >
              <RefreshCw size={15} className={loading ? "animate-spin" : ""} /> Refresh
            </button>
          </div>
        }
      />

      <section className="space-y-5 p-4 md:p-7">
        {error && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
            {error}
          </div>
        )}
        {message && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">
            {message}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="card p-4">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#7d86a8]">
              <span>Restorable Records</span>
              <CheckCircle2 size={16} className="text-emerald-600" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-[#1f2440]">{summary.restorable}</p>
            <p className="mt-0.5 text-xs text-[#6f789b]">Full data intact &amp; reversible</p>
          </div>
          <div className="card p-4">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#7d86a8]">
              <span>Cancelled Receipts</span>
              <Receipt size={16} className="text-amber-600" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-[#1f2440]">{summary.byType.cancelled_payment}</p>
            <p className="mt-0.5 text-xs text-[#6f789b]">Auto-recalculates fee ledger on restore</p>
          </div>
          <div className="card p-4">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#7d86a8]">
              <span>Rejected Approvals / Bills</span>
              <AlertTriangle size={16} className="text-indigo-600" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-[#1f2440]">
              {summary.byType.rejected_expense + summary.byType.rejected_concession + summary.byType.decided_approval}
            </p>
            <p className="mt-0.5 text-xs text-[#6f789b]">Re-opens cleanly to Pending</p>
          </div>
          <div className="card p-4">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#7d86a8]">
              <span>Permanent Deletion Logs</span>
              <Archive size={16} className="text-slate-500" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-[#1f2440]">{summary.permanent}</p>
            <p className="mt-0.5 text-xs text-[#6f789b]">Immutable audit trail entries</p>
          </div>
        </div>

        <div className="card space-y-4 p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-2">
              {([
                { id: "all", label: `All (${summary.total})` },
                { id: "cancelled_payment", label: `Cancelled Receipts (${summary.byType.cancelled_payment})` },
                { id: "rejected_expense", label: `Rejected Expenses (${summary.byType.rejected_expense})` },
                { id: "rejected_concession", label: `Rejected Concessions (${summary.byType.rejected_concession})` },
                { id: "decided_approval", label: `Rejected Approvals (${summary.byType.decided_approval})` },
                { id: "deleted_audit", label: `Deletion Audit (${summary.byType.deleted_audit})` }
              ] as const).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTypeFilter(item.id)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    typeFilter === item.id
                      ? "bg-primary text-white shadow-sm"
                      : "border border-[#dfe3f1] bg-white text-[#4b5375] hover:bg-[#f6f7fc]"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="relative min-w-[240px]">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#8c94b4]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search item, actor, reason..."
                className="input h-10 w-full pl-9 text-sm"
              />
            </div>
          </div>

          {loading ? (
            <div className="p-8 text-center text-sm font-semibold text-[#7d86a8]">Loading Recycle Bin &amp; Audit items...</div>
          ) : (
            <>
              <ResponsiveTable
                columns={columns}
                rows={pagedItems}
                rowKey={(item) => `${item.itemType}-${item.id}`}
                empty="No cancelled, rejected, or deleted records found matching your filters."
              />
              {filteredItems.length > 0 && (
                <PaginationControls
                  page={safePage}
                  pageSize={PAGE_SIZE}
                  itemCount={pagedItems.length}
                  totalItems={filteredItems.length}
                  itemLabel="records"
                  hasPrevious={safePage > 0}
                  hasNext={safePage + 1 < totalPages}
                  onPrevious={() => setPage((prev) => Math.max(0, prev - 1))}
                  onNext={() => setPage((prev) => Math.min(totalPages - 1, prev + 1))}
                />
              )}
            </>
          )}
        </div>
      </section>

      {restoreTarget && (
        <OverlayPortal>
          <div
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
            onClick={() => {
              if (!restoringId) {
                setRestoreTarget(null);
                setRestoreReason("");
              }
            }}
          >
            <div
              className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
            <h3 className="text-lg font-extrabold text-[#1f2440]">Confirm Record Restore</h3>
            <p className="mt-1 text-sm text-[#5b6488]">
              Restoring <span className="font-bold text-[#1f2440]">{restoreTarget.title}</span> ({TYPE_META[restoreTarget.itemType].label}).
            </p>
            <label className="mt-4 block text-xs font-bold uppercase tracking-wider text-[#6f789b]">
              Audit Reason (min 5 characters)
              <textarea
                rows={3}
                value={restoreReason}
                onChange={(e) => setRestoreReason(e.target.value)}
                placeholder="Explain why this cancellation or rejection is being reversed..."
                className="input mt-1.5 w-full p-3 text-sm font-medium"
              />
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => { setRestoreTarget(null); setRestoreReason(""); }}
                disabled={Boolean(restoringId)}
                className="rounded-xl border border-[#dfe3f1] bg-white px-4 py-2 text-sm font-bold text-[#303247]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmRestore()}
                disabled={Boolean(restoringId) || restoreReason.trim().length < 5}
                className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
              >
                {restoringId ? "Restoring..." : "Restore Record"}
              </button>
            </div>
            </div>
          </div>
        </OverlayPortal>
      )}
    </>
  );
}
