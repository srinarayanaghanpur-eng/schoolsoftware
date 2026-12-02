"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Bot,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Webhook
} from "lucide-react";
import { useAdminSession } from "@/components/AdminSessionContext";
import { usePopup } from "@/components/CenterPopup";
import { PasswordInput } from "@/components/PasswordInput";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";
import type { TelegramAdminMapping, TelegramAlertCategory, TelegramSettingsPublicView } from "@/lib/telegram/telegramTypes";

type AdminUserOption = {
  uid: string;
  name: string;
  role: string;
  email: string;
};

type WebhookInfo = {
  url?: string;
  pending_update_count?: number;
  last_error_message?: string;
};

const ALERT_LABELS: Array<{ key: TelegramAlertCategory; label: string; hint: string }> = [
  { key: "concession", label: "Fee Concessions", hint: "New student concession approval requests" },
  { key: "receipt_cancel", label: "Receipt Cancellations", hint: "Void / receipt cancellation requests" },
  { key: "payroll_unlock", label: "Payroll Unlock", hint: "Accountant daily payroll access requests (Super Admin)" },
  { key: "password_override", label: "Password Override", hint: "Staff / admin password reset requests" },
  { key: "attendance_override", label: "Attendance Override", hint: "Admin-level attendance override approval requests" },
  { key: "leave_request", label: "Leave Requests", hint: "Staff & teacher leave approval requests" },
  { key: "change_request", label: "Data Change Requests", hint: "Edit or delete approval requests from staff" }
];

