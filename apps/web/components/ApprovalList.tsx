"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Bot, CheckCircle, Clock, Laptop, RefreshCw, XCircle } from "lucide-react";
import { adminApiRequest } from "@/lib/adminApiClient";
import { usePopup } from "@/components/CenterPopup";
import { useRefreshOnFocus } from "@/lib/useRefreshOnFocus";
import type { TelegramAlertCategory, TelegramApprovalSource } from "@/lib/telegram/telegramTypes";

type FilterTab = "pending" | "approved" | "rejected" | "all";

type UnifiedItem = {
  key: string;
  source: TelegramApprovalSource;
  sourceId: string;
  category: TelegramAlertCategory | "other";
  status: "pending" | "approved" | "rejected";
  title: string;
  subtitle: string;
  description: string;
  requestedBy: string;
  requestedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  channel?: string;
  amount?: number;
};

type UnifiedResponse = {
  ok: boolean;
  requests: UnifiedItem[];
  counts: { pending: number; approved: number; rejected: number; total: number };
};

const CATEGORIES: Array<{ value: string; label: string }> = [
  { value: "", label: "All Types" },
  { value: "concession", label: "Concessions" },
  { value: "receipt_cancel", label: "Receipt Cancels" },
  { value: "payroll_unlock", label: "Payroll Unlocks" },
  { value: "password_override", label: "Passwords" },
  { value: "attendance_override", label: "Attendance" },
  { value: "leave_request", label: "Leave Requests" },
  { value: "change_request", label: "Data Changes" }
];

const CATEGORY_BADGE: Record<string, string> = {
  concession: "Concession",
  receipt_cancel: "Receipt Cancel",
  payroll_unlock: "Payroll Unlock",
  password_override: "Password Override",
  attendance_override: "Attendance",
  leave_request: "Leave Request",
  change_request: "Data Change",
  other: "General"
};

