"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useAdminSession } from "@/components/AdminSessionContext";
import { useAcademicYears } from "@/components/AcademicYearContext";
import { adminApiRequest } from "@/lib/adminApiClient";
import { AI_PERMISSIONS } from "@/lib/ai/aiPermissions";
import {
  MessageSquare,
  IndianRupee,
  FileText,
  BarChart3,
  Users,
  GraduationCap,
  ShieldAlert,
  Bot,
  Megaphone,
  AlertTriangle,
  XCircle,
  Loader2,
  X,
  Sparkles,
  RefreshCw,
  CheckCircle2,
  Search,
  Settings2
} from "lucide-react";
import { AIToolSidebar } from "@/components/ai/AIToolSidebar";
import { AIChatPanel } from "@/components/ai/AIChatPanel";
import { DuesSummaryPanel } from "@/components/ai/DuesSummaryPanel";

interface ToolItem {
  id: string;
  label: string;
  icon: typeof Bot;
  permission: string;
}

const AI_TOOLS: ToolItem[] = [
  { id: "chat", label: "General Chat", icon: MessageSquare, permission: AI_PERMISSIONS.CHAT },
  { id: "dues", label: "Dues Summary", icon: BarChart3, permission: AI_PERMISSIONS.SUMMARIZE_REPORTS },
  { id: "fee_reminder", label: "Fee Reminder AI", icon: IndianRupee, permission: AI_PERMISSIONS.GENERATE_FEE_MESSAGE },
  { id: "notice", label: "Notice Generator", icon: Megaphone, permission: AI_PERMISSIONS.GENERATE_NOTICE },
  { id: "parent_message", label: "Parent Message Writer", icon: Users, permission: AI_PERMISSIONS.CHAT },
  { id: "teacher_message", label: "Teacher Message Writer", icon: GraduationCap, permission: AI_PERMISSIONS.CHAT },
  { id: "report", label: "Report Explainer", icon: FileText, permission: AI_PERMISSIONS.SUMMARIZE_REPORTS }
];

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
  tool?: string;
};

interface DuesSummaryData {
  totalStudents: number;
  totalDueAmount: number;
  classWiseSummary: Array<{ class: string; studentCount: number; totalDue: number }>;
  topDueCases: Array<{ studentName: string; totalDue: number }>;
  suggestedReminderPlan: string;
  summaryUpdatedAt?: string | null;
}

type LiveContextSnapshot = {
  schoolName: string;
  academicYearId: string;
  academicYearName: string;
  syncedAt: string;
  students: { total: number; totalClasses: number };
  teachers: { total: number };
  attendance: { staffPresent: number; staffAbsent: number; studentPresent: number; studentAbsent: number };
  fee: { summary: { totalDueAmount: number; totalDueStudents: number; collectedToday: number } };
  pendingApprovals: number;
};

type StudentOption = {
  id: string;
  studentName?: string;
  admissionNumber?: string;
  class?: string;
  section?: string;
};

const PLACEHOLDERS: Record<string, string> = {
  chat: "Ask AI about student counts, fee dues, today's attendance, or recent notices…",
  fee_reminder: "Search a student above or enter their Admission No / Student ID…",
  notice: "Describe the notice topic (e.g., Holiday tomorrow due to heavy rain)…",
  dues: "Ask about dues or click Summarize Dues…",
  parent_message: "Describe the parent message you want to draft…",
  teacher_message: "Describe the staff/teacher announcement to draft…",
  report: "Paste report figures or ask AI to explain current ERP numbers…"
};

const TOOL_DESCRIPTIONS: Record<string, string> = {
  chat: "Answers questions using live synced NarayanaOS student, attendance, notice, and fee records.",
  dues: "Aggregates live studentFeeSummaries for the active academic year.",
  fee_reminder: "Generates a fee reminder with actual pending dues from canonical fee summaries.",
  notice: "Drafts structured school circulars for parents, students, or staff.",
  parent_message: "Drafts polite parent communication enriched with live school context.",
  teacher_message: "Drafts internal staff circulars & instructions.",
  report: "Summarizes operational & finance metrics into plain takeaways."
};

