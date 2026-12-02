"use client";

import Link from "next/link";
import { useMemo } from "react";
import {
  ArrowRight,
  BookOpenCheck,
  Building2,
  ClipboardCheck,
  Compass,
  FileStack,
  FileText,
  GraduationCap,
  IdCard,
  Layers,
  Megaphone,
  ReceiptIndianRupee,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  UserPlus,
  Users
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { ROLE_LABELS, type Permission } from "@sri-narayana/shared";
import { PageHeader } from "@/components/PageHeader";
import { useAdminSession } from "@/components/AdminSessionContext";
import { adminNavigationGroups } from "@/lib/navigation";
import { isAdminHrefEnabled } from "@/lib/portalConfig";
import { isRoleAllowedForPath } from "@/lib/routeAccess";
import { usePortalConfig } from "@/lib/usePortalConfig";

type TaskCard = {
  href: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  permission?: Permission;
};

const QUICK_TASKS: TaskCard[] = [
  { href: "/admin/students", label: "Admit or manage students", hint: "Classes, profiles, admissions, and siblings", icon: UserPlus, permission: "students.view" },
  { href: "/admin/student-attendance", label: "Take student attendance", hint: "Daily class-section register", icon: ClipboardCheck, permission: "students.view" },
  { href: "/admin/attendance", label: "Check staff attendance", hint: "Check-in logs, selfie/geofence review", icon: ClipboardCheck, permission: "attendance.view" },
  { href: "/admin/payments", label: "Collect a fee payment", hint: "Receipts, online/cash modes, pending dues", icon: ReceiptIndianRupee, permission: "fees.view" },
  { href: "/admin/finance/dues", label: "Generate due slips", hint: "Classwise pending fee slips & statements", icon: FileStack, permission: "fees.view" },
  { href: "/admin/exams", label: "Manage exams & marks", hint: "Schedules, marks entry, and report cards", icon: BookOpenCheck, permission: "exams.view" },
  { href: "/admin/communications", label: "Send SMS or WhatsApp", hint: "Notices, reminders & desktop LAN agent", icon: Smartphone, permission: "communication.view" },
  { href: "/admin/notices", label: "Post a school notice", hint: "Parent circulars and staff announcements", icon: Megaphone, permission: "communication.view" },
  { href: "/admin/certificates", label: "Issue certificates", hint: "Bonafide, TC, conduct & print views", icon: FileText, permission: "certificates.view" },
  { href: "/admin/id-cards", label: "Print student / staff IDs", hint: "CR80 & portrait card batches", icon: IdCard, permission: "students.view" },
  { href: "/admin/templates", label: "Upload document templates", hint: ".docx, HTML & image layouts", icon: Layers, permission: "settings.view" },
  { href: "/admin/portal", label: "Toggle portals & modules", hint: "Day School mode, tabs, Multi-School switch", icon: SlidersHorizontal, permission: "settings.view" },
  { href: "/admin/masters", label: "Browse Setup & Masters", hint: "Classrooms, PTM, loans, custom fields & more", icon: Building2, permission: "settings.view" },
  { href: "/admin/users", label: "Manage users & permissions", hint: "Roles, accounts & Permission Matrix", icon: Users, permission: "users.view" }
];

export default function ErpExplorerPage() {
  const { role, hasPermission } = useAdminSession();
  const { config: portalConfig } = usePortalConfig();

  const tasks = useMemo(
    () =>
      QUICK_TASKS.filter(
        (task) =>
          (!task.permission || hasPermission(task.permission)) &&
          isAdminHrefEnabled(task.href, portalConfig) &&
          isRoleAllowedForPath(task.href, role)
      ),
    [hasPermission, portalConfig, role]
  );

  const visibleGroups = useMemo(
    () =>
      adminNavigationGroups
        .map((group) => ({
          ...group,
          items: group.items.filter(
            (item) =>
              (!item.module || hasPermission(`${item.module}.view` as Permission)) &&
              isAdminHrefEnabled(item.href, portalConfig) &&
              isRoleAllowedForPath(item.href, role)
          )
        }))
        .filter((group) => group.items.length > 0),
    [hasPermission, portalConfig, role]
  );

  const totalLinks = useMemo(
    () => visibleGroups.reduce((sum, g) => sum + g.items.length, 0),
    [visibleGroups]
  );

  return (
    <>
      <PageHeader
        title="Explore Your School ERP"
        description="Everything active for your role and school mode, organized by daily task and suite."
      />

      <section className="space-y-6 p-4 md:p-7">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="card p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Signed-in role</p>
            <p className="mt-1 flex items-center gap-2 text-lg font-extrabold text-foreground">
              <ShieldCheck size={18} className="text-primary" />
              {role ? ROLE_LABELS[role] : "Staff"}
            </p>
            <p className="mt-1 text-xs font-medium text-muted-foreground">
              Mode: {portalConfig.modules.multiSchool ? "Multi-School Enabled" : "Day School (Single Campus)"}
            </p>
          </div>
          <div className="card p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Active suites</p>
            <p className="mt-1 flex items-center gap-2 text-lg font-extrabold text-foreground">
              <Compass size={18} className="text-primary" />
              {visibleGroups.length} suites
            </p>
            <p className="mt-1 text-xs font-medium text-muted-foreground">Press Ctrl+K or / anywhere to search</p>
          </div>
          <div className="card p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Screens accessible</p>
            <p className="mt-1 flex items-center gap-2 text-lg font-extrabold text-foreground">
              <GraduationCap size={18} className="text-primary" />
              {totalLinks} screens
            </p>
            <p className="mt-1 text-xs font-medium text-muted-foreground">Filtered by RBAC + Portal Switches</p>
          </div>
        </div>

        <div className="space-y-3">
          <div>
            <h2 className="text-base font-extrabold text-foreground">What can I do right now?</h2>
            <p className="text-xs font-medium text-muted-foreground">Jump directly into your permitted workflows.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {tasks.map((task) => {
              const Icon = task.icon;
              return (
                <Link
                  key={task.href}
                  href={task.href}
                  className="card group flex items-start gap-3 p-4 transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"
                >
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                    <Icon size={18} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-extrabold text-foreground group-hover:text-primary">{task.label}</p>
                    <p className="mt-0.5 text-xs font-medium text-muted-foreground">{task.hint}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <h2 className="text-base font-extrabold text-foreground">All Modules by Suite</h2>
            <p className="text-xs font-medium text-muted-foreground">Every enabled page across NarayanaOS.</p>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {visibleGroups.map((group) => {
              const GroupIcon = group.icon;
              return (
                <div key={group.id} className="card space-y-3 p-4">
                  <div className="flex items-center justify-between border-b border-border pb-2.5">
                    <div className="flex items-center gap-2.5">
                      <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary/10 text-primary">
                        <GroupIcon size={16} />
                      </span>
                      <div>
                        <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">{group.eyebrow}</p>
                        <h3 className="text-sm font-extrabold text-foreground">{group.label}</h3>
                      </div>
                    </div>
                    <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-bold text-muted-foreground">
                      {group.items.length}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {group.items.map((item) => (
                      <Link
                        key={item.href}
                        href={item.href}
                        className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-bold text-foreground transition hover:border-primary/40 hover:text-primary"
                      >
                        <span>{item.label}</span>
                        <ArrowRight size={11} className="text-muted-foreground" />
                      </Link>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </>
  );
}
