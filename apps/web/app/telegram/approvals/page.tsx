"use client";

import Script from "next/script";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle
} from "lucide-react";
import type { TelegramPendingApprovalItem } from "@/lib/telegram/telegramTypes";

type TelegramWebAppApi = {
  initData?: string;
  ready?: () => void;
  expand?: () => void;
  HapticFeedback?: {
    notificationOccurred?: (type: "error" | "success" | "warning") => void;
  };
};

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebAppApi;
    };
  }
}

type CategoryFilter =
  | "all"
  | "concession"
  | "receipt_cancel"
  | "payroll_unlock"
  | "password_override"
  | "attendance_override";

type VerifiedAdminInfo = {
  uid: string;
  name: string;
  role: string;
  telegramUsername?: string;
};

const CATEGORY_TABS: Array<{ id: CategoryFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "concession", label: "Concessions" },
  { id: "receipt_cancel", label: "Receipts" },
  { id: "payroll_unlock", label: "Payroll" },
  { id: "password_override", label: "Password" },
  { id: "attendance_override", label: "Attendance" }
];

function categoryStyle(cat: string): { label: string; cls: string } {
  switch (cat) {
    case "concession":
      return { label: "Fee Concession", cls: "bg-indigo-100 text-indigo-700" };
    case "receipt_cancel":
      return { label: "Receipt Cancel", cls: "bg-rose-100 text-rose-700" };
    case "payroll_unlock":
      return { label: "Payroll Unlock", cls: "bg-amber-100 text-amber-800" };
    case "password_override":
      return { label: "Password Override", cls: "bg-sky-100 text-sky-700" };
    case "attendance_override":
      return { label: "Attendance Override", cls: "bg-emerald-100 text-emerald-700" };
    default:
      return { label: "Approval", cls: "bg-slate-100 text-slate-700" };
  }
}

