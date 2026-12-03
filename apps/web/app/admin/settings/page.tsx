"use client";

import { AdmissionApprovalSettings } from "@/components/AdmissionApprovalSettings";
import { AppLockSettings } from "@/components/AppLockSettings";
import { BackupErasePanel } from "@/components/BackupErasePanel";
import BulkUploads from "@/components/BulkUploads";
import { CampusGpsSettings } from "@/components/CampusGpsSettings";
import { DeclareHolidayModal } from "@/components/DeclareHolidayModal";
import { PageHeader } from "@/components/PageHeader";
import { PaymentUpiSettings } from "@/components/PaymentUpiSettings";
import { TeacherGpsSettings } from "@/components/TeacherGpsSettings";
import { TelegramSettingsPanel } from "@/components/TelegramSettingsPanel";
import { WorkflowBannerSettingsCard } from "@/components/WorkflowBannerSettingsCard";
import { useAdminSession } from "@/components/AdminSessionContext";
import { isRoleAllowedForPath } from "@/lib/routeAccess";
import { isAdminHrefEnabled } from "@/lib/portalConfig";
import { usePortalConfig } from "@/lib/usePortalConfig";
import { DEFAULT_SETTINGS, SCHOOL_CONTACT, canAccessModuleFromList, type Module } from "@sri-narayana/shared";
import {
  Activity,
  BellRing,
  Bot,
  Brain,
  Building2,
  CalendarRange,
  ChevronRight,
  CreditCard,
  DatabaseBackup,
  FileStack,
  FileText,
  Fingerprint,
  Gauge,
  GraduationCap,
  IdCard,
  Layers,
  LockKeyhole,
  MapPin,
  ReceiptIndianRupee,
  ScanFace,
  ScrollText,
  Search,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  UserCog,
  X
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";

const AiSettingsPanel = dynamic(() => import("@/app/admin/ai-agent/settings/page"), {
  loading: () => <div className="card p-6 text-sm font-semibold text-muted-foreground">Loading AI Settings…</div>
});
const AiQuotaPanel = dynamic(() => import("@/app/admin/ai-agent/quota/page"), {
  loading: () => <div className="card p-6 text-sm font-semibold text-muted-foreground">Loading AI Quota &amp; Usage…</div>
});
const AiLogsPanel = dynamic(() => import("@/app/admin/ai-agent/logs/page"), {
  loading: () => <div className="card p-6 text-sm font-semibold text-muted-foreground">Loading AI Query Logs…</div>
});

type SettingsLink = {
  label: string;
  href: string;
  description: string;
  icon: LucideIcon;
  module: Module;
  tabTarget?: SettingsTab;
};

type SettingsGroup = {
  title: string;
  eyebrow: string;
  items: SettingsLink[];
};

type SettingsTab = "directory" | "campus" | "security" | "telegram" | "ai" | "data";
type AiSubTab = "settings" | "quota" | "logs";

const SETTINGS_TABS: Array<{ id: SettingsTab; label: string; icon: LucideIcon }> = [
  { id: "directory", label: "Modules & Setup", icon: SlidersHorizontal },
  { id: "campus", label: "Campus & Attendance", icon: MapPin },
  { id: "security", label: "Payments, Admissions & Lock", icon: LockKeyhole },
  { id: "telegram", label: "Telegram Approvals", icon: Bot },
  { id: "ai", label: "AI, Quota & Queries", icon: Brain },
  { id: "data", label: "Bulk Upload, Backup & Info", icon: DatabaseBackup }
];

const SETTINGS_GROUPS: SettingsGroup[] = [
  {
    title: "Access, Roles & Approvals",
    eyebrow: "Security & Governance",
    items: [
      {
        label: "Users & Permission Matrix",
        href: "/admin/users",
        description: "Manage user accounts, role assignments, parent links, and module permission toggles.",
        icon: UserCog,
        module: "users"
      },
      {
        label: "Approval Requests",
        href: "/admin/approvals",
        description: "Review pending changes and approval requests before they apply.",
        icon: ShieldCheck,
        module: "settings"
      },
      {
        label: "Telegram Admin Approvals Bot",
        href: "/admin/settings?tab=telegram",
        description: "Connect your free Telegram Bot & Mini App for instant mobile admin approvals.",
        icon: Bot,
        module: "settings",
        tabTarget: "telegram"
      },
      {
        label: "Notifications & Requests",
        href: "/admin/notifications",
        description: "Communication queue and administrative notification logs.",
        icon: BellRing,
        module: "communication"
      }
    ]
  },
  {
    title: "Portals, Multi-School & Academics",
    eyebrow: "System Configuration",
    items: [
      {
        label: "Portal & Module Switches",
        href: "/admin/portal",
        description: "Turn Parent Portal, Teacher Portal, Driver tracking, and ERP modules on or off.",
        icon: SlidersHorizontal,
        module: "settings"
      },
      {
        label: "Multi-School Manager",
        href: "/admin/schools",
        description: "Manage tenant schools, plans, and campus mode when Multi-School is enabled.",
        icon: Building2,
        module: "settings"
      },
      {
        label: "Branches & Campuses",
        href: "/admin/branches",
        description: "Configure school branches and campus metadata.",
        icon: Building2,
        module: "settings"
      },
      {
        label: "Academic Years",
        href: "/admin/settings/academic-years",
        description: "Create sessions, switch active academic years, and manage terms.",
        icon: CalendarRange,
        module: "academic_years"
      },
      {
        label: "Setup & Masters Hub",
        href: "/admin/masters",
        description: "Browse all configurable registries, houses, grades, departments, and tables.",
        icon: Layers,
        module: "settings"
      },
      {
        label: "Custom Fields",
        href: "/admin/masters/custom-fields",
        description: "Add extra fields to admission and staff profiles.",
        icon: Settings2,
        module: "settings"
      }
    ]
  },
  {
    title: "Templates, Billing & Compliance",
    eyebrow: "Documents & Finance Setup",
    items: [
      {
        label: "Template Uploader Studio",
        href: "/admin/templates",
        description: "Upload and set active templates for certificates, ID cards, receipts, and forms.",
        icon: FileStack,
        module: "settings"
      },
      {
        label: "ID Card Designs",
        href: "/admin/masters/id-card-designs",
        description: "Configure student and staff ID card themes and layouts.",
        icon: IdCard,
        module: "students"
      },
      {
        label: "Report Cards",
        href: "/admin/report-cards",
        description: "Exam report cards and student academic mark sheets.",
        icon: GraduationCap,
        module: "exams"
      },
      {
        label: "Certificates",
        href: "/admin/certificates",
        description: "Issue and print bonafide, study, and transfer certificates.",
        icon: FileText,
        module: "certificates"
      },
      {
        label: "Payment Gateways",
        href: "/admin/masters/payment-gateways",
        description: "UPI, Razorpay, and online fee gateway configuration.",
        icon: CreditCard,
        module: "settings"
      },
      {
        label: "Subscription Plans",
        href: "/admin/masters/subscription-plans",
        description: "School plan limits, billing cycle, and tenant tiers.",
        icon: ReceiptIndianRupee,
        module: "settings"
      },
      {
        label: "Compliance Checklist",
        href: "/admin/masters/compliance-packs",
        description: "Board affiliation compliance packs and checklist items.",
        icon: ShieldCheck,
        module: "settings"
      }
    ]
  },
  {
    title: "Attendance Devices, Audit & Backup",
    eyebrow: "Operations & Protection",
    items: [
      {
        label: "Face Attendance Kiosk",
        href: "/admin/face-attendance",
        description: "Approve kiosk devices and enroll teacher faces for check-in.",
        icon: ScanFace,
        module: "attendance"
      },
      {
        label: "Biometric Devices",
        href: "/admin/biometric",
        description: "Configure attendance biometric hardware sync.",
        icon: Fingerprint,
        module: "settings"
      },
      {
        label: "Activity Log",
        href: "/admin/settings/activity-logs",
        description: "Full audit trail of sign-ins and ERP data changes.",
        icon: ScrollText,
        module: "settings"
      },
      {
        label: "Backup, Restore & Erase",
        href: "/admin/settings#backup-restore",
        description: "Export school snapshots, restore backups, or reset records.",
        icon: DatabaseBackup,
        module: "settings",
        tabTarget: "data"
      }
    ]
  },
  {
    title: "AI Assistant, Quota & Queries",
    eyebrow: "AI Control Center",
    items: [
      {
        label: "AI API Key & Model Settings",
        href: "/admin/settings?tab=ai",
        description: "Configure Gemini API key, model selection, temperature, and feature toggles.",
        icon: Brain,
        module: "ai_agent",
        tabTarget: "ai"
      },
      {
        label: "AI Quota & Firebase Limits",
        href: "/admin/ai-agent/quota",
        description: "Monitor Firebase reads/writes, daily AI quota caps, Saver Mode, and cache stats.",
        icon: Gauge,
        module: "ai_agent",
        tabTarget: "ai"
      },
      {
        label: "AI Query & Prompt Logs",
        href: "/admin/ai-agent/logs",
        description: "Inspect recent AI queries, response previews, status, and token consumption.",
        icon: Activity,
        module: "ai_agent",
        tabTarget: "ai"
      }
    ]
  }
];

export default function SettingsPage() {
  const { role, permissions } = useAdminSession();
  const { config: portalConfig } = usePortalConfig();
  const isSettingsManager = role === "settings_manager";
  const [activeTab, setActiveTab] = useState<SettingsTab>("directory");
  const [aiSubTab, setAiSubTab] = useState<AiSubTab>("settings");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get("tab") as SettingsTab | null;
    if (tabParam && ["directory", "campus", "security", "telegram", "ai", "data"].includes(tabParam)) {
      setActiveTab(tabParam);
    }
    if (window.location.hash === "#backup-restore") {
      setActiveTab("data");
      window.setTimeout(() => {
        document.getElementById("backup-restore")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 120);
    }
    const aiParam = (params.get("aiSection") || params.get("sub")) as AiSubTab | null;
    if (aiParam && ["settings", "quota", "logs"].includes(aiParam)) {
      setActiveTab("ai");
      setAiSubTab(aiParam);
    }
  }, []);

  const visibleGroups = useMemo(() => {
    const clean = search.trim().toLowerCase();
    return SETTINGS_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        const allowed =
          canAccessModuleFromList(role, permissions, item.module) &&
          isRoleAllowedForPath(item.href, role, permissions, item.module) &&
          isAdminHrefEnabled(item.href, portalConfig);
        if (!allowed) return false;
        if (!clean) return true;
        return (
          item.label.toLowerCase().includes(clean) ||
          item.description.toLowerCase().includes(clean) ||
          group.title.toLowerCase().includes(clean)
        );
      })
    })).filter((group) => group.items.length > 0);
  }, [permissions, portalConfig, role, search]);

  return (
    <>
      <PageHeader
        title={isSettingsManager ? "Settings Manager" : "Settings & Control Center"}
        description="Organized workspace for role access, portal switches, campus rules, templates, and backups."
      />

      <section className="space-y-5 p-4 md:p-7">
        {/* Role Workspace Banner + Shortcuts */}
        <div className="card flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
              <ShieldCheck size={20} />
            </span>
            <div>
              <h2 className="text-sm font-extrabold text-foreground">
                {isSettingsManager ? "Settings Manager Workspace" : "System Configuration Hub"}
              </h2>
              <p className="mt-0.5 text-xs font-medium text-muted-foreground">
                Control all module permissions in <strong>Permission Matrix</strong> or enable/disable portals in <strong>Portal Switches</strong>.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {canAccessModuleFromList(role, permissions, "users") && (
              <Link href="/admin/users" className="btn-secondary !h-9 text-xs">
                <UserCog size={14} /> Permission Matrix
              </Link>
            )}
            {canAccessModuleFromList(role, permissions, "settings") && (
              <Link href="/admin/portal" className="btn-primary !h-9 text-xs">
                <SlidersHorizontal size={14} /> Portal &amp; Module Switches
              </Link>
            )}
          </div>
        </div>

        {/* Clean Tab Bar + Search */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-card p-1 shadow-sm">
            {SETTINGS_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-extrabold transition ${
                    active
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  <Icon size={14} />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {activeTab === "directory" && (
            <div className="relative min-w-[240px]">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search settings, masters, templates…"
                className="field !h-10 !pl-9 !pr-8 text-xs"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  aria-label="Clear search"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          )}
        </div>

        {activeTab === "directory" && (
          <div className="space-y-6">
            {visibleGroups.length === 0 ? (
              <div className="card p-8 text-center text-sm font-semibold text-muted-foreground">
                No settings modules match &ldquo;{search}&rdquo;.
              </div>
            ) : (
              visibleGroups.map((group) => (
                <div key={group.title} className="space-y-3">
                  <div>
                    <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-muted-foreground">{group.eyebrow}</p>
                    <h3 className="mt-0.5 text-base font-extrabold text-foreground">{group.title}</h3>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      if (item.tabTarget) {
                        return (
                          <button
                            key={item.href}
                            type="button"
                            onClick={() => {
                              setActiveTab(item.tabTarget!);
                              if (item.tabTarget === "ai") {
                                if (item.href.includes("quota")) setAiSubTab("quota");
                                else if (item.href.includes("logs")) setAiSubTab("logs");
                                else setAiSubTab("settings");
                              }
                            }}
                            className="card group flex items-start gap-3 p-4 text-left transition hover:border-primary/40 hover:shadow-sm"
                          >
                            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-muted text-primary">
                              <Icon size={18} />
                            </span>
                            <div className="min-w-0 flex-1">
                              <h4 className="text-sm font-extrabold text-foreground">{item.label}</h4>
                              <p className="mt-1 text-xs font-medium leading-relaxed text-muted-foreground">{item.description}</p>
                            </div>
                            <ChevronRight size={16} className="mt-1 shrink-0 text-muted-foreground transition group-hover:translate-x-0.5" />
                          </button>
                        );
                      }
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          className="card group flex items-start gap-3 p-4 transition hover:border-primary/40 hover:shadow-sm"
                        >
                          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-muted text-primary">
                            <Icon size={18} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <h4 className="text-sm font-extrabold text-foreground">{item.label}</h4>
                            <p className="mt-1 text-xs font-medium leading-relaxed text-muted-foreground">{item.description}</p>
                          </div>
                          <ChevronRight size={16} className="mt-1 shrink-0 text-muted-foreground transition group-hover:translate-x-0.5" />
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === "campus" && (
          <div className="space-y-4">
            <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0 flex-1">
                <h3 className="font-extrabold text-foreground">Management Declared Holiday</h3>
                <p className="mt-0.5 text-xs font-medium text-muted-foreground">
                  Declare a sudden holiday (heavy rain, government order, emergency). Teacher check-in is blocked and payroll excludes the date from working days.
                </p>
              </div>
              <DeclareHolidayModal />
            </div>

            <div className="grid gap-4 xl:grid-cols-2">
              <CampusGpsSettings />
              <TeacherGpsSettings />
              <div className="card space-y-2.5 p-4 xl:col-span-2">
                <h3 className="font-extrabold text-foreground">Attendance and Salary Policy</h3>
                <p className="text-xs font-medium text-muted-foreground">
                  School start time ({DEFAULT_SETTINGS.schoolStartTime} default) and grace period ({DEFAULT_SETTINGS.graceMinutes} min default) are configured in the Campus GPS &amp; Geofence card above.
                </p>
                <p className="rounded-xl bg-muted px-4 py-3 text-sm font-medium text-foreground">
                  Late rule (automatic): every 3 late check-ins deduct one full day at that staff member&apos;s own daily rate — e.g. daily rate ₹400 with 3 lates deducts ₹400.
                </p>
              </div>
            </div>
          </div>
        )}

        {activeTab === "security" && (
          <div className="grid gap-4 xl:grid-cols-2">
            <PaymentUpiSettings />
            <AdmissionApprovalSettings />
            <AppLockSettings />
            <WorkflowBannerSettingsCard />
          </div>
        )}

        {activeTab === "telegram" && <TelegramSettingsPanel />}

        {activeTab === "ai" && (
          <div className="space-y-4">
            <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <h3 className="text-sm font-extrabold text-foreground">AI Assistant, Quota &amp; Query Audit</h3>
                <p className="mt-0.5 text-xs font-medium text-muted-foreground">
                  Manage Gemini API key, model parameters, daily Firebase &amp; AI token quotas, and query logs from one place.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-muted/50 p-1">
                {(
                  [
                    { id: "settings", label: "AI Provider & Model", icon: Brain },
                    { id: "quota", label: "Quota & Limits", icon: Gauge },
                    { id: "logs", label: "AI Queries & Logs", icon: Activity }
                  ] as const
                ).map((sub) => {
                  const SubIcon = sub.icon;
                  const isSubActive = aiSubTab === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setAiSubTab(sub.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold transition ${
                        isSubActive
                          ? "bg-card text-primary shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <SubIcon size={13} />
                      {sub.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {aiSubTab === "settings" && <AiSettingsPanel />}
            {aiSubTab === "quota" && <AiQuotaPanel />}
            {aiSubTab === "logs" && <AiLogsPanel />}
          </div>
        )}

        {activeTab === "data" && (
          <div className="space-y-4">
            <BulkUploads />
            <div id="backup-restore">
              <BackupErasePanel />
            </div>
            <div className="card space-y-1 p-4">
              <h3 className="font-extrabold text-foreground">About This System</h3>
              <p className="text-sm font-medium text-muted-foreground">
                Product: NarayanaOS · Institution: {SCHOOL_CONTACT.name}
              </p>
              <p className="text-xs font-medium text-muted-foreground">© 2026 {SCHOOL_CONTACT.name} · Powered by NarayanaOS</p>
            </div>
          </div>
        )}
      </section>
    </>
  );
}
