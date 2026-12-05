"use client";

import { PageHeader } from "@/components/PageHeader";
import { useAdminSession } from "@/components/AdminSessionContext";
import { usePopup } from "@/components/CenterPopup";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";
import { formatAuditActorLabel } from "@/lib/dateKeyUtils";
import { AlertCircle, Download, Loader2, RefreshCw, ScrollText, Search, ShieldCheck, Trash2 } from "lucide-react";
import { Fragment, useCallback, useEffect, useState } from "react";

type ActivityDiffItem = {
  field: string;
  from: string;
  to: string;
};

type ActivityEntry = {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  description: string;
  ipAddress: string;
  deviceInfo: string;
  source: string;
  createdAt: string;
  diffs?: ActivityDiffItem[];
};

type ActivityResponse = {
  ok: boolean;
  entries: ActivityEntry[];
  total: number;
  hasMore: boolean;
  truncated: boolean;
  modules: string[];
  retentionDays?: number;
  error?: string;
};

const TYPE_OPTIONS = [
  { value: "", label: "All events" },
  { value: "session", label: "Sessions" },
  { value: "create", label: "Created" },
  { value: "update", label: "Updated" },
  { value: "delete", label: "Deleted" },
  { value: "generate", label: "Generated" },
  { value: "other", label: "Other" }
];

function categoryOf(action: string): string {
  const value = action.toLowerCase();
  if (/(login|logout|sign_in|sign_out)/.test(value)) return "session";
  if (/(generate|export|download|print)/.test(value)) return "generate";
  if (/(delete|erase|remove)/.test(value)) return "delete";
  if (/(create|upload|import|mark|issue|add)/.test(value)) return "create";
  if (/(update|edit|approve|reject|confirm|cancel|assign|transfer|promote|close|reopen|pay|send|resend|retry|reset_password|verify|restore)/.test(value)) return "update";
  return "other";
}

const BADGE_CLASS: Record<string, string> = {
  session: "bg-[#e8f0ff] text-[#3d63c9] dark:bg-sky-500/15 dark:text-sky-400",
  create: "bg-[#e6f8ef] text-[#0f8d52] dark:bg-emerald-500/15 dark:text-emerald-400",
  update: "bg-[#fff4e1] text-[#a76a12] dark:bg-amber-500/15 dark:text-amber-400",
  delete: "bg-[#ffebed] text-[#c83f4d] dark:bg-rose-500/15 dark:text-rose-400",
  generate: "bg-[#f1ecff] text-[#6b47b8] dark:bg-violet-500/15 dark:text-violet-400",
  other: "bg-[#eef0f6] text-[#5c6485] dark:bg-muted dark:text-muted-foreground"
};

function moduleLabel(entry: ActivityEntry) {
  return (entry.entityType || entry.action.split(".")[0] || "system").replace(/_/g, " ");
}

function verbLabel(action: string) {
  const verb = action.includes(".") ? action.slice(action.lastIndexOf(".") + 1) : action;
  return verb.replace(/_/g, " ");
}

function roleLabel(role: string) {
  return role ? role.replace(/_/g, " ") : "--";
}

