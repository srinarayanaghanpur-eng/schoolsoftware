"use client";

import { PageHeader } from "@/components/PageHeader";
import { usePopup } from "@/components/CenterPopup";
import { useAdminSession } from "@/components/AdminSessionContext";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";
import {
  DEFAULT_COMMUNICATION_SETTINGS,
  MERGE_TAGS,
  SMS_PROVIDERS,
  renderCommunicationTemplate,
  smsSegments,
  toWhatsAppNumber,
  type CommunicationSettings
} from "@/lib/communications";
import { CLASS_LABELS, CLASS_SELECTOR_CLASSES } from "@/lib/studentClasses";
import { useClassSections } from "@/lib/useClassSections";
import { isDesktopApp, openDesktopMessagingAgent } from "@/lib/desktopBridge";
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  MessageCircle,
  QrCode,
  RefreshCw,
  Save,
  Send,
  Settings2,
  Smartphone,
  Users,
  Wifi
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";

type Tab = "compose" | "openwa" | "gateway" | "logs";

type Recipient = {
  studentId: string;
  studentName: string;
  admissionNumber: string;
  className: string;
  section: string;
  phone: string;
  parentName?: string;
  dueAmount?: number;
};

type SendResult = { phone: string; name: string; ok: boolean; error?: string };

type LogRow = {
  id: string;
  channel: string;
  message: string;
  total: number;
  sent: number;
  failed: number;
  createdAt?: string;
  sentByName?: string;
};

type OpenWaStatusPayload = {
  reachable: boolean;
  sessionStatus: string;
  qr: string | null;
  engine?: string;
  error?: string;
};

const emptySettings: CommunicationSettings = { ...DEFAULT_COMMUNICATION_SETTINGS };

