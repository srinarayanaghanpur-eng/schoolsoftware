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
import { useAdminSession } from "@/components/AdminSessionContext";
import { isRoleAllowedForPath } from "@/lib/routeAccess";
import { isAdminHrefEnabled } from "@/lib/portalConfig";
import { usePortalConfig } from "@/lib/usePortalConfig";
import { DEFAULT_SETTINGS, SCHOOL_CONTACT, canAccessModuleFromList, type Module } from "@sri-narayana/shared";
import {
  BellRing,
  Building2,
  CalendarRange,
  ChevronRight,
  CreditCard,
  DatabaseBackup,
  FileStack,
  FileText,
  Fingerprint,
  GraduationCap,
  IdCard,
  Layers,
  ReceiptIndianRupee,
  ScanFace,
  ScrollText,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  UserCog,
  Users
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";

type SettingsLink = {
  label: string;
  href: string;
  description: string;
  icon: LucideIcon;
  module: Module;
};

type SettingsGroup = {
  title: string;
  eyebrow: string;
  items: SettingsLink[];
};

const SETTINGS_GROUPS: SettingsGroup[] = [
  {
    title: "Access and approvals",
    eyebrow: "Control",
    items: [
      {
        label: "Users and Roles",
        href: "/admin/users",
        description: "Staff accounts, role assignment, and permission switches.",
        icon: UserCog,
        module: "users"
      },
      {
        label: "Approvals",
        href: "/admin/approvals",
        description: "Review pending changes and requests before they apply.",
        icon: ShieldCheck,
        module: "settings"
      },
      {
        label: "Face Attendance",
        href: "/admin/face-attendance",
        description: "Approve shared devices and enroll teacher faces for check-in/check-out.",
        icon: ScanFace,
        module: "settings"
      }
    ]
  },
  {
    title: "System setup",
    eyebrow: "Configuration",
    items: [
      {
        label: "Portal & Feature Switches",
        href: "/admin/portal",
        description: "Turn Parent Portal, Teacher Portal, Driver tracking, and portal tabs on or off.",
        icon: SlidersHorizontal,
        module: "settings"
      },
      {
        label: "Multi-School Manager",
        href: "/admin/schools",
        description: "Manage tenant schools, plans, and day-school / SaaS mode (toggleable in Portal Switches).",
        icon: Building2,
        module: "settings"
      },
      {
        label: "Branches & Campuses",
        href: "/admin/branches",
        description: "Configure school branches when Multi-School / Multi-Branch mode is turned on.",
        icon: Building2,
        module: "settings"
      },
      {
        label: "Setup & Masters Hub",
        href: "/admin/masters",
        description: "Browse all 37 configurable school registries and workflow setup tables.",
        icon: Layers,
        module: "settings"
      },
      {
        label: "Custom Fields",
        href: "/admin/masters/custom-fields",
        description: "Add extra fields to student and staff forms.",
        icon: Settings2,
        module: "settings"
      },
      {
        label: "Notifications",
        href: "/admin/notifications",
        description: "Approval requests and communication queue.",
        icon: BellRing,
        module: "communication"
      },
      {
        label: "Payment Gateways",
        href: "/admin/masters/payment-gateways",
        description: "UPI, card, and online payment provider setup.",
        icon: CreditCard,
        module: "settings"
      },
      {
        label: "Subscription Plans",
        href: "/admin/masters/subscription-plans",
        description: "Plan limits, billing cycle, and school subscription.",
        icon: ReceiptIndianRupee,
        module: "settings"
      },
      {
        label: "Compliance",
        href: "/admin/masters/compliance-packs",
        description: "Compliance packs and checklist items.",
        icon: ShieldCheck,
        module: "settings"
      },
      {
        label: "Academic Years",
        href: "/admin/settings/academic-years",
        description: "Sessions, terms, and the active academic year.",
        icon: CalendarRange,
        module: "settings"
      }
    ]
  },
  {
    title: "Templates",
    eyebrow: "Documents",
    items: [
      {
        label: "Template Uploader Studio",
        href: "/admin/templates",
        description: "Upload and preview custom .docx, image, or HTML templates for certificates, IDs, receipts, and forms.",
        icon: FileStack,
        module: "settings"
      },
      {
        label: "ID Card Designs",
        href: "/admin/masters/id-card-designs",
        description: "Create and customize student and staff ID card themes and orientations.",
        icon: IdCard,
        module: "settings"
      },
      {
        label: "Report Cards",
        href: "/admin/report-cards",
        description: "Report card templates and print layouts.",
        icon: GraduationCap,
        module: "settings"
      },
      {
        label: "Certificates",
        href: "/admin/certificates",
        description: "Certificate templates and issue records.",
        icon: FileText,
        module: "certificates"
      },
      {
        label: "ID Cards Printing",
        href: "/admin/id-cards",
        description: "Bulk student and staff ID card printing.",
        icon: IdCard,
        module: "students"
      },
      {
        label: "Custom Admission Fields",
        href: "/admin/masters/custom-fields",
        description: "Configure custom fields collected on admission and staff forms.",
        icon: Layers,
        module: "settings"
      }
    ]
  },
  {
    title: "Data and safety",
    eyebrow: "Protection",
    items: [
      {
        label: "Activity Log",
        href: "/admin/settings/activity-logs",
        description: "See every sign-in and data change across the app.",
        icon: ScrollText,
        module: "settings"
      },
      {
        label: "Backup and Restore",
        href: "/admin/settings#backup-restore",
        description: "Export, restore, and erase school data.",
        icon: DatabaseBackup,
        module: "settings"
      },
      {
        label: "Biometric",
        href: "/admin/biometric",
        description: "Attendance device connection and sync.",
        icon: Fingerprint,
        module: "settings"
      }
    ]
  }
];

export default function SettingsPage() {
  const { role, permissions } = useAdminSession();
  const { config: portalConfig } = usePortalConfig();
  const canViewActivity = role === "super_admin" || role === "settings_manager";
  const isSettingsManager = role === "settings_manager";

  const visibleGroups = useMemo(
    () =>
      SETTINGS_GROUPS.map((group) => ({
        ...group,
        items: group.items.filter(
          (item) =>
            canAccessModuleFromList(role, permissions, item.module) &&
            isRoleAllowedForPath(item.href, role) &&
            isAdminHrefEnabled(item.href, portalConfig)
        )
      })).filter((group) => group.items.length > 0),
    [permissions, portalConfig, role]
  );

  return (
    <>
      <PageHeader
        title={isSettingsManager ? "Settings Manager" : "Settings"}
        description="System setup, access control, templates, approvals, and data safety."
      />
      <section className="space-y-6 p-4 md:p-7">
        {isSettingsManager && (
          <div className="card flex items-start gap-4 p-4">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
              <ShieldCheck size={22} />
            </span>
            <div>
              <h2 className="font-extrabold text-foreground">Settings Manager workspace</h2>
              <p className="mt-1 text-sm font-medium text-muted-foreground">
                You can manage system setup, portal/module switches, and templates. Sensitive approvals are routed to Super Admin for review.
              </p>
            </div>
          </div>
        )}

        {visibleGroups.map((group) => (
          <div key={group.title} className="space-y-3">
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-muted-foreground">{group.eyebrow}</p>
              <h2 className="mt-1 text-lg font-extrabold text-foreground">{group.title}</h2>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="card group flex items-start gap-3 p-4 transition hover:border-primary/40"
                  >
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-muted text-primary">
                      <Icon size={19} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="font-extrabold text-foreground">{item.label}</h3>
                      <p className="mt-1 text-xs font-semibold leading-5 text-muted-foreground">{item.description}</p>
                    </div>
                    <ChevronRight size={17} className="mt-1 shrink-0 text-muted-foreground" />
                  </Link>
                );
              })}
            </div>
          </div>
        ))}

        <div id="school-configuration" className="space-y-5 border-t border-border pt-6">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
              <Users size={19} />
            </span>
            <div>
              <h2 className="text-lg font-extrabold text-foreground">School configuration</h2>
              <p className="text-sm font-medium text-muted-foreground">
                Locations, attendance rules, salary policy, payments, and data safety for this school.
              </p>
            </div>
          </div>

          {canViewActivity && (
            <Link
              href="/admin/settings/activity-logs"
              className="card flex items-center justify-between gap-3 p-4 transition hover:border-primary/40"
            >
              <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                  <ScrollText size={20} />
                </span>
                <div>
                  <h2 className="font-semibold text-foreground">Activity Log</h2>
                  <p className="text-sm font-medium text-muted-foreground">
                    See every sign-in and data change across the app — who did it, when, and from which device.
                  </p>
                </div>
              </div>
              <ChevronRight size={18} className="shrink-0 text-muted-foreground" />
            </Link>
          )}

          <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <h2 className="font-semibold text-foreground">Management Declared Holiday</h2>
              <p className="text-sm font-medium text-muted-foreground">
                Declare a sudden holiday (heavy rain, government order, emergency). Teacher check-in is blocked and payroll excludes the date from working days. Manage or cancel declared holidays on the Holidays page.
              </p>
            </div>
            <DeclareHolidayModal />
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <CampusGpsSettings />
            <TeacherGpsSettings />
            <AppLockSettings />
            <div className="card space-y-3 p-4 xl:col-span-2">
              <h2 className="font-semibold text-foreground">Attendance and salary rules</h2>
              <p className="text-xs font-medium text-muted-foreground">
                School start time ({DEFAULT_SETTINGS.schoolStartTime} default) and grace period ({DEFAULT_SETTINGS.graceMinutes} min default) are configured and saved in the Campus GPS &amp; Geofence card above.
              </p>
              <p className="rounded-xl bg-muted px-4 py-3 text-sm font-medium text-foreground">
                Late rule (automatic): every 3 late check-ins deduct one full day at that staff member&apos;s own daily
                rate — e.g. daily rate ₹400 with 3 lates deducts ₹400. There is no fixed-amount late deduction.
              </p>
            </div>
            <PaymentUpiSettings />
            <AdmissionApprovalSettings />
            <BulkUploads />
          </div>

          <div id="backup-restore">
            <BackupErasePanel />
          </div>

          <div className="card space-y-1 p-4">
            <h2 className="font-semibold text-foreground">About this system</h2>
            <p className="text-sm font-medium text-muted-foreground">
              Product: NarayanaOS · Institution: {SCHOOL_CONTACT.name}
            </p>
            <p className="text-xs font-medium text-muted-foreground">© 2026 {SCHOOL_CONTACT.name} · Powered by NarayanaOS</p>
          </div>
        </div>
      </section>
    </>
  );
}