export function ApprovalList({ requestType }: { requestType?: string }) {
  const popup = usePopup();
  const [requests, setRequests] = useState<UnifiedItem[]>([]);
  const [counts, setCounts] = useState({ pending: 0, approved: 0, rejected: 0, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterTab>("pending");
  const [category, setCategory] = useState(requestType ?? "");
  const [reviewingKey, setReviewingKey] = useState<string | null>(null);

  const fetchRequests = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ status: filter });
      if (category) params.set("category", category);
      const data = await adminApiRequest<UnifiedResponse>(`/api/admin/approvals/unified?${params.toString()}`, undefined, {
        fresh: true
      });
      setRequests(Array.isArray(data.requests) ? data.requests : []);
      if (data.counts) setCounts(data.counts);
    } catch {
      setRequests([]);
      setError("Unable to load approvals. Please refresh or check permissions.");
    } finally {
      setLoading(false);
    }
  }, [category, filter]);

  useEffect(() => {
    void fetchRequests();
  }, [fetchRequests]);

  useRefreshOnFocus(() => void fetchRequests(), 30_000);

  const handleReview = async (item: UnifiedItem, decision: "approved" | "rejected") => {
    const actionLabel = decision === "approved" ? "Approve" : "Reject";
    const consequenceHint =
      decision === "approved" && item.category === "receipt_cancel"
        ? "This marks the receipt cancelled immediately, deducts it from collections, and restores the student's pending fee balance."
        : decision === "approved" && item.category === "password_override"
          ? "This overwrites the account password immediately with a new temporary password."
          : decision === "rejected"
            ? "This closes the request as rejected across ERP and Telegram."
            : "This applies the requested change immediately and locks this request across ERP and Telegram.";

    const confirmed = await popup.confirm(
      `${actionLabel} "${item.title}"?`,
      `Requested by ${item.requestedBy}${typeof item.amount === "number" ? ` · ₹${item.amount.toLocaleString("en-IN")}` : ""}. ${consequenceHint}`,
      {
        okLabel: decision === "approved" ? "Confirm Approve" : "Confirm Reject",
        cancelLabel: "Cancel",
        danger: decision === "rejected"
      }
    );
    if (!confirmed) return;

    setReviewingKey(item.key);
    setError(null);
    try {
      const res = await adminApiRequest<{
        ok: boolean;
        message: string;
        temporaryPassword?: string;
      }>("/api/admin/approvals/unified/decide", {
        method: "POST",
        body: JSON.stringify({
          source: item.source,
          sourceId: item.sourceId,
          decision
        })
      });
      if (res.temporaryPassword) {
        popup.success(res.message, `Temporary Password: ${res.temporaryPassword} (Synced to Telegram)`);
      } else {
        popup.success(res.message, "Synced across Web, Desktop, and Telegram cards.");
      }
      await fetchRequests();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to review approval";
      setError(msg);
      popup.error("Could not process approval", msg);
      await fetchRequests();
    } finally {
      setReviewingKey(null);
    }
  };

  const tabs: { key: FilterTab; label: string; count: number }[] = [
    { key: "pending", label: "Pending", count: counts.pending },
    { key: "approved", label: "Approved", count: counts.approved },
    { key: "rejected", label: "Rejected", count: counts.rejected },
    { key: "all", label: "All", count: counts.total }
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div className="flex flex-wrap gap-1.5">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
                filter === tab.key
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                  filter === tab.key ? "bg-white/20 text-white" : "bg-background text-foreground"
                }`}
              >
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void fetchRequests()}
          disabled={loading}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-card px-3 text-xs font-bold text-foreground hover:bg-muted"
        >
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Sync Now
        </button>
      </div>

      {/* Category Filter Pills */}
      {!requestType && (
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.value || "all"}
              type="button"
              onClick={() => setCategory(cat.value)}
              className={`rounded-full border px-3 py-1 text-[11px] font-extrabold transition ${
                category === cat.value
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border bg-card text-muted-foreground hover:text-foreground"
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div className="flex items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm font-medium text-destructive">
          <AlertCircle size={18} />
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-border bg-card py-14 text-sm font-semibold text-muted-foreground">
          <Clock size={18} className="mr-2 animate-spin text-primary" />
          Loading unified approvals queue…
        </div>
      ) : requests.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card py-12 text-center text-sm font-semibold text-muted-foreground">
          No {filter === "all" ? "" : filter} requests in this queue. Decisions made in Telegram or Desktop sync here automatically.
        </div>
      ) : (
        <div className="space-y-2.5">
          {requests.map((item) => (
            <div
              key={item.key}
              className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-4 shadow-sm sm:flex-row sm:items-center sm:p-5"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-primary">
                    {CATEGORY_BADGE[item.category] ?? item.category}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                      item.status === "pending"
                        ? "bg-amber-500/15 text-amber-700 dark:text-amber-400"
                        : item.status === "approved"
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                        : "bg-destructive/15 text-destructive"
                    }`}
                  >
                    {item.status}
                  </span>
                  {item.channel && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
                      {item.channel === "Telegram" ? <Bot size={11} /> : <Laptop size={11} />}
                      {item.channel}
                    </span>
                  )}
                  {typeof item.amount === "number" && (
                    <span className="font-mono text-xs font-extrabold text-foreground">
                      ₹{item.amount.toLocaleString("en-IN")}
                    </span>
                  )}
                </div>

                <h3 className="text-sm font-extrabold text-foreground">{item.title}</h3>
                {item.subtitle && <p className="text-xs font-semibold text-muted-foreground">{item.subtitle}</p>}
                {item.description && <p className="text-xs text-muted-foreground">{item.description}</p>}
                <p className="text-[11px] font-medium text-muted-foreground">
                  Requested by <strong className="text-foreground">{item.requestedBy}</strong>
                  {item.requestedAt ? ` · ${new Date(item.requestedAt).toLocaleString("en-IN")}` : ""}
                </p>
              </div>

              {item.status === "pending" && (
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={reviewingKey === item.key}
                    onClick={() => void handleReview(item, "approved")}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <CheckCircle size={14} /> Approve
                  </button>
                  <button
                    type="button"
                    disabled={reviewingKey === item.key}
                    onClick={() => void handleReview(item, "rejected")}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-destructive px-3.5 py-2 text-xs font-extrabold text-white transition hover:opacity-90 disabled:opacity-50"
                  >
                    <XCircle size={14} /> Reject
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