export default function CommunicationsPage() {
  const { hasPermission: dynamicHasPermission } = useAdminSession();
  const popup = usePopup();
  const { sectionsFor } = useClassSections();
  const canView = dynamicHasPermission("communication.view");
  const canSend = dynamicHasPermission("communication.create");
  const canEditSettings = dynamicHasPermission("communication.edit");

  const [tab, setTab] = useState<Tab>("compose");
  const [isDesktop, setIsDesktop] = useState(false);
  const [className, setClassName] = useState("");
  const [section, setSection] = useState("");
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState("");
  const [channel, setChannel] = useState<"openwa" | "whatsapp" | "sms">("openwa");
  const [loadingRecipients, setLoadingRecipients] = useState(false);
  const [sending, setSending] = useState(false);
  const [results, setResults] = useState<SendResult[]>([]);
  const [settings, setSettings] = useState<CommunicationSettings>(emptySettings);
  const [savingSettings, setSavingSettings] = useState(false);
  const [openwaStatus, setOpenwaStatus] = useState<OpenWaStatusPayload | null>(null);
  const [openwaBusy, setOpenwaBusy] = useState(false);
  const [openwaForm, setOpenwaForm] = useState({
    openwaEnabled: false,
    openwaBaseUrl: "http://127.0.0.1:2785",
    openwaSessionId: "default",
    openwaApiKey: ""
  });
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [error, setError] = useState("");

  const sectionOptions = className ? sectionsFor(className) : [];
  const selectedRecipients = recipients.filter((item) => selected.has(item.studentId));
  const waNumber = (phone: string) => toWhatsAppNumber(phone);
  const waLinks = useMemo(
    () =>
      selectedRecipients.map((item) => ({
        ...item,
        url: `https://wa.me/${waNumber(item.phone)}?text=${encodeURIComponent(
          renderCommunicationTemplate(message, {
            studentName: item.studentName,
            parentName: item.parentName,
            admissionNumber: item.admissionNumber,
            className: CLASS_LABELS[item.className] ?? item.className,
            section: item.section,
            dueAmount: item.dueAmount
          })
        )}`
      })),
    [selectedRecipients, message]
  );

  const previewSample = useMemo(() => {
    const sample = selectedRecipients[0] ?? recipients[0];
    if (!message.trim()) return "";
    return renderCommunicationTemplate(message, {
      studentName: sample?.studentName || "Aaka Vedha Sri",
      parentName: sample?.parentName || "Parent",
      admissionNumber: sample?.admissionNumber || "SNHS555",
      className: sample ? (CLASS_LABELS[sample.className] ?? sample.className) : "Class 8",
      section: sample?.section || "A",
      dueAmount: sample?.dueAmount ?? 12500
    });
  }, [message, recipients, selectedRecipients]);

  const loadOpenWa = async () => {
    try {
      const cfgRes = await adminApiRequest<{
        openwa: { enabled: boolean; baseUrl: string; sessionId: string; apiKeyMasked: string };
      }>("/api/admin/openwa/config", undefined, { fresh: true });
      if (cfgRes?.openwa) {
        setOpenwaForm({
          openwaEnabled: cfgRes.openwa.enabled,
          openwaBaseUrl: cfgRes.openwa.baseUrl,
          openwaSessionId: cfgRes.openwa.sessionId,
          openwaApiKey: cfgRes.openwa.apiKeyMasked
        });
      }
      const stRes = await adminApiRequest<{ status: OpenWaStatusPayload }>("/api/admin/openwa/status", undefined, {
        fresh: true
      });
      if (stRes?.status) setOpenwaStatus(stRes.status);
    } catch {
      // Optional gateway
    }
  };

  useEffect(() => {
    if (!canView) return;
    const desktop = isDesktopApp();
    setIsDesktop(desktop);
    void loadOpenWa();
    if (!desktop) return;
    void adminApiRequest<{ settings: CommunicationSettings }>("/api/admin/communications/settings")
      .then((data) => setSettings({ ...emptySettings, ...data.settings }))
      .catch(() => undefined);
  }, [canView]);

  useEffect(() => {
    if (!isDesktop || tab !== "logs" || logs.length > 0) return;
    setLogsLoading(true);
    void adminApiRequest<{ logs: LogRow[] }>("/api/admin/communications/logs", undefined, { fresh: true })
      .then((data) => setLogs(data.logs ?? []))
      .catch((err) => setError(err instanceof AdminApiError ? err.message : "Failed to load communication logs"))
      .finally(() => setLogsLoading(false));
  }, [isDesktop, tab, logs.length]);

  const loadRecipients = async () => {
    if (!className) {
      popup.error("Pick a class", "Choose a class first.");
      return;
    }
    setLoadingRecipients(true);
    setError("");
    try {
      const params = new URLSearchParams({ class: className });
      if (section) params.set("section", section);
      const data = await adminApiRequest<{ recipients: Recipient[] }>(
        `/api/admin/communications/recipients?${params.toString()}`,
        undefined,
        { fresh: true }
      );
      const list = data.recipients ?? [];
      setRecipients(list);
      setSelected(new Set(list.map((item) => item.studentId)));
      setResults([]);
      if (list.length === 0) setError("No students with a phone number in this class/section.");
    } catch (err) {
      setError(err instanceof AdminApiError ? err.message : "Unable to load recipients");
    } finally {
      setLoadingRecipients(false);
    }
  };

  const toggleRecipient = (studentId: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  };

  const selectAll = () => setSelected(new Set(recipients.map((item) => item.studentId)));
  const clearAll = () => setSelected(new Set());

  const sendOpenWa = async () => {
    if (sending) return;
    if (!message.trim()) {
      popup.error("Message is empty", "Write the message first.");
      return;
    }
    if (selectedRecipients.length === 0) {
      popup.error("No recipients", "Select at least one student.");
      return;
    }
    setSending(true);
    setError("");
    try {
      const data = await adminApiRequest<{ sent: number; failed: number; results: SendResult[] }>("/api/admin/openwa/send", {
        method: "POST",
        body: JSON.stringify({
          message,
          recipients: selectedRecipients.map((item) => ({
            name: item.studentName,
            parentName: item.parentName || "",
            admissionNumber: item.admissionNumber || "",
            className: CLASS_LABELS[item.className] ?? item.className,
            section: item.section || "",
            dueAmount: item.dueAmount,
            phone: item.phone,
            studentId: item.studentId
          }))
        })
      });
      setResults(data.results ?? []);
      setLogs([]);
      if (data.failed > 0) {
        popup.error("Partially sent via OpenWA", `${data.sent} sent, ${data.failed} failed. Check results below.`);
      } else {
        popup.success(`Sent ${data.sent} WhatsApp message(s) via OpenWA`);
      }
    } catch (err) {
      popup.error("OpenWA Send failed", err instanceof AdminApiError ? err.message : "Check OpenWA Gateway settings.");
    } finally {
      setSending(false);
    }
  };

  const sendAuto = async () => {
    if (sending) return;
    if (channel === "openwa") {
      await sendOpenWa();
      return;
    }
    if (!isDesktop) {
      popup.error("Use OpenWA for Web Sending", "Switch channel to OpenWA Gateway or open the desktop app for Cloud/SMS.");
      return;
    }
    if (!message.trim()) {
      popup.error("Message is empty", "Write the message first.");
      return;
    }
    if (selectedRecipients.length === 0) {
      popup.error("No recipients", "Select at least one student.");
      return;
    }
    setSending(true);
    setError("");
    try {
      const data = await adminApiRequest<{ sent: number; failed: number; results: SendResult[] }>(
        "/api/admin/communications/send",
        {
          method: "POST",
          body: JSON.stringify({
            channel,
            message,
            recipients: selectedRecipients.map((item) => ({
              name: item.studentName,
              phone: item.phone,
              studentId: item.studentId
            }))
          })
        }
      );
      setResults(data.results ?? []);
      setLogs([]);
      if (data.failed > 0) {
        popup.error("Partially sent", `${data.sent} sent, ${data.failed} failed. Check the results below.`);
      } else {
        popup.success(`Sent to ${data.sent} recipient(s)`);
      }
    } catch (err) {
      popup.error("Send failed", err instanceof AdminApiError ? err.message : "Please check gateway settings.");
    } finally {
      setSending(false);
    }
  };

  const saveOpenWaConfig = async (event: FormEvent) => {
    event.preventDefault();
    if (openwaBusy || !canEditSettings) return;
    setOpenwaBusy(true);
    try {
      await adminApiRequest("/api/admin/openwa/config", {
        method: "PUT",
        body: JSON.stringify(openwaForm)
      });
      await loadOpenWa();
      popup.success("OpenWA settings saved");
    } catch (err) {
      popup.error("Failed to save OpenWA config", err instanceof AdminApiError ? err.message : undefined);
    } finally {
      setOpenwaBusy(false);
    }
  };

  const startOpenWaSession = async () => {
    if (openwaBusy || !canEditSettings) return;
    setOpenwaBusy(true);
    try {
      const res = await adminApiRequest<{ status: OpenWaStatusPayload }>("/api/admin/openwa/status", {
        method: "POST",
        body: JSON.stringify({})
      });
      if (res?.status) setOpenwaStatus(res.status);
      popup.success("OpenWA session started", "Scan the QR code if shown below.");
    } catch (err) {
      popup.error("Could not start OpenWA session", err instanceof AdminApiError ? err.message : undefined);
    } finally {
      setOpenwaBusy(false);
    }
  };

  const copyPhoneList = async () => {
    const text = selectedRecipients.map((item) => `${item.studentName}: +${waNumber(item.phone)}`).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      popup.success("Copied", "Phone list copied to clipboard.");
    } catch {
      popup.error("Copy failed", "Select and copy manually.");
    }
  };

  const saveSettings = async (event: FormEvent) => {
    event.preventDefault();
    if (savingSettings) return;
    setSavingSettings(true);
    try {
      const data = await adminApiRequest<{ settings: CommunicationSettings }>("/api/admin/communications/settings", {
        method: "PUT",
        body: JSON.stringify(settings)
      });
      setSettings({ ...emptySettings, ...data.settings });
      popup.success("Gateway settings saved");
    } catch (err) {
      popup.error("Could not save", err instanceof AdminApiError ? err.message : "Please try again.");
    } finally {
      setSavingSettings(false);
    }
  };

  if (!canView) {
    return (
      <section className="p-7">
        <div className="card p-5 font-semibold text-destructive">Access denied.</div>
      </section>
    );
  }

  return (
    <>
      <PageHeader
        title="Communications & OpenWA"
        description={
          openwaForm.openwaEnabled
            ? "Web & Desktop automated WhatsApp (OpenWA) with merge tags, warm-up pacing, and PDF dispatch."
            : "Configure OpenWA Gateway to send WhatsApp & PDFs from Web, or use manual wa.me links."
        }
      />
      <section className="space-y-5 p-4 md:p-7">
        <div className="flex flex-wrap gap-2">
          {([
            { key: "compose", label: "Compose Broadcast", icon: Send },
            { key: "openwa", label: "OpenWA Gateway", icon: MessageCircle },
            ...(isDesktop
              ? [
                  { key: "gateway" as const, label: "SMS / Cloud API", icon: Settings2 },
                  { key: "logs" as const, label: "Send Logs", icon: Users }
                ]
              : [])
          ] as const).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold ${tab === item.key ? "btn-primary" : "btn-secondary"}`}
              >
                <Icon size={16} /> {item.label}
              </button>
            );
          })}
        </div>

        {error && <div className="card border-l-4 border-l-red-500 p-4 text-sm font-semibold text-red-500">{error}</div>}

        {!openwaForm.openwaEnabled && (
          <div className="card flex flex-wrap items-center justify-between gap-3 border-l-4 border-l-amber-500 p-4 text-sm font-semibold text-amber-700 dark:text-amber-300">
            <span>
              OpenWA Gateway is not enabled yet. Configure your OpenWA server (e.g. port 2785) to unlock direct automated WhatsApp &amp; PDF receipt sending right from the browser.
            </span>
            <button type="button" onClick={() => setTab("openwa")} className="btn-secondary !py-1.5 text-xs">
              Configure OpenWA →
            </button>
          </div>
        )}

        {tab === "compose" && (
          <div className="grid gap-5 xl:grid-cols-[1.15fr_0.85fr]">
            <div className="card space-y-4 p-5">
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-sm font-semibold">
                  Class
                  <select
                    className="field mt-1"
                    value={className}
                    onChange={(event) => {
                      setClassName(event.target.value);
                      setSection("");
                      setRecipients([]);
                      setSelected(new Set());
                    }}
                  >
                    <option value="">Select class</option>
                    {CLASS_SELECTOR_CLASSES.map((item) => (
                      <option key={item.id} value={item.id}>{item.label}</option>
                    ))}
                  </select>
                </label>
                <label className="text-sm font-semibold">
                  Section
                  <select
                    className="field mt-1"
                    value={section}
                    onChange={(event) => {
                      setSection(event.target.value);
                      setRecipients([]);
                      setSelected(new Set());
                    }}
                  >
                    <option value="">All sections</option>
                    {sectionOptions.map((item) => (
                      <option key={item} value={item}>{item}</option>
                    ))}
                  </select>
                </label>
                <div className="flex items-end">
                  <button type="button" className="btn-secondary w-full" onClick={() => void loadRecipients()} disabled={loadingRecipients}>
                    {loadingRecipients ? <Loader2 size={15} className="animate-spin" /> : <Users size={15} />} Load
                  </button>
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold">Message</span>
                  <span className="text-[11px] font-bold text-muted-foreground">Click a merge tag to insert:</span>
                </div>
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {MERGE_TAGS.map((tag) => (
                    <button
                      key={tag.key}
                      type="button"
                      onClick={() => setMessage((m) => (m ? `${m} ${tag.key}` : tag.key))}
                      className="rounded-lg border border-border bg-muted/60 px-2 py-1 text-[11px] font-bold text-foreground transition hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
                      title={tag.label}
                    >
                      {tag.key}
                    </button>
                  ))}
                </div>
                <textarea
                  className="field min-h-[140px]"
                  maxLength={2000}
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  placeholder="Dear [parent_name], fee reminder for [student_name] ([class]-[section]). Pending balance: [due_amount]. — [school_name]"
                />
                <span className="mt-1 block text-xs font-medium text-muted-foreground">
                  {message.length}/2000 chars · approx. {smsSegments(message)} SMS segment(s) · Selected recipients: <b>{selectedRecipients.length}</b>
                </span>
              </div>

              {previewSample && (
                <div className="rounded-xl border border-border bg-muted/35 p-3 text-xs">
                  <p className="mb-1 font-extrabold uppercase tracking-wide text-muted-foreground">Live Preview (1st Recipient)</p>
                  <p className="whitespace-pre-wrap text-foreground">{previewSample}</p>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold">Channel:</span>
                {([
                  { id: "openwa" as const, label: "OpenWA WhatsApp", show: true, icon: MessageCircle },
                  { id: "whatsapp" as const, label: "Cloud API / wa.me", show: true, icon: MessageCircle },
                  { id: "sms" as const, label: "SMS Gateway", show: isDesktop, icon: Smartphone }
                ]).filter((c) => c.show).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setChannel(item.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold ${channel === item.id ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}
                    >
                      <Icon size={14} /> {item.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap gap-2">
                {(channel === "openwa" || isDesktop) && (
                  <button
                    type="button"
                    className="btn-primary inline-flex items-center gap-2"
                    onClick={() => void sendAuto()}
                    disabled={!canSend || sending || selectedRecipients.length === 0}
                  >
                    {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                    {channel === "openwa" ? `Send via OpenWA (${selectedRecipients.length})` : "Auto send"}
                  </button>
                )}
                {isDesktop && (
                  <button type="button" className="btn-secondary inline-flex items-center gap-2" onClick={() => void openDesktopMessagingAgent()}>
                    <Smartphone size={16} /> Desktop Bulk Agent
                  </button>
                )}
                <button
                  type="button"
                  className="btn-secondary inline-flex items-center gap-2"
                  onClick={() => {
                    if (waLinks[0]) window.open(waLinks[0].url, "_blank", "noopener,noreferrer");
                  }}
                  disabled={waLinks.length === 0}
                >
                  <ExternalLink size={16} /> Open WhatsApp link
                </button>
                <button type="button" className="btn-secondary inline-flex items-center gap-2" onClick={() => void copyPhoneList()} disabled={selectedRecipients.length === 0}>
                  <Copy size={16} /> Copy phones
                </button>
              </div>

              {results.length > 0 && (
                <div className="rounded-xl border border-border p-3">
                  <p className="mb-2 text-sm font-bold">Last send results</p>
                  <ul className="max-h-56 space-y-1 overflow-auto text-xs">
                    {results.map((result, idx) => (
                      <li key={`${result.phone}-${idx}`} className="flex justify-between gap-3">
                        <span className="font-semibold">{result.name || "Recipient"} · {result.phone}</span>
                        <span className={result.ok ? "font-bold text-emerald-600" : "font-bold text-red-500"}>
                          {result.ok ? "Sent" : result.error || "Failed"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
                <p className="text-sm font-bold">{recipients.length} recipient(s) · {selected.size} selected</p>
                <div className="flex gap-2">
                  <button type="button" className="text-xs font-bold text-primary" onClick={selectAll}>Select all</button>
                  <button type="button" className="text-xs font-bold text-muted-foreground" onClick={clearAll}>Clear</button>
                </div>
              </div>
              <div className="max-h-[520px] overflow-auto">
                {recipients.length === 0 ? (
                  <p className="p-8 text-center text-sm text-muted-foreground">Load a class to see students with phone numbers.</p>
                ) : (
                  <ul className="divide-y divide-border">
                    {recipients.map((item) => (
                      <li key={item.studentId} className="flex items-center justify-between gap-3 px-4 py-2.5">
                        <label className="flex min-w-0 items-center gap-3">
                          <input
                            type="checkbox"
                            checked={selected.has(item.studentId)}
                            onChange={() => toggleRecipient(item.studentId)}
                          />
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold">{item.studentName}</span>
                            <span className="block text-xs text-muted-foreground">
                              {CLASS_LABELS[item.className] ?? item.className}{item.section ? ` - ${item.section}` : ""} · {item.phone}
                            </span>
                          </span>
                        </label>
                        {message && (
                          <a
                            href={`https://wa.me/${waNumber(item.phone)}?text=${encodeURIComponent(message)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-bold text-emerald-600"
                          >
                            wa.me
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}

        {tab === "openwa" && (
          <div className="grid gap-5 lg:grid-cols-2">
            <form onSubmit={saveOpenWaConfig} className="card space-y-4 p-5">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-extrabold"><MessageCircle size={18} className="text-emerald-600" /> OpenWA Gateway Sidecar</h2>
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                  Web + Desktop
                </span>
              </div>
              <label className="flex items-center justify-between text-sm font-semibold">
                Enable OpenWA Gateway
                <input
                  type="checkbox"
                  checked={openwaForm.openwaEnabled}
                  onChange={(e) => setOpenwaForm((f) => ({ ...f, openwaEnabled: e.target.checked }))}
                />
              </label>
              <label className="block text-sm font-semibold">
                Gateway Base URL
                <input
                  className="field mt-1"
                  required
                  value={openwaForm.openwaBaseUrl}
                  onChange={(e) => setOpenwaForm((f) => ({ ...f, openwaBaseUrl: e.target.value }))}
                  placeholder="http://127.0.0.1:2785"
                />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm font-semibold">
                  Session ID
                  <input
                    className="field mt-1"
                    required
                    value={openwaForm.openwaSessionId}
                    onChange={(e) => setOpenwaForm((f) => ({ ...f, openwaSessionId: e.target.value }))}
                    placeholder="default"
                  />
                </label>
                <label className="block text-sm font-semibold">
                  API Key (X-API-Key)
                  <input
                    className="field mt-1"
                    type="password"
                    value={openwaForm.openwaApiKey}
                    onChange={(e) => setOpenwaForm((f) => ({ ...f, openwaApiKey: e.target.value }))}
                    placeholder="Leave dots to keep saved key"
                  />
                </label>
              </div>
              <p className="text-xs text-muted-foreground">
                Supports OpenWA <code>v0.35.0</code> (<code>whatsapp-web.js</code> &amp; <code>baileys</code>) with built-in warm-up pacing, typing simulation, failure-streak breaker, and PDF/document attachments.
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="submit" className="btn-primary" disabled={!canEditSettings || openwaBusy}>
                  {openwaBusy ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Save OpenWA Config
                </button>
              </div>
            </form>

            <div className="card space-y-4 p-5">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-extrabold"><Wifi size={18} className="text-primary" /> Live Session &amp; QR Link</h2>
                <button type="button" onClick={() => void loadOpenWa()} className="btn-secondary !py-1.5 text-xs" disabled={openwaBusy}>
                  <RefreshCw size={13} /> Refresh Status
                </button>
              </div>
              <div className="rounded-xl border border-border bg-muted/40 p-4 text-sm space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Gateway Reachable:</span>
                  <span className={`font-bold ${openwaStatus?.reachable ? "text-emerald-600" : "text-destructive"}`}>
                    {openwaStatus?.reachable ? "Yes (Online)" : "Unreachable"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Session Status:</span>
                  <span className="inline-flex items-center gap-1 font-bold text-foreground">
                    {(openwaStatus?.sessionStatus === "WORKING" || openwaStatus?.sessionStatus === "ready") && (
                      <CheckCircle2 size={14} className="text-emerald-600" />
                    )}
                    {openwaStatus?.sessionStatus || "Unknown"}
                  </span>
                </div>
                {openwaStatus?.engine && (
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Engine:</span>
                    <span className="font-mono text-xs font-bold">{openwaStatus.engine}</span>
                  </div>
                )}
                {openwaStatus?.error && <p className="text-xs font-semibold text-destructive">{openwaStatus.error}</p>}
              </div>

              {openwaStatus?.qr && (
                <div className="flex flex-col items-center gap-2 rounded-xl border border-border bg-white p-4 text-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={openwaStatus.qr} alt="OpenWA WhatsApp QR" className="h-44 w-44 object-contain" />
                  <p className="text-xs font-bold text-slate-700">Scan with WhatsApp Linked Devices</p>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void startOpenWaSession()} className="btn-secondary" disabled={!canEditSettings || openwaBusy}>
                  <QrCode size={15} /> Create / Start Session
                </button>
              </div>
            </div>
          </div>
        )}

        {tab === "gateway" && (
          <form onSubmit={saveSettings} className="grid gap-5 lg:grid-cols-2">
            <div className="card space-y-4 p-5">
              <h2 className="flex items-center gap-2 font-bold"><Smartphone size={18} /> SMS Gateway</h2>
              <label className="flex items-center justify-between text-sm font-semibold">
                Enable SMS
                <input type="checkbox" checked={settings.smsEnabled} onChange={(event) => setSettings({ ...settings, smsEnabled: event.target.checked })} />
              </label>
              <label className="text-sm font-semibold">
                Provider
                <select className="field mt-1" value={settings.smsProvider} onChange={(event) => setSettings({ ...settings, smsProvider: event.target.value as CommunicationSettings["smsProvider"] })}>
                  {SMS_PROVIDERS.map((item) => (
                    <option key={item.value} value={item.value}>{item.label}</option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-semibold">
                API URL
                <input className="field mt-1" value={settings.smsApiUrl} onChange={(event) => setSettings({ ...settings, smsApiUrl: event.target.value })} placeholder="https://api.ctrlshiftm.com/v1/sms/send" />
              </label>
              <label className="text-sm font-semibold">
                API key
                <input className="field mt-1" type="password" value={settings.smsApiKey} onChange={(event) => setSettings({ ...settings, smsApiKey: event.target.value })} placeholder="Leave dots to keep saved key" />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm font-semibold">
                  Sender ID
                  <input className="field mt-1" value={settings.smsSenderId} onChange={(event) => setSettings({ ...settings, smsSenderId: event.target.value })} placeholder="SCHOOL" />
                </label>
                <label className="text-sm font-semibold">
                  Template ID (DLT)
                  <input className="field mt-1" value={settings.smsTemplateId} onChange={(event) => setSettings({ ...settings, smsTemplateId: event.target.value })} />
                </label>
              </div>
            </div>

            <div className="card space-y-4 p-5">
              <h2 className="flex items-center gap-2 font-bold"><MessageCircle size={18} /> WhatsApp Cloud API</h2>
              <label className="flex items-center justify-between text-sm font-semibold">
                Enable WhatsApp Cloud API
                <input type="checkbox" checked={settings.whatsappEnabled} onChange={(event) => setSettings({ ...settings, whatsappEnabled: event.target.checked })} />
              </label>
              <label className="text-sm font-semibold">
                Cloud API token
                <input className="field mt-1" type="password" value={settings.whatsappToken} onChange={(event) => setSettings({ ...settings, whatsappToken: event.target.value })} placeholder="Leave dots to keep saved token" />
              </label>
              <label className="text-sm font-semibold">
                Phone number ID
                <input className="field mt-1" value={settings.whatsappPhoneNumberId} onChange={(event) => setSettings({ ...settings, whatsappPhoneNumberId: event.target.value })} />
              </label>
              <div className="flex justify-end">
                <button className="btn-primary inline-flex items-center gap-2" disabled={!canEditSettings || savingSettings}>
                  {savingSettings ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save gateway
                </button>
              </div>
            </div>
          </form>
        )}

        {tab === "logs" && (
          <div className="card overflow-x-auto">
            <div className="px-4 py-3 text-sm font-bold">Recent sends (100)</div>
            {logsLoading ? (
              <div className="flex justify-center p-10"><Loader2 className="animate-spin" /></div>
            ) : logs.length === 0 ? (
              <p className="p-8 text-center text-sm text-muted-foreground">No messages sent yet.</p>
            ) : (
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-3">When</th>
                    <th className="px-4 py-3">Channel</th>
                    <th className="px-4 py-3">Message</th>
                    <th className="px-4 py-3 text-right">Sent</th>
                    <th className="px-4 py-3 text-right">Failed</th>
                    <th className="px-4 py-3">By</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => (
                    <tr key={log.id} className="border-b border-border/60 last:border-0">
                      <td className="px-4 py-3">{String(log.createdAt ?? "").slice(0, 16).replace("T", " ")}</td>
                      <td className="px-4 py-3 font-semibold capitalize">{log.channel}</td>
                      <td className="max-w-[420px] truncate px-4 py-3 text-muted-foreground">{log.message}</td>
                      <td className="px-4 py-3 text-right font-bold text-emerald-600">{log.sent}</td>
                      <td className={`px-4 py-3 text-right font-bold ${log.failed > 0 ? "text-red-500" : "text-muted-foreground"}`}>{log.failed}</td>
                      <td className="px-4 py-3">{log.sentByName || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </section>
    </>
  );
}