function formatWhen(value: string) {
  if (!value) return "--";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function AccessNotice() {
  return (
    <section className="p-4 md:p-7">
      <div className="card flex max-w-2xl items-start gap-4 p-5">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#ffebed] text-[#d84d5b]">
          <AlertCircle size={22} />
        </span>
        <div>
          <h2 className="text-lg font-extrabold text-foreground">Access denied</h2>
          <p className="mt-1 text-sm font-medium text-muted-foreground">
            The activity log is restricted to the super admin and settings manager.
          </p>
        </div>
      </div>
    </section>
  );
}

export default function ActivityLogPage() {
  const { role } = useAdminSession();
  const popup = usePopup();
  const [entries, setEntries] = useState<ActivityEntry[]>([]);
  const [modules, setModules] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [purging, setPurging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [module, setModule] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [offset, setOffset] = useState(0);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const canView = role === "super_admin" || role === "settings_manager";

  useEffect(() => {
    const timer = setTimeout(() => setQ(qInput.trim()), 400);
    return () => clearTimeout(timer);
  }, [qInput]);

  const loadPage = useCallback(
    async (nextOffset: number, append: boolean) => {
      if (!canView) return;
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (q) params.set("q", q);
        if (type) params.set("type", type);
        if (module) params.set("module", module);
        if (from) params.set("from", new Date(`${from}T00:00:00`).toISOString());
        if (to) params.set("to", new Date(`${to}T23:59:59.999`).toISOString());
        params.set("limit", "100");
        params.set("offset", String(nextOffset));
        const result = await adminApiRequest<ActivityResponse>(`/api/admin/activity-logs?${params.toString()}`);
        setEntries((prev) => (append ? [...prev, ...result.entries] : result.entries));
        const cleanModules = (result.modules ?? []).filter(
          (m) => typeof m === "string" && m.trim().length >= 3 && !/^(mj|muioo|test|foo|bar)$/i.test(m.trim())
        );
        setModules(Array.from(new Set(cleanModules)));
        setTotal(result.total);
        setHasMore(result.hasMore);
        setTruncated(result.truncated);
        setOffset(nextOffset);
        setHasLoaded(true);
      } catch (err) {
        setError(err instanceof AdminApiError ? err.message : "Unable to load the activity log.");
      } finally {
        setLoading(false);
      }
    },
    [canView, from, module, q, to, type]
  );

  useEffect(() => {
    setEntries([]);
    setHasLoaded(false);
  }, [canView, from, module, q, to, type]);

  if (!canView) return <AccessNotice />;

  const handlePurgeExpired = async () => {
    setPurging(true);
    try {
      const res = await adminApiRequest<{ ok: boolean; deleted: number; message: string }>("/api/admin/activity-logs", {
        method: "DELETE"
      });
      popup.success("3-Day Log Cleanup Complete", res.message);
      await loadPage(0, false);
    } catch (err) {
      popup.error("Cleanup Failed", err instanceof AdminApiError ? err.message : "Unable to purge expired logs.");
    } finally {
      setPurging(false);
    }
  };

  const exportCsv = () => {
    if (!entries.length) return;
    const rows = [
      ["When", "Who", "Role", "Action", "Module", "Entity", "Details", "IP"],
      ...entries.map((entry) => [
        formatWhen(entry.createdAt),
        entry.actorName || entry.actorId,
        roleLabel(entry.actorRole),
        verbLabel(entry.action),
        moduleLabel(entry),
        entry.entityId,
        entry.description,
        entry.ipAddress
      ])
    ];
    const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8;" });
    const url = window.URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    const now = new Date();
    const localDay = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    anchor.download = `activity-log-${localDay}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
  };

  const clearFilters = () => {
    setQInput("");
    setQ("");
    setType("");
    setModule("");
    setFrom("");
    setTo("");
  };

  const filtersActive = Boolean(q || type || module || from || to);

  return (
    <>
      <PageHeader
        title="Activity Log"
        description="Audit trail of back-office logins, approvals, and data edits (last 3 days retained)."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn-secondary" onClick={() => void handlePurgeExpired()} disabled={purging || loading}>
              {purging ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
              Purge &gt;3d Logs
            </button>
            <button type="button" className="btn-secondary" onClick={() => void loadPage(0, false)} disabled={loading}>
              <RefreshCw size={15} className={loading ? "animate-spin" : ""} /> Refresh
            </button>
            <button type="button" className="btn-secondary" onClick={exportCsv} disabled={!entries.length}>
              <Download size={15} /> Export CSV
            </button>
          </div>
        }
      />

      <section className="space-y-4 p-4 md:p-7">
        {/* 3-Day Automatic Retention Banner */}
        <div className="flex items-start gap-3 rounded-2xl border border-primary/25 bg-[#eef2ff] px-4 py-3 text-xs font-semibold text-primary dark:bg-primary/15">
          <ShieldCheck size={17} className="mt-0.5 shrink-0" />
          <p>
            <strong>Automatic 3-day cleanup is active.</strong> Every change and sign-in is logged here, and entries older than{" "}
            <strong>3 days (72 hours)</strong> are automatically deleted in Spark-safe batches so storage stays clean.
          </p>
        </div>

        <div className="card space-y-4 p-4 md:p-5">
          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-[240px] flex-1 space-y-1 text-sm font-semibold text-foreground">
              <span className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground">
                <Search size={13} /> Search
              </span>
              <input
                className="field"
                placeholder="Name, action, entity, IP..."
                value={qInput}
                onChange={(event) => setQInput(event.target.value)}
              />
            </label>
            <label className="w-40 space-y-1 text-xs font-bold text-muted-foreground">
              Event
              <select className="field mt-1" value={type} onChange={(event) => setType(event.target.value)}>
                {TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="w-44 space-y-1 text-xs font-bold text-muted-foreground">
              Module
              <select className="field mt-1" value={module} onChange={(event) => setModule(event.target.value)}>
                <option value="">All modules</option>
                {modules.map((item) => (
                  <option key={item} value={item}>
                    {item.replace(/_/g, " ")}
                  </option>
                ))}
              </select>
            </label>
            <label className="w-40 space-y-1 text-xs font-bold text-muted-foreground">
              From
              <input type="date" className="field mt-1" value={from} onChange={(event) => setFrom(event.target.value)} />
            </label>
            <label className="w-40 space-y-1 text-xs font-bold text-muted-foreground">
              To
              <input type="date" className="field mt-1" value={to} onChange={(event) => setTo(event.target.value)} />
            </label>
            {filtersActive && (
              <button type="button" className="btn-secondary" onClick={clearFilters}>
                Clear
              </button>
            )}
            <button
              type="button"
              className="btn-primary text-xs"
              disabled={loading}
              onClick={() => void loadPage(0, false)}
            >
              {loading ? "Loading…" : hasLoaded ? "Reload Logs" : "Load Activity Logs"}
            </button>
          </div>
          <p className="text-xs font-semibold text-muted-foreground">
            {loading && !entries.length
              ? "Loading activity..."
              : !hasLoaded
                ? "Set filters above and click Load Activity Logs to query recent audit entries."
                : `${total} matching event${total === 1 ? "" : "s"} in the last 3 days${
                    truncated ? " — showing the most recent 800 entries per source" : ""
                  }`}
          </p>
        </div>

        {error && (
          <div className="flex items-center gap-2 rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm font-semibold text-destructive">
            <AlertCircle size={16} /> {error}
          </div>
        )}

        <div className="card overflow-hidden">
          {loading && !entries.length ? (
            <div className="divide-y divide-border p-4">
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="flex animate-pulse items-center justify-between gap-4 py-3">
                  <div className="h-4 w-28 rounded bg-muted" />
                  <div className="h-4 w-36 rounded bg-muted" />
                  <div className="h-6 w-20 rounded-full bg-muted" />
                  <div className="h-4 flex-1 rounded bg-muted" />
                </div>
              ))}
            </div>
          ) : entries.length === 0 ? (
            <div className="flex flex-col items-center gap-2 p-10 text-center">
              <ScrollText size={28} className="text-muted-foreground" />
              <p className="text-sm font-semibold text-muted-foreground">No activity in the last 3 days matches these filters.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[840px] text-sm">
                <thead className="border-b border-border bg-[#eef2ff] text-left text-[11px] font-extrabold uppercase tracking-wider text-primary dark:bg-primary/15">
                  <tr>
                    <th className="px-4 py-3">When</th>
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">Activity</th>
                    <th className="px-4 py-3">Module</th>
                    <th className="px-4 py-3">Event Details &amp; Changes</th>
                    <th className="px-4 py-3">IP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {entries.map((entry) => {
                    const category = categoryOf(entry.action);
                    const expanded = expandedId === entry.id;
                    return (
                      <Fragment key={entry.id}>
                        <tr
                          className="cursor-pointer align-top transition hover:bg-muted/40"
                          onClick={() => setExpandedId(expanded ? null : entry.id)}
                        >
                          <td className="whitespace-nowrap px-4 py-3 text-xs font-semibold text-foreground">{formatWhen(entry.createdAt)}</td>
                          <td className="px-4 py-3">
                            <div className="font-bold text-foreground">{formatAuditActorLabel(entry.actorName, entry.actorId, "System")}</div>
                            <div className="text-[11px] font-semibold capitalize text-muted-foreground">{roleLabel(entry.actorRole)}</div>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-extrabold capitalize ${BADGE_CLASS[category]}`}>
                              {verbLabel(entry.action)}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs font-bold capitalize text-muted-foreground">{moduleLabel(entry)}</td>
                          <td className="max-w-[380px] px-4 py-3 text-xs text-foreground">
                            <p className="truncate font-semibold">{entry.description || formatAuditActorLabel(undefined, entry.entityId, "--")}</p>
                            {entry.diffs && entry.diffs.length > 0 && (
                              <div className="mt-1.5 space-y-1 rounded-xl border border-border bg-muted/40 px-2.5 py-2 text-[11px]">
                                {entry.diffs.slice(0, 3).map((d, idx) => (
                                  <div key={`${d.field}-${idx}`} className="flex flex-wrap items-center gap-1">
                                    <span className="font-bold capitalize text-muted-foreground">{d.field}:</span>
                                    <span className="rounded bg-background px-1.5 py-0.5 font-mono text-[10px] text-rose-600 dark:text-rose-400">
                                      {d.from}
                                    </span>
                                    <span className="text-muted-foreground">→</span>
                                    <span className="rounded bg-background px-1.5 py-0.5 font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                                      {d.to}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-xs font-semibold text-muted-foreground">{entry.ipAddress || "--"}</td>
                        </tr>
                        {expanded && (
                          <tr className="bg-muted/25">
                            <td colSpan={6} className="px-4 py-4">
                              <dl className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
                                <div>
                                  <dt className="font-bold uppercase tracking-wide text-muted-foreground">Action</dt>
                                  <dd className="mt-1 font-semibold text-foreground">{entry.action}</dd>
                                </div>
                                <div>
                                  <dt className="font-bold uppercase tracking-wide text-muted-foreground">Actor</dt>
                                  <dd className="mt-1 break-all font-semibold text-foreground">{formatAuditActorLabel(entry.actorName, entry.actorId, "--")}</dd>
                                </div>
                                <div>
                                  <dt className="font-bold uppercase tracking-wide text-muted-foreground">Entity</dt>
                                  <dd className="mt-1 break-all font-semibold text-foreground">
                                    {entry.entityType || "--"}
                                    {formatAuditActorLabel(undefined, entry.entityId, "") ? ` / ${formatAuditActorLabel(undefined, entry.entityId, "")}` : ""}
                                  </dd>
                                </div>
                                <div>
                                  <dt className="font-bold uppercase tracking-wide text-muted-foreground">Source</dt>
                                  <dd className="mt-1 font-semibold text-foreground">{entry.source || "app"}</dd>
                                </div>
                                <div className="sm:col-span-2">
                                  <dt className="font-bold uppercase tracking-wide text-muted-foreground">Request / Description</dt>
                                  <dd className="mt-1 break-all font-semibold text-foreground">{entry.description || "--"}</dd>
                                </div>
                                <div className="sm:col-span-2">
                                  <dt className="font-bold uppercase tracking-wide text-muted-foreground">Device</dt>
                                  <dd className="mt-1 break-all font-semibold text-foreground">{entry.deviceInfo || "--"}</dd>
                                </div>
                              </dl>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {hasMore && (
            <div className="border-t border-border p-4 text-center">
              <button type="button" className="btn-secondary" onClick={() => void loadPage(offset + 100, true)} disabled={loading}>
                {loading ? <Loader2 size={16} className="animate-spin" /> : null} Load more
              </button>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