export default function TelegramApprovalsMiniAppPage() {
  const [initData, setInitData] = useState("");
  const [sdkChecked, setSdkChecked] = useState(false);
  const [focusKey, setFocusKey] = useState("");
  const [adminInfo, setAdminInfo] = useState<VerifiedAdminInfo | null>(null);
  const [approvals, setApprovals] = useState<TelegramPendingApprovalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [notesByKey, setNotesByKey] = useState<Record<string, string>>({});
  const [tempPassByKey, setTempPassByKey] = useState<Record<string, string>>({});
  const [decidingKey, setDecidingKey] = useState<string | null>(null);
  const [confirmPending, setConfirmPending] = useState<{ key: string; decision: "approved" | "rejected" } | null>(null);
  const [banner, setBanner] = useState<{ kind: "success" | "error"; text: string; tempPassword?: string } | null>(null);

  const readTelegramWebApp = useCallback(() => {
    const webApp = window.Telegram?.WebApp;
    if (webApp) {
      webApp.ready?.();
      webApp.expand?.();
      if (webApp.initData) {
        setInitData(webApp.initData);
      }
      setSdkChecked(true);
      return true;
    }
    return false;
  }, []);

  useEffect(() => {
    const focusParam = new URLSearchParams(window.location.search).get("focus") || "";
    if (focusParam) setFocusKey(focusParam);

    if (readTelegramWebApp()) return;

    let attempts = 0;
    const timer = window.setInterval(() => {
      attempts += 1;
      if (readTelegramWebApp() || attempts >= 25) {
        window.clearInterval(timer);
        setSdkChecked(true);
      }
    }, 60);

    return () => window.clearInterval(timer);
  }, [readTelegramWebApp]);

  const loadApprovals = useCallback(async () => {
    if (!sdkChecked) return;
    if (!initData) {
      setLoading(false);
      setError("Open this approval screen from your authorized NarayanaOS Telegram Bot.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/telegram/mini-app/approvals", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-telegram-init-data": initData
        },
        body: JSON.stringify({ initData })
      });
      const data = (await response.json()) as {
        ok?: boolean;
        error?: string;
        admin?: VerifiedAdminInfo;
        approvals?: TelegramPendingApprovalItem[];
      };
      if (!response.ok || !data.ok) {
        throw new Error(data.error || "Unable to verify Telegram admin access.");
      }
      setAdminInfo(data.admin ?? null);
      setApprovals(Array.isArray(data.approvals) ? data.approvals : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load approvals");
    } finally {
      setLoading(false);
    }
  }, [initData, sdkChecked]);

  useEffect(() => {
    void loadApprovals();
  }, [loadApprovals]);

  const decide = async (item: TelegramPendingApprovalItem, decision: "approved" | "rejected") => {
    if (decidingKey || !initData) return;
    setDecidingKey(item.key);
    setBanner(null);
    try {
      const response = await fetch("/api/telegram/mini-app/decide", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-telegram-init-data": initData
        },
        body: JSON.stringify({
          initData,
          source: item.source,
          sourceId: item.sourceId,
          decision,
          notes: notesByKey[item.key] || "",
          ...(item.source === "password_reset" && tempPassByKey[item.key]?.trim()
            ? { tempPassword: tempPassByKey[item.key].trim() }
            : {})
        })
      });
      const result = (await response.json()) as {
        ok?: boolean;
        error?: string;
        message?: string;
        temporaryPassword?: string;
      };
      if (!response.ok || !result.ok) {
        throw new Error(result.error || "Decision failed");
      }

      window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred?.("success");
      setBanner({
        kind: "success",
        text: result.message || `Request ${decision}.`,
        tempPassword: result.temporaryPassword
      });
      setApprovals((prev) => prev.filter((row) => row.key !== item.key));
    } catch (err) {
      window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred?.("error");
      setBanner({
        kind: "error",
        text: err instanceof Error ? err.message : "Unable to process request"
      });
    } finally {
      setDecidingKey(null);
    }
  };

  const filtered = useMemo(() => {
    const list = category === "all" ? approvals : approvals.filter((item) => item.category === category);
    if (!focusKey) return list;
    return [...list].sort((a, b) => (a.key === focusKey ? -1 : b.key === focusKey ? 1 : 0));
  }, [approvals, category, focusKey]);

  return (
    <main className="min-h-screen bg-slate-50 px-3 py-4 text-slate-900 sm:px-5">
      <Script src="https://telegram.org/js/telegram-web-app.js" strategy="afterInteractive" onLoad={readTelegramWebApp} />

      <div className="mx-auto max-w-lg space-y-3.5 pb-10">
        {/* Compact Mobile Header */}
        <header className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-indigo-700">
                <ShieldCheck size={12} /> NarayanaOS Admin
              </span>
              <h1 className="mt-1 text-lg font-extrabold tracking-tight text-slate-900">Mobile Approvals</h1>
              {adminInfo && (
                <p className="mt-0.5 text-xs font-semibold text-slate-500">
                  {adminInfo.name} · <span className="uppercase">{adminInfo.role.replace("_", " ")}</span>
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => void loadApprovals()}
              disabled={loading}
              aria-label="Refresh approvals"
              className="grid h-9 w-9 place-items-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 active:scale-95"
            >
              <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
            </button>
          </div>

          <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
            {CATEGORY_TABS.map((tab) => {
              const count = tab.id === "all" ? approvals.length : approvals.filter((a) => a.category === tab.id).length;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategory(tab.id)}
                  className={`shrink-0 rounded-full border px-3 py-1 text-xs font-bold transition ${
                    category === tab.id
                      ? "border-indigo-600 bg-indigo-600 text-white"
                      : "border-slate-200 bg-white text-slate-600"
                  }`}
                >
                  {tab.label} ({count})
                </button>
              );
            })}
          </div>
        </header>

        {banner && (
          <div
            className={`rounded-2xl border p-3.5 text-xs font-bold shadow-sm ${
              banner.kind === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-rose-200 bg-rose-50 text-rose-800"
            }`}
          >
            <p>{banner.text}</p>
            {banner.tempPassword && (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-slate-900">
                <span className="flex items-center gap-1.5 font-mono text-xs font-extrabold">
                  <KeyRound size={14} className="text-indigo-600" /> {banner.tempPassword}
                </span>
                <button
                  type="button"
                  onClick={() => void navigator.clipboard?.writeText(banner.tempPassword!)}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700"
                >
                  <Copy size={12} /> Copy
                </button>
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="space-y-3 rounded-2xl border border-indigo-200 bg-white p-5 shadow-sm">
            <div className="flex items-start gap-2.5 text-slate-800">
              <ShieldAlert size={18} className="mt-0.5 shrink-0 text-indigo-600" />
              <div>
                <p className="text-sm font-extrabold">Telegram Session Required for Mobile Mini App</p>
                <p className="mt-1 text-xs font-medium leading-relaxed text-slate-600">
                  {error} You do <strong>not</strong> need this web page for normal mobile approvals — tap{" "}
                  <strong>✅ Approve</strong> or <strong>❌ Reject</strong> directly inside your Telegram chat, or send{" "}
                  <code className="rounded bg-slate-100 px-1.5 py-0.5">/pending</code> to your bot.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <Link
                href="/admin/approvals"
                className="inline-flex items-center justify-center rounded-xl bg-indigo-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-indigo-700"
              >
                Open Approvals in NarayanaOS ERP
              </Link>
              <Link
                href="/admin/settings?tab=telegram"
                className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-extrabold text-slate-700 hover:bg-slate-100"
              >
                Telegram Bot Settings
              </Link>
            </div>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-14 text-xs font-bold text-slate-500">
            <Loader2 size={18} className="mr-2 animate-spin text-indigo-600" /> Loading pending approvals…
          </div>
        ) : !error && filtered.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
            <CheckCircle2 size={32} className="mx-auto text-emerald-500" />
            <p className="mt-2 text-sm font-extrabold text-slate-800">All Caught Up</p>
            <p className="mt-1 text-xs font-medium text-slate-500">No pending admin approval requests in this queue.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((item) => {
              const badge = categoryStyle(item.category);
              const busy = decidingKey === item.key;
              const isFocused = focusKey === item.key;
              return (
                <article
                  key={item.key}
                  className={`rounded-2xl border bg-white p-4 shadow-sm ${
                    isFocused ? "border-indigo-500 ring-2 ring-indigo-500/20" : "border-slate-200"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${badge.cls}`}>
                      {badge.label}
                    </span>
                    {typeof item.amount === "number" && (
                      <span className="text-sm font-extrabold tabular-nums text-slate-900">
                        ₹{item.amount.toLocaleString("en-IN")}
                      </span>
                    )}
                  </div>

                  <h2 className="mt-2 text-sm font-extrabold text-slate-900">{item.title}</h2>
                  {item.subtitle && <p className="mt-0.5 text-xs font-semibold text-slate-500">{item.subtitle}</p>}
                  {item.description && <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700">{item.description}</p>}

                  <div className="mt-2.5 flex items-center justify-between text-[11px] font-semibold text-slate-400">
                    <span>By {item.requestedBy}</span>
                    {item.requestedAt && <span>{new Date(item.requestedAt).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</span>}
                  </div>

                  <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                    {item.source === "password_reset" && (
                      <input
                        type="text"
                        value={tempPassByKey[item.key] || ""}
                        onChange={(e) => setTempPassByKey((prev) => ({ ...prev, [item.key]: e.target.value }))}
                        placeholder="Optional temp password (min 8 chars, auto-generated if blank)"
                        className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold outline-none focus:border-indigo-500"
                      />
                    )}
                    <input
                      type="text"
                      value={notesByKey[item.key] || ""}
                      onChange={(e) => setNotesByKey((prev) => ({ ...prev, [item.key]: e.target.value }))}
                      placeholder="Optional review note…"
                      className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold outline-none focus:border-indigo-500"
                    />
                    {confirmPending?.key === item.key ? (
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          disabled={Boolean(decidingKey)}
                          onClick={() => {
                            const decision = confirmPending.decision;
                            setConfirmPending(null);
                            void decide(item, decision);
                          }}
                          className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold text-white shadow-sm active:scale-[0.98] disabled:opacity-50 ${
                            confirmPending.decision === "approved" ? "bg-emerald-600" : "bg-rose-600"
                          }`}
                        >
                          {busy ? (
                            <Loader2 size={14} className="animate-spin" />
                          ) : confirmPending.decision === "approved" ? (
                            <CheckCircle2 size={15} />
                          ) : (
                            <XCircle size={15} />
                          )}
                          {confirmPending.decision === "approved" ? "Confirm Approve" : "Confirm Reject"}
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(decidingKey)}
                          onClick={() => setConfirmPending(null)}
                          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 text-xs font-extrabold text-slate-700 active:scale-[0.98] disabled:opacity-50"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          disabled={Boolean(decidingKey)}
                          onClick={() => setConfirmPending({ key: item.key, decision: "approved" })}
                          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-xs font-extrabold text-white shadow-sm active:scale-[0.98] disabled:opacity-50"
                        >
                          {busy ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={15} />}
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(decidingKey)}
                          onClick={() => setConfirmPending({ key: item.key, decision: "rejected" })}
                          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 text-xs font-extrabold text-rose-700 active:scale-[0.98] disabled:opacity-50"
                        >
                          <XCircle size={15} />
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