function generateLocalSecret(): string {
  const bytes = new Uint8Array(24);
  if (typeof window !== "undefined" && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function TelegramSettingsPanel() {
  const { role, hasPermission } = useAdminSession();
  const popup = usePopup();
  const canView = hasPermission("settings.view") || hasPermission("settings.edit");
  const canEdit = hasPermission("settings.edit") && (role === "super_admin" || role === "admin" || role === "settings_manager");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [acting, setActing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<TelegramSettingsPublicView | null>(null);
  const [adminUsers, setAdminUsers] = useState<AdminUserOption[]>([]);
  const [endpoints, setEndpoints] = useState({ webhookUrl: "", miniAppUrl: "" });
  const [webhookInfo, setWebhookInfo] = useState<WebhookInfo | null>(null);

  // Editable form state
  const [enabled, setEnabled] = useState(false);
  const [botTokenInput, setBotTokenInput] = useState("");
  const [botUsername, setBotUsername] = useState("");
  const [webhookSecretInput, setWebhookSecretInput] = useState("");
  const [miniAppUrl, setMiniAppUrl] = useState("https://snhssoftware.vercel.app");
  const [includeMiniAppButton, setIncludeMiniAppButton] = useState(false);
  const [chatIdsText, setChatIdsText] = useState("");
  const [mappings, setMappings] = useState<TelegramAdminMapping[]>([]);
  const [alerts, setAlerts] = useState<Record<TelegramAlertCategory, boolean>>({
    concession: true,
    receipt_cancel: true,
    payroll_unlock: true,
    password_override: true,
    attendance_override: true,
    leave_request: true,
    change_request: true
  });

  const hydrate = useCallback(
    (data: TelegramSettingsPublicView, ep?: { webhookUrl: string; miniAppUrl: string }) => {
      setSettings(data);
      setEnabled(data.enabled);
      setBotTokenInput("");
      setBotUsername(data.botUsername || "");
      setWebhookSecretInput("");
      setMiniAppUrl(data.miniAppUrl || "https://snhssoftware.vercel.app");
      setIncludeMiniAppButton(Boolean(data.includeMiniAppButton));
      setChatIdsText((data.adminChatIds ?? []).join(", "));
      setMappings(data.usernameMappings ?? []);
      setAlerts(data.alerts);
      if (ep) setEndpoints(ep);
    },
    []
  );

  const load = useCallback(async () => {
    if (!canView) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await adminApiRequest<{
        ok: true;
        settings: TelegramSettingsPublicView;
        adminUsers: AdminUserOption[];
        endpoints: { webhookUrl: string; miniAppUrl: string };
      }>("/api/admin/telegram/settings", undefined, { fresh: true });
      setAdminUsers(res.adminUsers ?? []);
      hydrate(res.settings, res.endpoints);
    } catch (err) {
      setError(err instanceof AdminApiError ? err.message : "Failed to load Telegram settings.");
    } finally {
      setLoading(false);
    }
  }, [canView, hydrate]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async () => {
    if (!canEdit || saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await adminApiRequest<{
        ok: true;
        settings: TelegramSettingsPublicView;
        endpoints: { webhookUrl: string; miniAppUrl: string };
      }>("/api/admin/telegram/settings", {
        method: "PUT",
        body: JSON.stringify({
          enabled,
          ...(botTokenInput.trim() ? { botToken: botTokenInput.trim() } : {}),
          botUsername: botUsername.trim(),
          ...(webhookSecretInput.trim() ? { webhookSecret: webhookSecretInput.trim() } : {}),
          miniAppUrl: miniAppUrl.trim(),
          includeMiniAppButton,
          adminChatIds: chatIdsText,
          usernameMappings: mappings,
          alerts
        })
      });
      hydrate(res.settings, res.endpoints);
      popup.success("Telegram settings saved", "Bot configuration and authorized admin mappings updated.");
    } catch (err) {
      setError(err instanceof AdminApiError ? err.message : "Unable to save Telegram settings.");
    } finally {
      setSaving(false);
    }
  };

  const runAction = async (action: "register_webhook" | "webhook_info" | "test_alert") => {
    if (!canEdit || acting) return;
    setActing(action);
    setError(null);
    try {
      const res = await adminApiRequest<{
        ok: true;
        message?: string;
        webhookUrl?: string;
        webhookInfo?: WebhookInfo;
      }>("/api/admin/telegram/settings", {
        method: "POST",
        body: JSON.stringify({ action })
      });
      if (action === "webhook_info" && res.webhookInfo) {
        setWebhookInfo(res.webhookInfo);
        popup.info("Webhook status fetched", res.webhookInfo.url ? `Active: ${res.webhookInfo.url}` : "No webhook registered yet.");
      } else {
        popup.success("Telegram Bot", res.message || "Completed.");
      }
    } catch (err) {
      setError(err instanceof AdminApiError ? err.message : "Telegram bot action failed.");
    } finally {
      setActing(null);
    }
  };

  const addMapping = () => {
    const defaultUser = adminUsers[0];
    setMappings((prev) => [
      ...prev,
      {
        telegramUsername: "",
        telegramUserId: "",
        erpUid: defaultUser?.uid ?? "",
        erpRole: defaultUser?.role ?? "admin",
        erpName: defaultUser?.name ?? ""
      }
    ]);
  };

  const updateMapping = (index: number, patch: Partial<TelegramAdminMapping>) => {
    setMappings((prev) =>
      prev.map((row, idx) => {
        if (idx !== index) return row;
        const next = { ...row, ...patch };
        if (patch.erpUid) {
          const matched = adminUsers.find((u) => u.uid === patch.erpUid);
          if (matched) {
            next.erpRole = matched.role;
            next.erpName = matched.name;
          }
        }
        return next;
      })
    );
  };

  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      popup.success("Copied", `${label} copied to clipboard.`);
    } catch {
      popup.info(label, value);
    }
  };

  if (!canView) return null;

  return (
    <div className="space-y-4">
      <div className="card p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-sky-500/15 text-sky-600 dark:text-sky-400">
              <Bot size={22} />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-extrabold text-foreground">Telegram Admin Approval Bot</h3>
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-emerald-700 dark:text-emerald-400">
                  Admin Approvals Only
                </span>
              </div>
              <p className="mt-1 text-xs font-medium text-muted-foreground">
                Free Telegram Bot + Mini App integration strictly for authorized NarayanaOS Admins. No teacher or parent notifications are ever sent here.
              </p>
            </div>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-muted/40 px-3.5 py-2 text-xs font-extrabold text-foreground">
            <input
              type="checkbox"
              checked={enabled}
              disabled={!canEdit || loading}
              onChange={(e) => setEnabled(e.target.checked)}
              className="h-4 w-4 accent-primary"
            />
            {enabled ? "Bot Enabled" : "Bot Disabled"}
          </label>
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-xs font-semibold text-destructive">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-10 text-xs font-semibold text-muted-foreground">
            <Loader2 size={16} className="mr-2 animate-spin" /> Loading Telegram configuration…
          </div>
        ) : (
          <div className="mt-5 space-y-5">
            {/* Core Bot Credentials */}
            <div className="grid gap-4 md:grid-cols-2">
              <label className="block text-xs font-bold text-foreground">
                Bot Token (@BotFather)
                <PasswordInput
                  className="field mt-1"
                  value={botTokenInput}
                  disabled={!canEdit}
                  onChange={(e) => setBotTokenInput(e.target.value)}
                  placeholder={settings?.hasBotToken ? `Saved (${settings.botTokenPreview}) — enter new to replace` : "1234567890:AAH..."}
                />
                <span className="mt-1 block text-[11px] font-medium text-muted-foreground">
                  {settings?.hasBotToken ? "Token stored securely on server." : "Create a bot with @BotFather in Telegram to get a free token."}
                </span>
              </label>

              <label className="block text-xs font-bold text-foreground">
                Bot Username (optional)
                <input
                  className="field mt-1"
                  value={botUsername}
                  disabled={!canEdit}
                  onChange={(e) => setBotUsername(e.target.value)}
                  placeholder="snhs_approvals_bot"
                />
              </label>

              <label className="block text-xs font-bold text-foreground">
                Authorized Admin Telegram Chat IDs *
                <input
                  className="field mt-1 font-mono"
                  value={chatIdsText}
                  disabled={!canEdit}
                  onChange={(e) => setChatIdsText(e.target.value)}
                  placeholder="e.g. 987654321, 112233445"
                />
                <span className="mt-1 block text-[11px] font-medium text-muted-foreground">
                  Comma-separated numeric Telegram user/chat IDs (message @userinfobot in Telegram to get your ID).
                </span>
              </label>

              <label className="block text-xs font-bold text-foreground">
                Public App URL (for Mini App &amp; Webhook)
                <input
                  className="field mt-1"
                  value={miniAppUrl}
                  disabled={!canEdit}
                  onChange={(e) => setMiniAppUrl(e.target.value)}
                  placeholder="https://snhssoftware.vercel.app"
                />
                <span className="mt-1 block text-[11px] font-medium text-muted-foreground">
                  Must be HTTPS so Telegram Mini App (`web_app`) buttons work cleanly.
                </span>
              </label>

              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-foreground">Webhook Secret Token</label>
                <div className="mt-1 flex flex-wrap gap-2">
                  <PasswordInput
                    className="field min-w-[240px] flex-1 font-mono"
                    value={webhookSecretInput}
                    disabled={!canEdit}
                    onChange={(e) => setWebhookSecretInput(e.target.value)}
                    placeholder={settings?.hasWebhookSecret ? `Saved (${settings.webhookSecretPreview}) — leave blank to keep` : "Generate or paste secret"}
                  />
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => setWebhookSecretInput(generateLocalSecret())}
                      className="btn-secondary text-xs"
                    >
                      <KeyRound size={14} /> Generate Secret
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Admin Mapping Table */}
            <div className="rounded-xl border border-border bg-muted/25 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-foreground">
                    <ShieldCheck size={14} className="text-primary" /> Telegram Admin → ERP Role Mapping
                  </h4>
                  <p className="mt-0.5 text-[11px] font-medium text-muted-foreground">
                    Every approval inside Telegram validates that the sender matches one of these active ERP admin accounts.
                  </p>
                </div>
                {canEdit && (
                  <button type="button" onClick={addMapping} className="btn-secondary !py-1.5 text-xs">
                    <Plus size={14} /> Add Mapping
                  </button>
                )}
              </div>

              {mappings.length === 0 ? (
                <p className="mt-3 rounded-lg border border-dashed border-border bg-card px-3 py-4 text-center text-xs font-medium text-muted-foreground">
                  No admin mappings yet. Click &ldquo;Add Mapping&rdquo; to map your Telegram User ID / @username to your ERP Admin login.
                </p>
              ) : (
                <div className="mt-3 space-y-2">
                  {mappings.map((row, index) => (
                    <div key={index} className="grid gap-2 rounded-xl border border-border bg-card p-3 sm:grid-cols-12 sm:items-center">
                      <input
                        className="field sm:col-span-3"
                        disabled={!canEdit}
                        value={row.telegramUserId ?? ""}
                        onChange={(e) => updateMapping(index, { telegramUserId: e.target.value })}
                        placeholder="Telegram User ID"
                        aria-label="Telegram User ID"
                      />
                      <input
                        className="field sm:col-span-3"
                        disabled={!canEdit}
                        value={row.telegramUsername ?? ""}
                        onChange={(e) => updateMapping(index, { telegramUsername: e.target.value })}
                        placeholder="@username (no @ needed)"
                        aria-label="Telegram Username"
                      />
                      <select
                        className="field sm:col-span-5 text-xs font-bold"
                        disabled={!canEdit}
                        value={row.erpUid}
                        onChange={(e) => updateMapping(index, { erpUid: e.target.value })}
                        aria-label="Mapped ERP Admin"
                      >
                        <option value="">Select ERP Admin…</option>
                        {adminUsers.map((u) => (
                          <option key={u.uid} value={u.uid}>
                            {u.name} ({u.role})
                          </option>
                        ))}
                      </select>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => setMappings((prev) => prev.filter((_, i) => i !== index))}
                          className="grid h-9 w-9 place-items-center rounded-lg border border-border text-destructive transition hover:bg-destructive/10 sm:col-span-1"
                          aria-label="Remove mapping"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Alert Toggles */}
            <div>
              <h4 className="mb-2 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                Instant Alert Categories
              </h4>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {ALERT_LABELS.map((item) => (
                  <label
                    key={item.key}
                    className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-card p-3 transition hover:border-primary/40"
                  >
                    <input
                      type="checkbox"
                      checked={alerts[item.key]}
                      disabled={!canEdit}
                      onChange={(e) => setAlerts((prev) => ({ ...prev, [item.key]: e.target.checked }))}
                      className="mt-0.5 h-4 w-4 accent-primary"
                    />
                    <span className="min-w-0">
                      <span className="block text-xs font-extrabold text-foreground">{item.label}</span>
                      <span className="block text-[11px] font-medium text-muted-foreground">{item.hint}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-muted/20 px-3.5 py-2.5 text-xs font-bold text-foreground">
                <input
                  type="checkbox"
                  checked={includeMiniAppButton}
                  disabled={!canEdit}
                  onChange={(e) => setIncludeMiniAppButton(e.target.checked)}
                  className="h-4 w-4 accent-primary"
                />
                <span>
                  Also include &ldquo;Open Mobile Web Screen&rdquo; (web_app) button below Approve / Reject
                  <span className="block text-[11px] font-medium text-muted-foreground">
                    Leave unchecked for clean one-tap ✅ Approve / ❌ Reject buttons directly inside Telegram chat.
                  </span>
                </span>
              </label>
            </div>

            {settings?.lastAlertStatus && (
              <div
                className={`rounded-xl border p-3 text-xs font-semibold ${
                  settings.lastAlertStatus === "sent"
                    ? "border-emerald-200 bg-emerald-50/70 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300"
                    : settings.lastAlertStatus === "failed"
                      ? "border-destructive/40 bg-destructive/10 text-destructive"
                      : "border-amber-200 bg-amber-50/70 text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300"
                }`}
              >
                <p>
                  <strong>Last Telegram Delivery ({settings.lastAlertStatus.toUpperCase()}):</strong>{" "}
                  {settings.lastAlertTitle || "Approval Alert"}
                  {settings.lastAlertAt ? ` · ${new Date(settings.lastAlertAt).toLocaleString("en-IN")}` : ""}
                </p>
                {settings.lastAlertError && <p className="mt-1">Details: {settings.lastAlertError}</p>}
              </div>
            )}

            {/* Endpoints Summary */}
            <div className="grid gap-2 rounded-xl border border-border bg-muted/20 p-3 text-xs sm:grid-cols-2">
              <div className="flex items-center justify-between gap-2 rounded-lg bg-card px-3 py-2">
                <div className="min-w-0">
                  <span className="block text-[10px] font-extrabold uppercase text-muted-foreground">Webhook URL</span>
                  <span className="block truncate font-mono text-[11px] font-semibold text-foreground">{endpoints.webhookUrl}</span>
                </div>
                <button type="button" onClick={() => void copyText(endpoints.webhookUrl, "Webhook URL")} className="rounded p-1.5 hover:bg-muted">
                  <Copy size={13} />
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 rounded-lg bg-card px-3 py-2">
                <div className="min-w-0">
                  <span className="block text-[10px] font-extrabold uppercase text-muted-foreground">Mini App URL</span>
                  <span className="block truncate font-mono text-[11px] font-semibold text-foreground">{endpoints.miniAppUrl}</span>
                </div>
                <button type="button" onClick={() => void copyText(endpoints.miniAppUrl, "Mini App URL")} className="rounded p-1.5 hover:bg-muted">
                  <Copy size={13} />
                </button>
              </div>
            </div>

            {webhookInfo && (
              <div className="rounded-xl border border-border bg-muted/30 p-3 text-xs font-medium text-foreground">
                <p><strong>Registered Webhook:</strong> {webhookInfo.url || "Not set"}</p>
                <p><strong>Pending Updates:</strong> {webhookInfo.pending_update_count ?? 0}</p>
                {webhookInfo.last_error_message && (
                  <p className="text-destructive"><strong>Last Telegram Error:</strong> {webhookInfo.last_error_message}</p>
                )}
              </div>
            )}

            {/* Action Buttons */}
            {canEdit && (
              <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
                <button type="button" onClick={() => void handleSave()} disabled={saving} className="btn-primary text-xs">
                  {saving ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                  {saving ? "Saving…" : "Save Telegram Settings"}
                </button>
                <button
                  type="button"
                  onClick={() => void runAction("register_webhook")}
                  disabled={Boolean(acting) || !settings?.hasBotToken}
                  className="btn-secondary text-xs"
                >
                  {acting === "register_webhook" ? <Loader2 size={14} className="animate-spin" /> : <Webhook size={14} />}
                  Register Webhook
                </button>
                <button
                  type="button"
                  onClick={() => void runAction("webhook_info")}
                  disabled={Boolean(acting) || !settings?.hasBotToken}
                  className="btn-secondary text-xs"
                >
                  <RefreshCw size={14} /> Check Webhook
                </button>
                <button
                  type="button"
                  onClick={() => void runAction("test_alert")}
                  disabled={Boolean(acting) || !settings?.hasBotToken}
                  className="btn-secondary text-xs"
                >
                  {acting === "test_alert" ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                  Send Test Alert
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