const QUICK_PROMPTS: Record<string, string[]> = {
  chat: [
    "Give me a live school snapshot (students, staff, attendance, and dues).",
    "Which classes currently have the highest pending fee dues?",
    "Summarize today's attendance and any pending approvals."
  ],
  parent_message: [
    "Draft a reminder about upcoming fee payment deadline.",
    "Draft a message inviting parents to a PTM this Saturday at 10 AM."
  ],
  teacher_message: [
    "Remind all teachers to submit exam marks by Friday 4 PM.",
    "Share tomorrow's staff briefing timing and attendance reminder."
  ],
  report: [
    "Explain our current fee collection progress and top due classes.",
    "Summarize class-wise enrollment distribution."
  ]
};

export default function AiAgentPage() {
  const { hasPermission, loading: sessionLoading } = useAdminSession();
  const { selectedYear } = useAcademicYears();

  const [activeTool, setActiveTool] = useState("chat");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [quotaMode, setQuotaMode] = useState<string | null>(null);
  const [showRightPanel, setShowRightPanel] = useState(true);

  const [liveContext, setLiveContext] = useState<LiveContextSnapshot | null>(null);
  const [syncingContext, setSyncingContext] = useState(false);
  const [contextError, setContextError] = useState<string | null>(null);

  // Student search picker for Fee Reminder tool
  const [studentQuery, setStudentQuery] = useState("");
  const [studentHits, setStudentHits] = useState<StudentOption[]>([]);
  const [searchingStudents, setSearchingStudents] = useState(false);

  // Dues Summary state
  const [duesData, setDuesData] = useState<DuesSummaryData | null>(null);
  const [duesLoading, setDuesLoading] = useState(false);
  const [duesError, setDuesError] = useState<string | null>(null);

  const syncErpData = useCallback(
    async (forceRefresh = false) => {
      if (!hasPermission(AI_PERMISSIONS.CHAT)) return;
      setSyncingContext(true);
      setContextError(null);
      try {
        const params = new URLSearchParams();
        if (selectedYear?.id) params.set("academicYearId", selectedYear.id);
        if (forceRefresh) params.set("refresh", "1");
        const res = await adminApiRequest<{ ok: boolean; data: LiveContextSnapshot }>(
          `/api/ai/context?${params.toString()}`,
          undefined,
          { fresh: forceRefresh }
        );
        if (res.ok && res.data) {
          setLiveContext(res.data);
        }
      } catch (err) {
        setContextError(err instanceof Error ? err.message : "Could not sync live ERP data.");
      } finally {
        setSyncingContext(false);
      }
    },
    [hasPermission, selectedYear?.id]
  );

  useEffect(() => {
    if (sessionLoading || !hasPermission(AI_PERMISSIONS.VIEW)) return;
    void adminApiRequest<{ ok: boolean; data?: { mode?: string } }>("/api/quota/status")
      .then((res) => {
        if (res?.ok && res.data?.mode) setQuotaMode(res.data.mode);
      })
      .catch(() => {});
    void syncErpData(false);
  }, [hasPermission, sessionLoading, syncErpData]);

  useEffect(() => {
    if (activeTool !== "fee_reminder") return;
    const q = studentQuery.trim();
    if (q.length < 2) {
      setStudentHits([]);
      return;
    }
    let cancelled = false;
    setSearchingStudents(true);
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ q, pageSize: "6" });
      if (selectedYear?.id) params.set("academicYearId", selectedYear.id);
      void adminApiRequest<{ data?: StudentOption[] }>(`/api/admin/students?${params}`)
        .then((res) => {
          if (!cancelled) setStudentHits(res.data ?? []);
        })
        .catch(() => {
          if (!cancelled) setStudentHits([]);
        })
        .finally(() => {
          if (!cancelled) setSearchingStudents(false);
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeTool, selectedYear?.id, studentQuery]);

  const availableTools = AI_TOOLS.filter((t) => hasPermission(t.permission));
  const toolTitle = availableTools.find((t) => t.id === activeTool)?.label || "AI Agent";

  async function sendPromptText(promptText: string) {
    if (!promptText.trim() || loading) return;

    const userMessage = promptText.trim();
    setInput("");
    setMessages((prev) => [...prev, { role: "user", content: userMessage, tool: activeTool }]);
    setLoading(true);

    try {
      let response = "";

      if (activeTool === "notice") {
        const res = await adminApiRequest<{ ok: boolean; notice: string }>("/api/ai/generate-notice", {
          method: "POST",
          body: JSON.stringify({ topic: userMessage, language: "English", tone: "formal", target: "parents" })
        });
        response = res.notice;
      } else if (activeTool === "fee_reminder") {
        const res = await adminApiRequest<{ ok: boolean; message: string; warnings?: string[] }>(
          "/api/ai/generate-fee-message",
          {
            method: "POST",
            body: JSON.stringify({ studentId: userMessage, academicYearId: selectedYear?.id })
          }
        );
        response = res.message;
        if (res.warnings?.length) response += "\n\n⚠️ Warnings:\n" + res.warnings.join("\n");
      } else {
        const featurePrefix =
          activeTool === "parent_message"
            ? `Write a parent message about: ${userMessage}`
            : activeTool === "teacher_message"
              ? `Write a teacher message about: ${userMessage}`
              : activeTool === "report"
                ? `Explain this report using current NarayanaOS data: ${userMessage}`
                : userMessage;
        const featureName =
          activeTool === "report" ? "report_explainer" : activeTool;

        const res = await adminApiRequest<{ ok: boolean; response: string }>("/api/ai/chat", {
          method: "POST",
          body: JSON.stringify({
            prompt: featurePrefix,
            feature: featureName,
            useErpData: true,
            erpContext: liveContext,
            academicYearId: selectedYear?.id
          })
        });
        response = res.response;
      }

      setMessages((prev) => [...prev, { role: "assistant", content: response, tool: activeTool }]);
    } catch (err: unknown) {
      const error = err as { message?: string };
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: `Error: ${error.message || "Something went wrong."}`, tool: activeTool }
      ]);
    } finally {
      setLoading(false);
    }
  }

  async function handleSummarizeDues(refresh = false) {
    setDuesLoading(true);
    setDuesError(null);
    if (refresh) setDuesData(null);
    try {
      const res = await adminApiRequest<{ ok: boolean; summary: DuesSummaryData }>(
        "/api/ai/summarize-dues",
        {
          method: "POST",
          body: JSON.stringify({ academicYearId: selectedYear?.id, refresh })
        }
      );
      setDuesData(res.summary);
    } catch (err: unknown) {
      const error = err as { message?: string; mode?: string };
      if (error.message?.includes("Access denied")) {
        setDuesError("Access denied: Your role does not have AI Agent permission.");
      } else if (error.mode === "saver" || error.message?.includes("Saver")) {
        setDuesError("Quota saver mode is active. Showing cached summary if available.");
      } else {
        setDuesError(error.message || "Failed to summarize dues. Try again later.");
      }
    } finally {
      setDuesLoading(false);
    }
  }

  function handleToolSelect(toolId: string) {
    setActiveTool(toolId);
    if (toolId === "dues" && !duesData && !duesLoading) {
      void handleSummarizeDues(false);
    }
  }

  const rightPanelTips: Record<string, string[]> = {
    chat: ["Synced live with students, fees & attendance", "Ask class-wise enrollment or dues", "Click Refresh ERP Data anytime"],
    fee_reminder: ["Search by student name or Admission No", "Reads live dues from studentFeeSummaries", "Checks parent phone & SMS consent"],
    notice: ["Specify date, event & target audience", "Generates printable circular format", "Copy output with one click"],
    dues: ["Reads live studentFeeSummaries", "No Gemini tokens used for aggregation", "Respects selected Academic Year"],
    parent_message: ["Polite parent-ready communication", "Includes live school context automatically", "Great for WhatsApp or SMS"],
    teacher_message: ["Concise staff circulars & deadlines", "Ready to broadcast to faculty", "Includes current academic context"],
    report: ["Explains metrics in plain language", "Highlights top pending classes", "Paste any report numbers to analyze"]
  };

  if (sessionLoading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <Loader2 size={32} className="animate-spin text-primary" />
      </div>
    );
  }

  if (!hasPermission(AI_PERMISSIONS.VIEW)) {
    return (
      <section className="p-4 md:p-7">
        <div className="card flex max-w-2xl items-start gap-4 p-5">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#ffebed] text-[#d84d5b]">
            <ShieldAlert size={22} />
          </span>
          <div>
            <h2 className="text-lg font-extrabold text-foreground">Access denied</h2>
            <p className="mt-1 text-sm font-medium text-muted-foreground">
              Your role does not have AI Agent permission. Enable <strong>ai_agent.view</strong> in the Permission Matrix.
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden overscroll-contain">
      {/* Header + Live Sync Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-4 py-3 md:px-7">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-extrabold text-foreground">AI Agent</h1>
            {liveContext ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 size={12} /> Synced · {liveContext.academicYearName} ({liveContext.students.total} students · ₹
                {liveContext.fee.summary.totalDueAmount.toLocaleString("en-IN")} dues)
              </span>
            ) : contextError ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2.5 py-0.5 text-[11px] font-bold text-destructive">
                Sync warning: {contextError}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-bold text-muted-foreground">
                Syncing live ERP data…
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs font-medium text-muted-foreground">
            Connected to live student, attendance, notice, and canonical fee records
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void syncErpData(true)}
            disabled={syncingContext}
            className="btn-secondary !h-8 !px-3 text-xs"
            title="Refresh live ERP context from Firestore"
          >
            <RefreshCw size={13} className={syncingContext ? "animate-spin" : ""} />
            {syncingContext ? "Syncing…" : "Refresh Data"}
          </button>
          {hasPermission(AI_PERMISSIONS.SETTINGS) && (
            <Link href="/admin/ai-agent/settings" className="btn-secondary !h-8 !px-3 text-xs">
              <Settings2 size={13} /> Settings
            </Link>
          )}
          <button
            type="button"
            onClick={() => setShowRightPanel((v) => !v)}
            className="btn-secondary hidden h-8 w-8 place-items-center !p-0 lg:grid"
            title="Toggle tips panel"
          >
            <Sparkles size={14} />
          </button>
        </div>
      </div>

      {quotaMode === "saver" && (
        <div className="flex items-center gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2 dark:border-amber-900/50 dark:bg-amber-950/30">
          <AlertTriangle size={15} className="shrink-0 text-amber-600" />
          <span className="text-xs font-semibold text-amber-800 dark:text-amber-300">
            Saver Mode active to protect Firebase/Gemini quota.
          </span>
        </div>
      )}
      {quotaMode === "emergency" && (
        <div className="flex items-center gap-3 border-b border-red-200 bg-red-50 px-4 py-2 dark:border-red-900/50 dark:bg-red-950/30">
          <XCircle size={15} className="shrink-0 text-red-600" />
          <span className="text-xs font-semibold text-red-800 dark:text-red-300">
            Quota protection active. Live AI calls are paused.
          </span>
        </div>
      )}

      {/* Body */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <AIToolSidebar tools={availableTools} activeTool={activeTool} onSelect={handleToolSelect} />

        {/* Center workspace */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background">
          {activeTool === "dues" ? (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card/60 px-4 py-3 md:px-6">
                <div>
                  <h2 className="text-base font-extrabold text-foreground">Live Fee Dues Summary</h2>
                  <p className="text-xs font-medium text-muted-foreground">
                    Real-time totals from studentFeeSummaries ({liveContext?.academicYearName || selectedYear?.name || "Active Year"})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSummarizeDues(true)}
                  disabled={duesLoading}
                  className="btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold shadow-sm"
                >
                  {duesLoading ? <Loader2 size={14} className="animate-spin" /> : <BarChart3 size={14} />}
                  {duesLoading ? "Syncing..." : "Refresh Dues Summary"}
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 md:p-6">
                <div className="mx-auto max-w-5xl">
                  <DuesSummaryPanel
                    data={duesData}
                    loading={duesLoading}
                    error={duesError}
                    onSummarize={() => void handleSummarizeDues(true)}
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              {activeTool === "fee_reminder" && (
                <div className="border-b border-border bg-card/60 px-4 py-3 md:px-6">
                  <div className="mx-auto max-w-4xl space-y-2">
                    <div className="relative">
                      <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                      <input
                        type="search"
                        value={studentQuery}
                        onChange={(e) => setStudentQuery(e.target.value)}
                        placeholder="Search student by name or Admission No to auto-generate fee reminder…"
                        className="field !h-9 !pl-9 text-xs"
                      />
                    </div>
                    {searchingStudents && (
                      <p className="text-[11px] font-semibold text-muted-foreground">Searching students…</p>
                    )}
                    {studentHits.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {studentHits.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => {
                              setStudentHits([]);
                              setStudentQuery("");
                              void sendPromptText(
                                `Generate a polite fee reminder for ${s.studentName} (${s.admissionNumber || s.id})`
                              );
                            }}
                            className="rounded-lg border border-border bg-card px-2.5 py-1 text-left text-xs font-bold text-foreground transition hover:border-primary/40 hover:bg-accent"
                          >
                            {s.studentName} · Class {s.class || "--"}{s.section || ""} ({s.admissionNumber || s.id.slice(0, 6)})
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {messages.length === 0 && (QUICK_PROMPTS[activeTool]?.length ?? 0) > 0 && (
                <div className="border-b border-border/60 bg-muted/20 px-4 py-2.5 md:px-6">
                  <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-1.5">
                    <span className="mr-1 text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">Try:</span>
                    {QUICK_PROMPTS[activeTool].map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => void sendPromptText(prompt)}
                        className="rounded-full border border-border bg-card px-3 py-1 text-xs font-semibold text-foreground transition hover:border-primary/40 hover:bg-accent"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <AIChatPanel
                messages={messages}
                loading={loading}
                input={input}
                activeTool={activeTool}
                toolTitle={toolTitle}
                onSend={() => void sendPromptText(input)}
                onInputChange={setInput}
                onClear={() => setMessages([])}
                placeholders={PLACEHOLDERS}
              />
            </div>
          )}
        </div>

        {/* Right context panel - desktop only */}
        {showRightPanel && (
          <aside className="hidden w-72 shrink-0 overflow-y-auto overscroll-contain border-l border-border bg-card p-4 lg:block">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">Live ERP Sync</h3>
              <button type="button" onClick={() => setShowRightPanel(false)} className="text-muted-foreground hover:text-foreground">
                <X size={14} />
              </button>
            </div>
            {liveContext ? (
              <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl bg-muted/50 p-2.5">
                  <dt className="text-[10px] font-bold uppercase text-muted-foreground">Students</dt>
                  <dd className="mt-0.5 text-base font-extrabold text-foreground">{liveContext.students.total}</dd>
                </div>
                <div className="rounded-xl bg-muted/50 p-2.5">
                  <dt className="text-[10px] font-bold uppercase text-muted-foreground">Staff</dt>
                  <dd className="mt-0.5 text-base font-extrabold text-foreground">{liveContext.teachers.total}</dd>
                </div>
                <div className="col-span-2 rounded-xl bg-muted/50 p-2.5">
                  <dt className="text-[10px] font-bold uppercase text-muted-foreground">Total Pending Dues</dt>
                  <dd className="mt-0.5 text-base font-extrabold text-destructive">
                    ₹{liveContext.fee.summary.totalDueAmount.toLocaleString("en-IN")}
                  </dd>
                  <span className="text-[10px] font-semibold text-muted-foreground">
                    {liveContext.fee.summary.totalDueStudents} student(s) with dues
                  </span>
                </div>
                <div className="col-span-2 rounded-xl bg-muted/50 p-2.5">
                  <dt className="text-[10px] font-bold uppercase text-muted-foreground">Staff Present Today</dt>
                  <dd className="mt-0.5 text-sm font-extrabold text-emerald-600 dark:text-emerald-400">
                    {liveContext.attendance.staffPresent} present · {liveContext.attendance.staffAbsent} absent
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="mt-2 text-xs text-muted-foreground">Syncing context…</p>
            )}

            <div className="mt-5 border-t border-border pt-4">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">Active Tool</h3>
              <p className="mt-1.5 text-sm font-bold text-foreground">{toolTitle}</p>
              <p className="mt-0.5 text-xs font-medium text-muted-foreground">{TOOL_DESCRIPTIONS[activeTool] || ""}</p>
            </div>

            <div className="mt-5 border-t border-border pt-4">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">Quick Tips</h3>
              <ul className="mt-2.5 space-y-2">
                {(rightPanelTips[activeTool] || rightPanelTips.chat).map((tip, i) => (
                  <li key={i} className="flex items-start gap-2 text-xs font-medium text-muted-foreground">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary/50" />
                    {tip}
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
