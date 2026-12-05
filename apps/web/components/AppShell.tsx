"use client";

import clsx from "clsx";
import {
  ArrowLeft,
  ArrowRight,
  BellRing,
  BookOpenCheck,
  Building2,
  Bus,
  CalendarCheck,
  CalendarDays,
  CalendarRange,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  ClipboardCheck,
  Download,
  FileDown,
  FileText,
  GraduationCap,
  Images,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  MapPin,
  Maximize2,
  Megaphone,
  Menu,
  MessageSquare,
  Minimize2,
  Minus,
  Monitor,
  PanelLeftClose,
  PanelLeftOpen,
  Phone,
  Printer,
  RefreshCw,
  Settings,
  ShieldAlert,
  Smartphone,
  UserCircle,
  Users,
  X
} from "lucide-react";
import { Search } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ROLE_LABELS,
  SCHOOL_CONTACT,
  canAccessModuleFromList,
  hasPermission,
  hasPermissionFromList,
  modulesForRoleFromList,
  type Module,
  type Permission,
  type Role
} from "@sri-narayana/shared";
import { auth, db, isFirebaseConfigured } from "@sri-narayana/shared/firebase/client";
import { collection, getDocs, limit, orderBy, query } from "firebase/firestore";
import { AcademicYearProvider, useAcademicYears } from "@/components/AcademicYearContext";
import { ActiveSchoolProvider, useOptionalActiveSchool } from "@/components/ActiveSchoolContext";
import { useAuth } from "@/components/AuthProvider";
import FloatingCalculator from "@/components/finance/FloatingCalculator";
import LogoutConfirmDialog from "@/components/LogoutConfirmDialog";
import { AdminSessionProvider } from "@/components/AdminSessionContext";
import AppLoader from "@/components/AppLoader";
import { LiveClock } from "@/components/LiveClock";
import { DarkModeToggle } from "@/components/DarkModeToggle";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { KeyboardShortcuts, type ShortcutItem } from "@/components/KeyboardShortcuts";
import { ModuleKeyboardController, ZEN_MODE_EVENT } from "@/components/ModuleKeyboardController";
import { API_STATUS_EVENT } from "@/lib/adminApiClient";
import { refreshClaims } from "@/lib/authClaims";
import {
  desktopHistoryNav,
  getDesktopWindowState,
  isDesktopApp,
  minimizeDesktopWindow,
  onDesktopNotificationNavigate,
  onDesktopWindowState,
  openDesktopMessagingAgent,
  printCurrentPage,
  savePagePdf,
  setDesktopZoomFactor,
  showDesktopNotification,
  toggleDesktopFullscreen,
  toggleDesktopMaximize,
  type DesktopWindowState
} from "@/lib/desktopBridge";
import { isAdminHrefEnabled, isPortalPathEnabled } from "@/lib/portalConfig";
import { isRoleAllowedForPath } from "@/lib/routeAccess";
import { lazyLoad } from "@/lib/lazyLoad";
import { adminNavigationGroups, resolveActiveNav, resolvePageTitle, type NavigationGroup, type NavigationItem } from "@/lib/navigation";
import { FINANCE_MODULE_DIRECTORY } from "@/lib/financeModules";
import { usePortalConfig } from "@/lib/usePortalConfig";

type NavChild = { href: string; label: string; module?: Module };
type NavItem = {
  href: string;
  label: string;
  module: Module;
  icon: LucideIcon;
  children?: NavChild[];
  badge?: number;
  activePrefixes?: string[];
};
const APPROVAL_BADGE_POLL_MS = 15 * 60 * 1000;
const COMMUNICATION_BADGE_POLL_MS = 15 * 60 * 1000;
const COMMUNICATION_BADGE_COUNT_EVENT = "snhs-communication-pending-count";
const APPROVAL_BADGE_QUOTA_PAUSE_MS = 10 * 60 * 1000;
const APPROVAL_BADGE_QUOTA_PAUSE_KEY = "sriNarayana.approvalBadgeQuotaPauseUntil";

function isApprovalBadgePausedForQuota() {
  try {
    return Number(window.localStorage.getItem(APPROVAL_BADGE_QUOTA_PAUSE_KEY) ?? "0") > Date.now();
  } catch {
    return false;
  }
}

function pauseApprovalBadgeAfterQuota() {
  try {
    window.localStorage.setItem(APPROVAL_BADGE_QUOTA_PAUSE_KEY, String(Date.now() + APPROVAL_BADGE_QUOTA_PAUSE_MS));
  } catch {
    // Local storage can be blocked; the in-memory interval guard still stops polling.
  }
}

function noticeTargetsRole(audienceRoles: unknown, role: Role): boolean {
  if (!Array.isArray(audienceRoles) || audienceRoles.length === 0) return true;
  const roles = audienceRoles.map((item) => String(item).toLowerCase());
  const current = String(role).toLowerCase();
  if (roles.includes(current)) return true;
  if (current === "teacher" && roles.includes("teachers")) return true;
  return false;
}

const MAIN_NAV_COLLAPSED_KEY = "snhs-main-nav-collapsed-v1";
const SIDEBAR_COMPACT_KEY = "snhs-sidebar-compact-v2";
const FONT_SCALE_KEY = "snhs-font-scale-v1";
const AUTO_FIT_KEY = "snhs-auto-fit-v1";
const FallbackIcon = Circle;

function keywordsForHref(href: string): string {
  const map: Record<string, string> = {
    "/admin/explore": "navigator modules suites guide help start",
    "/admin/templates": "docx upload background html certificate id report receipt",
    "/admin/portal": "switches on off day school multi school toggle feature",
    "/admin/masters": "all 37 masters setup configuration registry",
    "/admin/masters/ptm-meetings": "parent teacher meeting slots schedule",
    "/admin/masters/staff-loans": "advance loan emi payroll",
    "/admin/masters/classrooms": "rooms buildings blocks hall",
    "/admin/masters/lesson-plans": "syllabus chapters teaching plan",
    "/admin/masters/custom-fields": "admission form builder extra fields",
    "/admin/masters/id-card-designs": "id card design layout",
    "/admin/certificates": "tc transfer bonafide conduct study character",
    "/admin/communications": "whatsapp sms gateway bulk broadcast",
    "/admin/payments": "collect fee receipt counter pay",
    "/admin/finance/dues": "pending dues defaulter due slips",
    "/admin/student-attendance": "roll call daily student present absent",
    "/admin/schools": "multi school tenant branch saas",
    "/admin/branches": "campus branch switcher"
  };
  for (const entry of FINANCE_MODULE_DIRECTORY) {
    if (!map[entry.href]) map[entry.href] = entry.keywords;
  }
  return map[href] ?? "";
}

// Calculator lives under Fees & Finance only (same prefixes as the nav item).
const FINANCE_CALC_PREFIXES = [
  "/admin/finance",
  "/admin/payments",
  "/admin/fee-structures",
  "/admin/fee-concessions",
  "/admin/fee-reminders",
  "/admin/fee-fine-rules",
  "/admin/fee-challans"
];

// Parent/student portal nav — shown only for portal roles. Admin roles have the
// "portal" module via their wildcard grant, so these must NOT be merged into
// the admin navigation or they leak into the portal sidebar (duplicate Dashboard, etc.).
const portalNav: NavItem[] = [
  { href: "/portal", label: "Dashboard", module: "portal", icon: LayoutDashboard },
  { href: "/portal/attendance", label: "Attendance", module: "portal", icon: ClipboardCheck },
  { href: "/portal/homework", label: "Homework", module: "portal", icon: BookOpenCheck, activePrefixes: ["/portal/homework"] },
  { href: "/portal/fees", label: "Fees", module: "portal", icon: IndianRupee },
  { href: "/portal/exams", label: "Exams", module: "portal", icon: GraduationCap },
  { href: "/portal/online-exams", label: "Online Tests", module: "portal", icon: FileText },
  { href: "/portal/notices", label: "Notices", module: "portal", icon: Megaphone },
  { href: "/portal/calendar", label: "Calendar", module: "portal", icon: CalendarDays },
  { href: "/portal/gallery", label: "Gallery", module: "portal", icon: Images },
  { href: "/portal/ptm", label: "PTM", module: "portal", icon: CalendarCheck },
  { href: "/portal/transport", label: "Transport", module: "portal", icon: Bus },
  { href: "/portal/downloads", label: "Downloads", module: "portal", icon: Download },
  { href: "/portal/contact", label: "Contact", module: "portal", icon: MessageSquare },
  { href: "/portal/profile", label: "Profile", module: "portal", icon: UserCircle }
];

const portalMobileTabs = [
  { href: "/portal", label: "Dashboard", short: "Home", icon: LayoutDashboard, module: "portal" as Module },
  { href: "/portal/homework", label: "Homework", short: "HW", icon: BookOpenCheck, module: "portal" as Module },
  { href: "/portal/fees", label: "Fees", short: "Fees", icon: IndianRupee, module: "portal" as Module },
  { href: "/portal/exams", label: "Exams", short: "Exams", icon: GraduationCap, module: "portal" as Module }
];

const adminMobileTabs = [
  { href: "/admin/dashboard", label: "Summary", short: "Home", icon: LayoutDashboard, module: "dashboard" as Module },
  { href: "/admin/students", label: "Students", short: "Students", icon: Users, module: "students" as Module },
  { href: "/admin/attendance", label: "Attendance", short: "Attendance", icon: ClipboardCheck, module: "attendance" as Module },
  { href: "/admin/finance", label: "Finance", short: "Finance", icon: IndianRupee, module: "fees" as Module }
];

const pageTitles: Record<string, string> = {
  "/admin/dashboard": "Dashboard",
  "/admin/explore": "Explore Your School ERP",
  "/admin/my-attendance": "My Attendance",
  "/admin/notices": "Notices",
  "/admin/students": "Students",
  "/admin/student": "Student Profile",
  "/admin/student-records": "Student Records",
  "/admin/admission-form": "Admission Form",
  "/admin/academics/assignments": "Subject Assignments",
  "/admin/online-exams": "Online Exams",
  "/admin/parents": "Parents",
  "/admin/teachers": "Teachers",
  "/admin/attendance": "Attendance",
  "/admin/reports": "Reports",
  "/admin/finance": "Finance / Accounts",
  "/admin/finance/banking": "Bank Book & Accounts",
  "/admin/finance/branch-accounts": "Branch Accounts",
  "/admin/finance/cash-book": "Cash Book",
  "/admin/finance/collections": "Day-wise Collections",
  "/admin/finance/defaulters": "Fee Defaulters",
  "/admin/finance/deleted-bills": "Deleted & Cancelled Bills",
  "/admin/finance/dues": "Dues & Due Slips",
  "/admin/finance/expenses": "Expenses",
  "/admin/finance/installments": "Installment Plans",
  "/admin/finance/invoices": "Invoices",
  "/admin/finance/ledger": "General Ledger",
  "/admin/finance/payables": "Payables",
  "/admin/finance/profit-loss": "Profit & Loss",
  "/admin/finance/receivables": "Receivables",
  "/admin/finance/statements": "Student Fee Statements",
  "/admin/finance/trial-balance": "Trial Balance",
  "/admin/finance/vendors": "Vendors",
  "/admin/fee-reports": "Fee Reports",
  "/admin/fee-reminders": "Auto Reminders (Rules)",
  "/admin/fee-reminders/settings": "Reminder Settings",
  "/admin/fee-reminders/history": "Reminder History",
  "/admin/fee-reminders/logs": "Reminder Delivery Logs",
  "/admin/fee-reminders/retry-queue": "Reminder Retry Queue",
  "/admin/payments": "Collect Fee & Receipts",
  "/admin/fee-structures": "Fee Structures",
  "/admin/fee-fine-rules": "Fee Fine Rules",
  "/admin/masters": "Setup & Masters",
  "/admin/masters/staff-loans": "Staff Loans & Advances",
  "/admin/masters/departments": "Departments",
  "/admin/masters/designations": "Designations",
  "/admin/masters/leave-types": "Leave Types",
  "/admin/masters/appraisals": "Appraisals",
  "/admin/fee-challans": "Fee Challans",
  "/admin/finance/carry-forward": "Fees Carry Forward",
  "/admin/finance/reminders": "Manual Due Reminders",
  "/admin/fee-concessions": "Fee Concessions",
  "/admin/salary": "Salary & Payroll",
  "/admin/notifications": "Communication",
  "/admin/messages": "Parent Messages",
  "/admin/communications": "Bulk SMS & WhatsApp",
  "/admin/calendar": "Staff Attendance Calendar",
  "/admin/holidays": "Holidays",
  "/admin/settings/academic-years": "Academic Years",
  "/admin/portal": "Portal & Module Switches",
  "/admin/templates": "Templates & Uploads",
  "/admin/schools": "Multi-School Manager",
  "/admin/branches": "Branches",
  "/admin/student-attendance": "Student Attendance",
  "/admin/face-attendance": "Face Attendance",
  "/admin/face-attendance/enroll": "Enroll Face Attendance",
  "/admin/academics": "Academics",
  "/admin/exams": "Examinations",
  "/admin/library": "Library",
  "/admin/hostel": "Hostel",
  "/admin/inventory": "Inventory",
  "/admin/promotions": "Promotion",
  "/admin/users": "Users & Roles",
  "/admin/approvals": "Approvals",
  "/portal": "Dashboard",
  "/portal/attendance": "Attendance",
  "/portal/homework": "Homework",
  "/portal/payments": "Payment History",
  "/portal/payments/receipt": "Receipt",
  "/portal/fees": "Fee Management",
  "/portal/exams": "Examinations",
  "/portal/online-exams": "Online Tests",
  "/portal/notices": "Notices & Circulars",
  "/portal/calendar": "School Calendar",
  "/portal/transport": "Transport Details",
  "/portal/downloads": "Downloads",
  "/portal/contact": "Contact School",
  "/portal/profile": "Parent Profile",
  "/admin/profile": "My Profile",
  "/admin/settings": "Settings Manager",
  "/admin/settings/activity-logs": "Activity Log",
  "/admin/biometric": "Biometric Devices",
  "/admin/report-cards": "Report Cards",
  "/admin/report-cards/templates": "Report Card Templates",
  "/admin/homework": "Homework",
  "/admin/timetable": "Timetable",
  "/admin/certificates": "Certificates",
  "/admin/id-cards": "ID Cards",
  "/admin/transport": "Transport",
  "/admin/transport/drivers": "Drivers",
  "/admin/transport/fuel-logs": "Fuel Logs",
  "/admin/transport/daily-km": "Daily KM",
  "/admin/transport/maintenance": "Maintenance",
  "/admin/transport/insurance": "Insurance",
  "/admin/transport/bus-finance": "Bus Finance / EMI",
  "/admin/transport/trips": "Driver Trips",
  "/admin/transport/live-map": "Live Bus Map",
  "/admin/ai-agent": "AI Agent",
  "/admin/ai-agent/settings": "AI Settings",
  "/admin/ai-agent/logs": "AI Logs",
  "/admin/ai-agent/quota": "Quota & Usage"
};

const routeModules: Array<{ prefix: string; module: Module }> = [
  { prefix: "/admin/transport/bus-finance", module: "bus_finance" },
  { prefix: "/admin/transport", module: "transport" },
  { prefix: "/admin/finance", module: "fees" },
  { prefix: "/admin/fee-concessions", module: "fees" },
  { prefix: "/admin/fee-structures", module: "fees" },
  { prefix: "/admin/fee-fine-rules", module: "fees" },
  { prefix: "/admin/fee-challans", module: "fees" },
  { prefix: "/admin/fee-reports", module: "fees" },
  { prefix: "/admin/settings/academic-years", module: "academic_years" },
  { prefix: "/admin/academic-years", module: "academic_years" },
  { prefix: "/admin/masters/staff-loans", module: "payroll" },
  { prefix: "/admin/masters/appraisals", module: "payroll" },
  { prefix: "/admin/masters/salary-templates", module: "payroll" },
  { prefix: "/admin/masters/appraisal-criteria", module: "payroll" },
  { prefix: "/admin/masters/departments", module: "staff" },
  { prefix: "/admin/masters/designations", module: "staff" },
  { prefix: "/admin/masters/leave-types", module: "staff" },
  { prefix: "/admin/masters", module: "settings" },
  { prefix: "/admin/teachers", module: "staff" },
  { prefix: "/admin/attendance", module: "attendance" },
  { prefix: "/admin/my-attendance", module: "attendance" },
  { prefix: "/admin/face-attendance", module: "attendance" },
  { prefix: "/admin/reports", module: "reports" },
  { prefix: "/admin/payments", module: "fees" },
  { prefix: "/admin/fee-reminders", module: "fee_reminders" },
  { prefix: "/admin/salary", module: "payroll" },
  { prefix: "/admin/notifications", module: "communication" },
  { prefix: "/admin/notices", module: "communication" },
  { prefix: "/admin/messages", module: "communication" },
  { prefix: "/admin/communications", module: "communication" },
  { prefix: "/admin/academics", module: "academics" },
  { prefix: "/admin/timetable", module: "academics" },
  { prefix: "/admin/calendar", module: "academics" },
  { prefix: "/admin/holidays", module: "academics" },
  { prefix: "/admin/exams", module: "exams" },
  { prefix: "/admin/online-exams", module: "exams" },
  { prefix: "/admin/report-cards", module: "exams" },
  { prefix: "/admin/homework", module: "exams" },
  { prefix: "/admin/portal", module: "settings" },
  { prefix: "/admin/templates", module: "settings" },
  { prefix: "/admin/schools", module: "settings" },
  { prefix: "/admin/branches", module: "settings" },
  { prefix: "/admin/settings", module: "settings" },
  { prefix: "/admin/biometric", module: "settings" },
  { prefix: "/admin/backup", module: "settings" },
  { prefix: "/admin/approvals", module: "settings" },
  { prefix: "/admin/promotions", module: "promotions" },
  { prefix: "/admin/students", module: "students" },
  { prefix: "/admin/student-attendance", module: "students" },
  { prefix: "/admin/student-records", module: "students" },
  { prefix: "/admin/id-cards", module: "students" },
  { prefix: "/admin/admission-form", module: "students" },
  { prefix: "/admin/parents", module: "parents" },
  { prefix: "/admin/library", module: "library" },
  { prefix: "/admin/hostel", module: "hostel" },
  { prefix: "/admin/inventory", module: "inventory" },
  { prefix: "/admin/certificates", module: "certificates" },
  { prefix: "/admin/users", module: "users" },
  { prefix: "/portal", module: "portal" },
  { prefix: "/admin/explore", module: "dashboard" },
  { prefix: "/admin/dashboard", module: "dashboard" },
  { prefix: "/admin/ai-agent", module: "ai_agent" }
];

function moduleForPath(pathname: string): Module | undefined {
  return routeModules.find((entry) => pathname === entry.prefix || pathname.startsWith(`${entry.prefix}/`))?.module;
}

function navForRole(items: Array<NavItem | null | undefined>, role?: Role, permissions?: readonly Permission[]): NavItem[] {
  const allowed = new Set(modulesForRoleFromList(role, permissions));
  return items
    .filter((item): item is NavItem => Boolean(item?.href && item.label && item.module))
    // Must pass BOTH the module RBAC matrix and the route table, so we never
    // show a link the route guard would deny (e.g. Fees & Finance to principal,
    // Settings to admin). Keeps the sidebar consistent with actual access.
    .filter((item) => allowed.has(item.module) && isRoleAllowedForPath(item.href, role))
    .map((item) => ({
      ...item,
      icon: item.icon ?? FallbackIcon,
      children: item.children?.filter(
        (child) =>
          Boolean(child?.href && child.label) &&
          (!child.module || allowed.has(child.module)) &&
          isRoleAllowedForPath(child.href, role)
      )
    }));
}

function isPathActive(pathname: string, href: string, prefixes: string[] = []) {
  return pathname === href || pathname.startsWith(`${href}/`) || prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

function AccordionGroupNav({
  group,
  isGroupActive,
  activeItemHref,
  expanded,
  rail,
  badge,
  forceExpand,
  onToggle,
  onNavigate
}: {
  group: NavigationGroup;
  isGroupActive: boolean;
  activeItemHref: string;
  expanded: boolean;
  rail: boolean;
  badge?: number;
  forceExpand?: boolean;
  onToggle: () => void;
  onNavigate?: () => void;
}) {
  const GroupIcon = group.icon ?? FallbackIcon;
  const groupActive = isGroupActive;
  const isOpen = forceExpand || expanded;
  const [flyoutOpen, setFlyoutOpen] = useState(false);
  const [flyoutCoords, setFlyoutCoords] = useState<{ left: number; top: number; maxBodyHeight: number } | null>(null);
  const flyoutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const anchorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setFlyoutOpen(false);
  }, [activeItemHref, rail]);

  const openFlyout = () => {
    if (!rail) return;
    if (flyoutTimerRef.current) clearTimeout(flyoutTimerRef.current);
    if (anchorRef.current && typeof window !== "undefined") {
      const rect = anchorRef.current.getBoundingClientRect();
      const headerAndPadding = 96;
      const estimatedHeight = Math.min(window.innerHeight - 24, group.items.length * 42 + headerAndPadding);
      const clampedTop = Math.max(12, Math.min(Math.round(rect.top), window.innerHeight - estimatedHeight - 12));
      const maxBodyHeight = Math.max(140, window.innerHeight - clampedTop - headerAndPadding - 12);
      setFlyoutCoords({
        left: Math.round(rect.right + 8),
        top: clampedTop,
        maxBodyHeight
      });
    }
    setFlyoutOpen(true);
  };

  const closeFlyoutSoon = () => {
    if (!rail) return;
    if (flyoutTimerRef.current) clearTimeout(flyoutTimerRef.current);
    flyoutTimerRef.current = setTimeout(() => setFlyoutOpen(false), 160);
  };

  if (rail) {
    return (
      <div
        ref={anchorRef}
        className="relative"
        onMouseEnter={openFlyout}
        onMouseLeave={closeFlyoutSoon}
      >
        <Link
          href={group.items[0]?.href ?? group.href}
          onClick={() => {
            setFlyoutOpen(false);
            onNavigate?.();
          }}
          aria-current={groupActive ? "page" : undefined}
          aria-label={group.label}
          title={group.label}
          className={clsx(
            "group relative flex items-center justify-center rounded-xl py-2.5 transition duration-150",
            groupActive
              ? "bg-white/[0.16] text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)]"
              : "text-[#c5d0ff] hover:bg-white/[0.09] hover:text-white"
          )}
        >
          {groupActive && <span className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-[#f7c948]" />}
          <GroupIcon size={20} strokeWidth={2.25} />
          {badge !== undefined && badge > 0 && (
            <span className="absolute right-2 top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#ffd23f] px-1 text-[9px] font-extrabold text-[#20226f]">
              {badge > 9 ? "9+" : badge}
            </span>
          )}
        </Link>
        {flyoutOpen &&
          flyoutCoords &&
          group.items.length > 0 &&
          typeof document !== "undefined" &&
          createPortal(
            <div
              onMouseEnter={openFlyout}
              onMouseLeave={closeFlyoutSoon}
              className="fixed z-[120] flex w-64 flex-col rounded-2xl border border-border bg-card p-2 text-card-foreground shadow-2xl"
              style={{ left: flyoutCoords.left, top: flyoutCoords.top, maxHeight: "calc(100vh - 24px)" }}
            >
              <div className="shrink-0 border-b border-border px-2.5 py-2">
                <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-muted-foreground">{group.eyebrow}</p>
                <p className="text-sm font-extrabold text-foreground">{group.label}</p>
              </div>
              <div
                className="flyout-scroll mt-1.5 min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain pr-1"
                style={{ maxHeight: `${flyoutCoords.maxBodyHeight}px` }}
              >
                {group.items.map((item) => {
                  const ItemIcon = item.icon ?? FallbackIcon;
                  const active = item.href === activeItemHref;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => {
                        setFlyoutOpen(false);
                        onNavigate?.();
                      }}
                      className={clsx(
                        "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-bold transition",
                        active
                          ? "bg-primary/10 text-primary"
                          : "text-muted-foreground hover:bg-muted hover:text-foreground"
                      )}
                    >
                      <ItemIcon size={15} className="shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>,
            document.body
          )}
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        className={clsx(
          "group relative flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-bold transition duration-150",
          groupActive
            ? "bg-white/[0.14] text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.1)]"
            : "text-[#d7defb] hover:bg-white/[0.08] hover:text-white"
        )}
      >
        {groupActive && <span className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-[#f7c948]" />}
        <GroupIcon
          size={18}
          strokeWidth={2.25}
          className={clsx("shrink-0 transition-colors", groupActive ? "text-[#ffd23f]" : "text-[#a9b7ff] group-hover:text-white")}
        />
        <span className="min-w-0 flex-1 truncate">{group.label}</span>
        {badge !== undefined && badge > 0 && (
          <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#ffd23f] px-1.5 text-[10px] font-extrabold text-[#20226f]">
            {badge > 99 ? "99+" : badge}
          </span>
        )}
        <ChevronDown
          size={15}
          className={clsx("shrink-0 text-[#9aa9f0] transition-transform duration-200", isOpen && "rotate-180 text-white")}
        />
      </button>

      {isOpen && (
        <div className="ml-3.5 space-y-0.5 border-l border-white/15 pl-2.5">
          {group.items.map((item) => {
            const ItemIcon = item.icon ?? FallbackIcon;
            const itemActive = item.href === activeItemHref;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                aria-current={itemActive ? "page" : undefined}
                className={clsx(
                  "flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[12.5px] font-semibold transition duration-150",
                  itemActive
                    ? "bg-white text-[#17217f] shadow-sm font-extrabold"
                    : "text-[#c3cef9] hover:bg-white/[0.09] hover:text-white"
                )}
              >
                <ItemIcon size={14} strokeWidth={2.2} className="shrink-0 opacity-85" />
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                {item.href === "/admin/approvals" && badge !== undefined && badge > 0 && (
                  <span className="rounded-full bg-[#ffd23f] px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-[#20226f]">
                    {badge > 99 ? "99+" : badge}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

function NavEntry({ item, pathname, onNavigate, rail = false }: { item: NavItem; pathname: string; onNavigate?: () => void; rail?: boolean }) {
  const active = isPathActive(pathname, item.href, item.activePrefixes);
  const childActive = item.children?.some((child) => isPathActive(pathname, child.href)) ?? false;
  const [open, setOpen] = useState(active || childActive);
  const Icon = item.icon ?? FallbackIcon;

  return (
    <div>
      <div className="flex items-stretch">
        <Link
          href={item.href}
          onClick={onNavigate}
          aria-current={active ? "page" : undefined}
          aria-label={rail ? item.label : undefined}
          title={rail ? item.label : undefined}
          className={clsx(
            "group relative flex flex-1 items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-semibold transition duration-200",
            rail && "md:justify-center md:px-0 md:py-3",
            active
              ? "bg-white/[0.16] text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.1)]"
              : "text-[#d7defb] hover:bg-white/[0.09] hover:text-white"
          )}
        >
          {active && <span className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-[#f7c948]" />}
          <Icon size={rail ? 20 : 18} strokeWidth={2.3} className={active ? "text-[#ffd23f]" : "text-[#bbc6ff] group-hover:text-white"} />
          <span className={clsx("flex-1 truncate", rail && "md:hidden")}>{item.label}</span>
          {item.badge !== undefined && item.badge > 0 && (
            <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#ffd23f] px-1.5 text-[10px] font-extrabold text-[#20226f]">
              {item.badge > 99 ? "99+" : item.badge}
            </span>
          )}
        </Link>
        {item.children && (
          <button
            type="button"
            aria-label={open ? `Collapse ${item.label}` : `Expand ${item.label}`}
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
            className="ml-1 grid w-8 shrink-0 place-items-center rounded-lg text-[#c5ceff] transition hover:bg-white/10 hover:text-white"
          >
            <ChevronDown size={16} className={clsx("transition-transform duration-200", open && "rotate-180")} />
          </button>
        )}
      </div>
      {item.children && open && (
        <div className="mt-1 space-y-1 pl-7">
          {item.children.map((child) => {
            const childIsActive = pathname === child.href;
            return (
              <Link
                key={child.href}
                href={child.href}
                onClick={onNavigate}
                aria-current={childIsActive ? "page" : undefined}
                className={clsx(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-[12px] font-semibold transition duration-200",
                  childIsActive ? "bg-white/[0.15] text-white" : "text-[#b9c2ee] hover:bg-white/10 hover:text-white"
                )}
              >
                <span className={clsx("h-1.5 w-1.5 rounded-full", childIsActive ? "bg-[#ffd23f]" : "bg-[#6f78c4]")} />
                {child.label}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Academic year runs June → May, so June 2026 falls in "2026–27".
function academicYearLabel(date: Date) {
  const year = date.getFullYear();
  const startYear = date.getMonth() >= 5 ? year : year - 1;
  return `${startYear}–${String(startYear + 1).slice(-2)}`;
}

function greetingForHour(hour: number | undefined): string {
  if (hour === undefined) return "Dashboard";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function initialsOf(name: string) {  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function HeaderDateLabel({ now }: { now: Date | null }) {
  const { selectedYear } = useAcademicYears();
  if (!now) return <>{"\u00a0"}</>;

  const dateText = now.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric"
  });
  return <>{dateText} · AY {selectedYear?.name ?? academicYearLabel(now)}</>;
}

function ActiveSchoolBadge() {
  const {
    schools,
    activeSchool,
    activeSchoolId,
    setActiveSchoolId,
    branches,
    activeBranch,
    activeBranchId,
    setActiveBranchId
  } = useOptionalActiveSchool();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  if (schools.length === 0 && branches.length === 0) return null;

  const badgeLabel = activeBranch
    ? activeBranch.code || activeBranch.name
    : activeSchool
      ? activeSchool.code || activeSchool.name
      : "All Branches";

  return (
    <div className="relative hidden lg:block shrink-0" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex h-10 max-w-[190px] items-center gap-2 rounded-xl border border-border bg-card px-3 text-left shadow-sm transition hover:border-primary/40"
        title={activeBranch ? `Active branch: ${activeBranch.name}` : "Switch active campus or branch"}
      >
        <Building2 size={15} className="shrink-0 text-primary" />
        <span className="min-w-0 flex-1 truncate text-xs font-extrabold text-foreground">
          {badgeLabel}
        </span>
        <ChevronDown size={14} className={`shrink-0 text-muted-foreground transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-1 w-72 rounded-xl border border-border bg-card p-2 shadow-xl">
          {schools.length > 0 && (
            <>
              <p className="px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Active Campus</p>
              <div className="mt-1 max-h-36 overflow-y-auto space-y-0.5">
                {schools.map((school) => (
                  <button
                    key={school.id}
                    type="button"
                    disabled={school.status === "suspended"}
                    onClick={() => {
                      setActiveSchoolId(school.id);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition hover:bg-muted disabled:opacity-50 ${
                      activeSchoolId === school.id ? "bg-accent font-bold text-accent-foreground" : "font-medium text-foreground"
                    }`}
                  >
                    <span className={`h-2 w-2 shrink-0 rounded-full ${school.status === "suspended" ? "bg-[#ed515d]" : "bg-[#13a961]"}`} />
                    <span className="flex-1 truncate">{school.name}</span>
                    <span className="text-[10px] font-mono text-muted-foreground">{school.code}</span>
                  </button>
                ))}
              </div>
            </>
          )}
          {branches.length > 0 && (
            <>
              <p className={`px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground ${schools.length > 0 ? "mt-2 border-t border-border pt-2" : ""}`}>
                Switch Branch
              </p>
              <div className="mt-1 max-h-44 overflow-y-auto space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setActiveBranchId("");
                    setOpen(false);
                  }}
                  className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition hover:bg-muted ${
                    !activeBranchId ? "bg-accent font-bold text-accent-foreground" : "font-medium text-foreground"
                  }`}
                >
                  <span className="h-2 w-2 shrink-0 rounded-full bg-primary" />
                  <span className="flex-1 truncate">All Branches (Combined)</span>
                </button>
                {branches.map((branch) => (
                  <button
                    key={branch.id}
                    type="button"
                    disabled={!branch.isActive}
                    onClick={() => {
                      setActiveBranchId(branch.id);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition hover:bg-muted disabled:opacity-50 ${
                      activeBranchId === branch.id ? "bg-accent font-bold text-accent-foreground" : "font-medium text-foreground"
                    }`}
                  >
                    <span className={`h-2 w-2 shrink-0 rounded-full ${branch.isActive ? "bg-[#13a961]" : "bg-[#d0d5e8]"}`} />
                    <span className="flex-1 truncate">{branch.name}</span>
                    <span className="text-[10px] font-mono text-muted-foreground">{branch.code}</span>
                  </button>
                ))}
              </div>
            </>
          )}
          <div className="mt-1.5 flex items-center gap-1 border-t border-border pt-1.5">
            <Link
              href="/admin/branches"
              onClick={() => setOpen(false)}
              className="flex-1 rounded-lg px-2 py-1.5 text-center text-xs font-bold text-primary hover:bg-muted"
            >
              Branches
            </Link>
            <Link
              href="/admin/schools"
              onClick={() => setOpen(false)}
              className="flex-1 rounded-lg px-2 py-1.5 text-center text-xs font-bold text-primary hover:bg-muted"
            >
              Schools
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

function AcademicYearBadge() {
  const { selectedYear, loading, years, setSelectedYear } = useAcademicYears();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  return (
    <div className="relative hidden md:block shrink-0" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex h-10 max-w-[168px] items-center gap-2 rounded-xl border border-border bg-card px-3 text-left shadow-sm transition hover:border-primary/40"
        title="Switch academic year"
      >
        <CalendarRange size={15} className="shrink-0 text-primary" />
        <span className="min-w-0 flex-1 truncate text-xs font-extrabold text-foreground">
          {selectedYear ? `AY ${selectedYear.name}` : loading ? "Loading..." : "No year"}
        </span>
        <ChevronDown size={14} className={`shrink-0 text-muted-foreground transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-1 w-64 rounded-xl border border-border bg-card p-2 shadow-xl">
          <p className="px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Switch academic year</p>
          <div className="mt-1 max-h-48 overflow-y-auto space-y-0.5">
            {years.length === 0 ? (
              <p className="px-2 py-3 text-center text-sm font-medium text-muted-foreground">{loading ? "Loading..." : "No academic years"}</p>
            ) : (
              years.map((year) => (
                <button
                  key={year.id}
                  type="button"
                  onClick={() => { if (year.id) setSelectedYear(year.id); setOpen(false); }}
                  className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition hover:bg-muted ${selectedYear?.id === year.id ? "bg-accent font-bold text-accent-foreground" : "font-medium text-foreground"}`}
                >
                  <span className={`h-2 w-2 shrink-0 rounded-full ${year.isActive ? "bg-[#13a961]" : "bg-[#d0d5e8]"}`} />
                  <span className="flex-1 truncate">{year.name}</span>
                  {year.isActive && <span className="text-[10px] font-bold uppercase text-[#13a961]">Active</span>}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function AccessDeniedState({
  module,
  disabledByAdmin = false,
  homeHref = "/admin/dashboard"
}: {
  module?: Module;
  disabledByAdmin?: boolean;
  homeHref?: string;
}) {
  return (
    <section className="p-4 md:p-7">
      <div className="card flex max-w-2xl items-start gap-4 p-5">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#ffebed] text-[#d84d5b] dark:bg-red-950/50 dark:text-red-400">
          <ShieldAlert size={22} />
        </span>
        <div className="space-y-3">
          <div>
            <h2 className="text-lg font-extrabold text-foreground">
              {disabledByAdmin ? "Feature disabled" : "Access denied"}
            </h2>
            <p className="mt-1 text-sm font-medium text-muted-foreground">
              {disabledByAdmin
                ? "This portal or module has been turned off by the school administration."
                : `Your role does not have permission to open ${module ? module.replace("_", " ") : "this page"}.`}
            </p>
          </div>
          <Link href={homeHref} className="btn-secondary inline-flex w-fit items-center gap-2 text-xs">
            Go to home
          </Link>
        </div>
      </div>
    </section>
  );
}

/**
 * Global network status banner. States:
 *  - online: hidden
 *  - offline: amber, "Offline — showing saved data"
 *  - reconnecting: blue, shown briefly after connectivity returns
 *  - stale/failed: gray/red, when an API call failed (with Retry)
 * Driven by browser online/offline events plus API_STATUS_EVENT emitted by
 * adminApiClient whenever a request fails or is served from cache.
 */
type NetStatus = "online" | "offline" | "reconnecting" | "stale" | "failed" | "quota";

function OfflineBanner() {
  const [status, setStatus] = useState<NetStatus>("online");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const clearTimer = () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = null;
    };

    const handleOffline = () => {
      clearTimer();
      setStatus("offline");
    };
    const handleOnline = () => {
      clearTimer();
      setStatus("reconnecting");
      // Show "reconnecting" briefly, then clear.
      timerRef.current = setTimeout(() => setStatus("online"), 2500);
    };
    const handleApiStatus = (event: Event) => {
      const detail = (event as CustomEvent<{ type?: string; status?: number }>).detail;
      const type = detail?.type;
      // Browser-level offline state wins over per-request signals.
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      if (type === "ok") {
        setStatus((prev) => (prev === "stale" || prev === "failed" || prev === "quota" ? "online" : prev));
      } else if (type === "stale-served" || type === "request-failed") {
        if (detail?.status === 429) {
          setStatus("quota");
        } else {
          setStatus(type === "stale-served" ? "stale" : "failed");
        }
        // Auto-dismiss: a single failed request shouldn't leave a permanent
        // red bar. It reappears if the next request fails too.
        clearTimer();
        timerRef.current = setTimeout(() => setStatus("online"), 8000);
      }
    };

    if (typeof navigator !== "undefined" && !navigator.onLine) setStatus("offline");
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener(API_STATUS_EVENT, handleApiStatus);
    return () => {
      clearTimer();
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener(API_STATUS_EVENT, handleApiStatus);
    };
  }, []);

  if (status === "online") return null;

  const config: Record<Exclude<NetStatus, "online">, { className: string; text: string; retry?: boolean }> = {
    offline: {
      className: "bg-amber-500",
      text: "Offline — showing saved data. Changes will not sync until you reconnect."
    },
    reconnecting: { className: "bg-sky-600", text: "Back online — refreshing data…" },
    stale: {
      className: "bg-slate-600",
      text: "Connection problem — showing saved data.",
      retry: true
    },
    quota: {
      className: "bg-amber-600",
      text: "Daily database quota paused — showing saved data or retrying shortly.",
      retry: true
    },
    failed: { className: "bg-rose-600", text: "Request failed.", retry: true }
  };
  const { className, text, retry } = config[status];

  return (
    <div
      role="status"
      className={`fixed inset-x-0 top-0 z-[100] flex items-center justify-center gap-3 px-4 py-1.5 text-center text-xs font-extrabold text-white shadow-md print:hidden ${className}`}
    >
      <span>{text}</span>
      {retry && (
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="min-h-[28px] rounded-full bg-white/20 px-3 py-0.5 text-[11px] font-extrabold uppercase tracking-wide transition hover:bg-white/30"
        >
          Retry
        </button>
      )}
      {status !== "offline" && (
        <button
          type="button"
          aria-label="Dismiss"
          onClick={() => setStatus("online")}
          className="grid h-7 w-7 place-items-center rounded-full bg-white/10 text-sm font-bold leading-none transition hover:bg-white/25"
        >
          ×
        </button>
      )}
    </div>
  );
}

function HeaderContentFrame({
  pathname,
  contentRef,
  lockOuterScroll = false,
  children
}: {
  pathname: string;
  contentRef: React.RefObject<HTMLDivElement | null>;
  lockOuterScroll?: boolean;
  children: React.ReactNode;
}) {
  const { activeSchoolId, activeBranchId } = useOptionalActiveSchool();
  return (
    <div
      key={`${pathname}:${activeSchoolId}:${activeBranchId}`}
      id="main-content"
      ref={contentRef}
      tabIndex={-1}
      className={clsx(
        "page-enter min-w-0 flex-1 outline-none print:overflow-visible print:pb-0 print:opacity-100",
        lockOuterScroll
          ? "flex min-h-0 flex-col overflow-hidden pb-0"
          : "overflow-y-auto overflow-x-hidden pb-[76px] md:pb-0"
      )}
    >
      {children}
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const title = resolvePageTitle(pathname, pageTitles, adminNavigationGroups);
  const contentRef = useRef<HTMLDivElement>(null);
  const previousPathRef = useRef(pathname);
  useEffect(() => {
    if (previousPathRef.current === pathname) return;
    previousPathRef.current = pathname;
    const frame = window.requestAnimationFrame(() => contentRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [pathname]);

  // Live, current date. Starts null so SSR and first client render match
  // (no hydration mismatch); filled on mount and refreshed every minute so it
  // always reflects "today".
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);

  const { status: authStatus, profile, role, permissions: rolePermissions, signOutAndClear } = useAuth();
  const { config: portalConfig } = usePortalConfig(authStatus === "authenticated");
  const sessionLoading = authStatus === "checking";
  const [signingOut, setSigningOut] = useState(false);
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  useEffect(() => setProfileMenuOpen(false), [pathname]);
  useEffect(() => {
    if (!profileMenuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!profileMenuRef.current?.contains(event.target as Node)) setProfileMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [profileMenuOpen]);

  // Pending approval count badge
  const [pendingApprovals, setPendingApprovals] = useState(0);
  const previousApprovalsRef = useRef<number | null>(null);
  useEffect(() => {
    return onDesktopNotificationNavigate((route) => router.push(route));
  }, [router]);
  useEffect(() => {
    if (!isFirebaseConfigured || !role || !canAccessModuleFromList(role, rolePermissions, "settings") || !isRoleAllowedForPath("/admin/approvals", role)) {
      setPendingApprovals(0);
      return;
    }
    if (isApprovalBadgePausedForQuota()) {
      setPendingApprovals(0);
      return;
    }
    let stopped = false;
    let interval: ReturnType<typeof setInterval> | undefined;
    const fetchCount = async () => {
      if (stopped || document.visibilityState !== "visible") return;
      try {
        const token = await auth.currentUser?.getIdToken();
        if (!token) {
          setPendingApprovals(0);
          return;
        }
        const res = await fetch("/api/admin/approvals?status=pending&count=1", {
          headers: { authorization: `Bearer ${token}` }
        });
        const data = (await res.json().catch(() => null)) as { ok?: boolean; count?: unknown; code?: string } | null;
        if (!res.ok) {
          if (res.status === 429 || data?.code === "quota-exceeded") {
            stopped = true;
            pauseApprovalBadgeAfterQuota();
            if (interval) clearInterval(interval);
          }
          setPendingApprovals(0);
          return;
        }
        const count = Number(data?.count ?? 0);
        const next = data?.ok && Number.isFinite(count) ? count : 0;
        setPendingApprovals(next);
        const previous = previousApprovalsRef.current;
        previousApprovalsRef.current = next;
        if (previous !== null && next > previous) {
          const added = next - previous;
          void showDesktopNotification({
            title: "New approval request",
            body: added === 1 ? "A new request needs your approval." : `${added} new requests need your approval.`,
            route: "/admin/approvals"
          });
        }
      } catch {
        setPendingApprovals(0);
      }
    };
    void fetchCount();
    interval = setInterval(fetchCount, APPROVAL_BADGE_POLL_MS);
    return () => {
      stopped = true;
      if (interval) clearInterval(interval);
    };
  }, [role, rolePermissions]);

  const [pendingCommunicationRequests, setPendingCommunicationRequests] = useState(0);
  const previousCommunicationRef = useRef<number | null>(null);
  useEffect(() => {
    const handlePendingCountUpdate = (event: Event) => {
      const count = Number((event as CustomEvent<{ pendingCount?: unknown }>).detail?.pendingCount ?? 0);
      setPendingCommunicationRequests(Number.isFinite(count) ? count : 0);
    };

    window.addEventListener(COMMUNICATION_BADGE_COUNT_EVENT, handlePendingCountUpdate);
    return () => window.removeEventListener(COMMUNICATION_BADGE_COUNT_EVENT, handlePendingCountUpdate);
  }, []);

  useEffect(() => {
    if (
      !isFirebaseConfigured ||
      !role ||
      role !== "super_admin" ||
      !canAccessModuleFromList(role, rolePermissions, "communication") ||
      !isRoleAllowedForPath("/admin/notifications", role)
    ) {
      setPendingCommunicationRequests(0);
      return;
    }

    let stopped = false;
    let interval: ReturnType<typeof setInterval> | undefined;
    const fetchCount = async () => {
      if (stopped || document.visibilityState !== "visible") return;
      try {
        const token = await auth.currentUser?.getIdToken();
        if (!token) {
          setPendingCommunicationRequests(0);
          return;
        }

        const res = await fetch("/api/admin/communication/requests?count=1", {
          headers: { authorization: `Bearer ${token}` }
        });
        const data = (await res.json().catch(() => null)) as { ok?: boolean; pendingCount?: unknown } | null;
        if (!res.ok) {
          setPendingCommunicationRequests(0);
          return;
        }

        const count = Number(data?.pendingCount ?? 0);
        const next = data?.ok && Number.isFinite(count) ? count : 0;
        setPendingCommunicationRequests(next);
        const previous = previousCommunicationRef.current;
        previousCommunicationRef.current = next;
        if (previous !== null && next > previous) {
          const added = next - previous;
          void showDesktopNotification({
            title: "New communication request",
            body: added === 1 ? "A new request is waiting in Notifications." : `${added} new requests are waiting in Notifications.`,
            route: "/admin/notifications"
          });
        }
      } catch {
        setPendingCommunicationRequests(0);
      }
    };

    void fetchCount();
    interval = setInterval(fetchCount, COMMUNICATION_BADGE_POLL_MS);
    return () => {
      stopped = true;
      if (interval) clearInterval(interval);
    };
  }, [role, rolePermissions]);

  useEffect(() => {
    if (!isDesktopApp() || !isFirebaseConfigured || !role) return;
    const noticesQuery = query(collection(db, "notices"), orderBy("createdAt", "desc"), limit(5));
    const knownIds = new Set<string>();
    let ready = false;
    let stopped = false;

    const check = async () => {
      if (stopped || document.visibilityState !== "visible") return;
      try {
        const snapshot = await getDocs(noticesQuery);
        if (stopped) return;
        const latest = snapshot.docs[0];
        if (!ready) {
          ready = true;
          for (const doc of snapshot.docs) knownIds.add(doc.id);
          return;
        }
        if (!latest) return;
        const isNew = !knownIds.has(latest.id);
        for (const doc of snapshot.docs) knownIds.add(doc.id);
        if (!isNew) return;

        const data = latest.data() as { title?: unknown; body?: unknown; audienceRoles?: unknown };
        if (!noticeTargetsRole(data.audienceRoles, role)) return;
        void showDesktopNotification({
          title: typeof data.title === "string" && data.title.trim() ? data.title : "New school notice",
          body:
            typeof data.body === "string" && data.body.trim()
              ? data.body.slice(0, 180)
              : "A new notice has been published.",
          route: "/admin/notices"
        });
      } catch {
        // A failed poll must not affect the rest of the app.
      }
    };

    void check();
    const interval = setInterval(check, 5 * 60 * 1000);
    return () => {
      stopped = true;
      clearInterval(interval);
    };
  }, [role]);

  // Mobile slide-in nav drawer. Closes automatically on navigation.
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const mobileNavRef = useRef<HTMLElement>(null);
  const mobileMenuButtonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => setMobileNavOpen(false), [pathname]);
  useEffect(() => {
    if (!mobileNavOpen) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    const frame = window.requestAnimationFrame(() => {
      mobileNavRef.current?.querySelector<HTMLElement>("button, a[href]")?.focus();
    });
    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [mobileNavOpen]);

  const lockOuterPageScroll = pathname === "/admin/ai-agent" || pathname.startsWith("/admin/ai-agent/");

  const [isDesktop, setIsDesktop] = useState(false);
  const [sidebarCompact, setSidebarCompact] = useState(false);
  const [navFilter, setNavFilter] = useState("");
  const [expandedGroupIds, setExpandedGroupIds] = useState<string[]>([]);
  const [windowState, setWindowState] = useState<DesktopWindowState>({
    isMaximized: false,
    isFullScreen: false,
    canGoBack: false,
    canGoForward: false
  });
  const [mainNavCollapsed, setMainNavCollapsed] = useState(false);
  const [mainNavPreferenceLoaded, setMainNavPreferenceLoaded] = useState(false);
  const [fontScalePct, setFontScalePct] = useState(100);
  const [autoFitScreen, setAutoFitScreen] = useState(false);
  const [isWebFullscreen, setIsWebFullscreen] = useState(false);

  useEffect(() => {
    const desktop = isDesktopApp();
    setIsDesktop(desktop);
    document.documentElement.dataset.surface = desktop ? "desktop" : "web";
    const onFsChange = () => setIsWebFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    if (!desktop) return () => document.removeEventListener("fullscreenchange", onFsChange);
    void getDesktopWindowState().then((state) => {
      if (state) setWindowState(state);
    });
    const unsubState = onDesktopWindowState((state) => setWindowState(state));
    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      unsubState();
    };
  }, []);

  useEffect(() => {
    try {
      setMainNavCollapsed(window.localStorage.getItem(MAIN_NAV_COLLAPSED_KEY) === "true");
      setSidebarCompact(window.localStorage.getItem(SIDEBAR_COMPACT_KEY) === "true");
      const rawFont = Number(window.localStorage.getItem(FONT_SCALE_KEY) ?? "100");
      if (Number.isFinite(rawFont) && rawFont >= 80 && rawFont <= 130) {
        setFontScalePct(rawFont);
      }
      setAutoFitScreen(window.localStorage.getItem(AUTO_FIT_KEY) === "true");
    } catch {
      // Local storage can be blocked; the UI still works for this session.
    } finally {
      setMainNavPreferenceLoaded(true);
    }
  }, []);
  useEffect(() => {
    if (!mainNavPreferenceLoaded) return;
    try {
      window.localStorage.setItem(MAIN_NAV_COLLAPSED_KEY, mainNavCollapsed ? "true" : "false");
      window.localStorage.setItem(SIDEBAR_COMPACT_KEY, sidebarCompact ? "true" : "false");
      window.localStorage.setItem(FONT_SCALE_KEY, String(fontScalePct));
      window.localStorage.setItem(AUTO_FIT_KEY, autoFitScreen ? "true" : "false");
    } catch {
      // ignore
    }
  }, [mainNavCollapsed, sidebarCompact, fontScalePct, autoFitScreen, mainNavPreferenceLoaded]);

  useEffect(() => {
    const applyDisplayFit = () => {
      const w = window.innerWidth;
      const basePx = w >= 1280 ? 18 : w >= 1024 ? 17 : w >= 640 ? 16 : 15;
      if (autoFitScreen) {
        const fitMultiplier = w <= 960 ? 0.88 : w <= 1200 ? 0.92 : w <= 1400 ? 0.96 : 1;
        const scaledPx = Math.round(basePx * fitMultiplier * (fontScalePct / 100) * 10) / 10;
        document.documentElement.style.fontSize = `${scaledPx}px`;
        if (w >= 768 && w < 1200) {
          setSidebarCompact(true);
        }
        if (isDesktop) {
          const zoom = Math.min(1.4, Math.max(0.7, Number((fitMultiplier * (fontScalePct / 100)).toFixed(2))));
          void setDesktopZoomFactor(zoom);
        }
      } else {
        if (fontScalePct === 100) {
          document.documentElement.style.fontSize = "";
        } else {
          const scaledPx = Math.round(basePx * (fontScalePct / 100) * 10) / 10;
          document.documentElement.style.fontSize = `${scaledPx}px`;
        }
        if (isDesktop) {
          void setDesktopZoomFactor(1);
        }
      }
    };

    applyDisplayFit();
    if (!autoFitScreen) return;
    window.addEventListener("resize", applyDisplayFit);
    return () => window.removeEventListener("resize", applyDisplayFit);
  }, [autoFitScreen, fontScalePct, isDesktop]);
  const zenSnapshotRef = useRef<{ main: boolean; compact: boolean } | null>(null);
  useEffect(() => {
    const toggleZenMode = () => {
      if (zenSnapshotRef.current) {
        const previous = zenSnapshotRef.current;
        zenSnapshotRef.current = null;
        setMainNavCollapsed(previous.main);
        setSidebarCompact(previous.compact);
        return;
      }
      zenSnapshotRef.current = { main: mainNavCollapsed, compact: sidebarCompact };
      setMainNavCollapsed(true);
    };
    window.addEventListener(ZEN_MODE_EVENT, toggleZenMode);
    return () => window.removeEventListener(ZEN_MODE_EVENT, toggleZenMode);
  }, [mainNavCollapsed, sidebarCompact]);
  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setMobileNavOpen(false);
      window.requestAnimationFrame(() => mobileMenuButtonRef.current?.focus());
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileNavOpen]);

  // The accountant has no use for the admin dashboard — send them straight to
  // Finance as their home so they don't land on (or see the URL of) /admin/dashboard.
  useEffect(() => {
    if (!sessionLoading && role === "accountant" && pathname === "/admin/dashboard") {
      router.replace("/admin/finance");
    }
  }, [sessionLoading, role, pathname, router]);

  const sessionValue = useMemo(() => ({
    profile,
    role,
    permissions: rolePermissions,
    loading: sessionLoading || signingOut,
    hasPermission: (permission: Permission) => {
      if (!role) return false;
      if (role === "super_admin") return true;
      if (rolePermissions && rolePermissions.length > 0) {
        return hasPermissionFromList(role, rolePermissions, permission);
      }
      return hasPermission(role, permission);
    }
  }), [profile, role, rolePermissions, sessionLoading, signingOut]);
  const isPortalRole = role === "parent";
  const allowedAdminItem = useMemo(
    () => (item: NavigationItem) => {
      if (item.module && (!role || !canAccessModuleFromList(role, rolePermissions, item.module))) return false;
      if (!isAdminHrefEnabled(item.href, portalConfig)) return false;
      const itemModule = item.module ?? moduleForPath(item.href);
      return isRoleAllowedForPath(item.href, role, rolePermissions, itemModule);
    },
    [portalConfig, role, rolePermissions]
  );
  const visibleAdminGroups = useMemo<NavigationGroup[]>(() => {
    if (isPortalRole) return [];
    return adminNavigationGroups
      .map((group) => ({
        ...group,
        items: group.items.filter(allowedAdminItem),
        searchItems: (group.searchItems ?? group.items).filter(allowedAdminItem)
      }))
      .filter((group) => group.items.length > 0);
  }, [allowedAdminItem, isPortalRole]);
  const activeNav = useMemo(() => {
    if (isPortalRole) return { groupId: "", itemHref: "" };
    return resolveActiveNav(pathname, visibleAdminGroups);
  }, [isPortalRole, pathname, visibleAdminGroups]);
  const activeGroupId = activeNav.groupId;
  useEffect(() => {
    if (!activeGroupId) return;
    setExpandedGroupIds([activeGroupId]);
  }, [activeGroupId]);
  const toggleGroupExpand = (id: string) => {
    setExpandedGroupIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };
  const filteredAdminGroups = useMemo<NavigationGroup[]>(() => {
    const clean = navFilter.trim().toLowerCase();
    if (!clean) return visibleAdminGroups;
    return visibleAdminGroups
      .map((group) => {
        if (group.label.toLowerCase().includes(clean)) return group;
        const matching = group.items.filter(
          (item) =>
            item.label.toLowerCase().includes(clean) ||
            keywordsForHref(item.href).toLowerCase().includes(clean)
        );
        return { ...group, items: matching };
      })
      .filter((group) => group.items.length > 0);
  }, [navFilter, visibleAdminGroups]);
  const mainNav = useMemo<NavItem[]>(() => {
    if (isPortalRole) {
      return navForRole(portalNav, role, rolePermissions).filter((item) =>
        isPortalPathEnabled(item.href, portalConfig)
      );
    }
    return [];
  }, [role, rolePermissions, isPortalRole, portalConfig]);
  const bottomTabs = useMemo<Array<{ href: string; label: string; short: string; icon: LucideIcon; module?: Module; action?: "more" }>>(() => {
    const source = isPortalRole ? portalMobileTabs : adminMobileTabs;
    const allowed = source.filter((item) => {
      if (item.module && (!role || !canAccessModuleFromList(role, rolePermissions, item.module))) return false;
      if (isPortalRole ? !isPortalPathEnabled(item.href, portalConfig) : !isAdminHrefEnabled(item.href, portalConfig)) {
        return false;
      }
      return isRoleAllowedForPath(item.href, role, rolePermissions, item.module ?? moduleForPath(item.href));
    });
    return [...allowed, { href: "", label: "More", short: "More", icon: Menu, module: undefined, action: "more" as const }];
  }, [role, rolePermissions, isPortalRole, portalConfig]);
  const shortcutItems = useMemo<ShortcutItem[]>(() => {
    const result: ShortcutItem[] = [];
    const seen = new Set<string>();
    const add = (href: string, label: string, group: string, module?: Module) => {
      if (!href || !label) return;
      if (module && (!role || !canAccessModuleFromList(role, rolePermissions, module))) return;
      if (isPortalRole ? !isPortalPathEnabled(href, portalConfig) : !isAdminHrefEnabled(href, portalConfig)) return;
      if (!isRoleAllowedForPath(href, role, rolePermissions, module ?? moduleForPath(href))) return;
      if (seen.has(href)) return;
      seen.add(href);
      result.push({ href, label, group, keywords: keywordsForHref(href) });
    };

    if (isPortalRole) {
      portalNav.forEach((item) => add(item.href, item.label, "Portal", item.module));
      return result;
    }

    visibleAdminGroups.forEach((group) => {
      (group.searchItems ?? group.items).forEach((item) => add(item.href, item.label, group.label, item.module));
    });
    Object.entries(pageTitles).forEach(([href, label]) => {
      if (href.startsWith("/portal")) return;
      add(href, label, "All pages", moduleForPath(href));
    });
    return result;
  }, [role, rolePermissions, isPortalRole, portalConfig, visibleAdminGroups]);
  const currentModule = moduleForPath(pathname);
  const featureDisabled =
    !sessionLoading &&
    !signingOut &&
    !(isPortalRole ? isPortalPathEnabled(pathname, portalConfig) : isAdminHrefEnabled(pathname, portalConfig));
  // Denied if EITHER the module RBAC matrix OR the central route table blocks the
  // current path. The route table covers the sensitive sub-areas (finance,
  // settings, users, roles) that the coarse module check alone would let through.
  const routeDenied =
    !sessionLoading &&
    !signingOut &&
    ((Boolean(currentModule) && (!role || !canAccessModuleFromList(role, rolePermissions, currentModule!))) ||
      !isRoleAllowedForPath(pathname, role, rolePermissions, currentModule));
  const roleLabel = role ? ROLE_LABELS[role] : "Loading...";
  const navWide = !mainNavCollapsed && !sidebarCompact;
  const canSearchStudents = !isPortalRole && sessionValue.hasPermission("students.view");
  const notificationLabel =
    pendingCommunicationRequests > 0
      ? `Communication & notifications, ${pendingCommunicationRequests} pending`
      : "Communication & notifications";

  const toggleMainNav = () => {
    setMobileNavOpen(false);
    setMainNavCollapsed((value) => !value);
  };

  const toggleMaximizeOrFullscreen = async () => {
    if (isDesktop) {
      await toggleDesktopMaximize();
      return;
    }
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Browser fullscreen can be blocked outside user gestures; ignore safely
    }
  };

  const handleMinimizeAction = async () => {
    setProfileMenuOpen(false);
    if (isDesktop) {
      await minimizeDesktopWindow();
      return;
    }
    window.dispatchEvent(new Event(ZEN_MODE_EVENT));
  };

  const handleAutoFitToggle = () => {
    setAutoFitScreen((prev) => {
      const next = !prev;
      if (next && typeof window !== "undefined" && window.innerWidth >= 768 && window.innerWidth < 1200) {
        setSidebarCompact(true);
      } else if (!next) {
        setSidebarCompact(false);
      }
      return next;
    });
  };

  const stepFontScale = (delta: number) => {
    setFontScalePct((prev) => Math.min(130, Math.max(80, prev + delta)));
  };

  const handleSignOut = async () => {
    if (signingOut) return;
    setConfirmingSignOut(false);
    setSigningOut(true);
    try {
      await signOutAndClear();
    } finally {
      router.replace("/login?loggedOut=1");
    }
  };

  const [refreshing, setRefreshing] = useState(false);
  const handleHardRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      // Clear all cached app data so the reload pulls everything fresh.
      await lazyLoad.clearCache();

      // Refresh auth claims so any updated roles/permissions take effect,
      // without forcing the user to sign in again.
      if (auth.currentUser) {
        await refreshClaims(auth.currentUser, true);
      }

      // Best-effort: drop any cached service-worker responses too.
      if (typeof caches !== "undefined") {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
      }
    } catch (error) {
      console.error("Hard refresh cleanup failed:", error);
    } finally {
      // Full reload of the whole app. Firebase auth is persisted, so the
      // session survives and the user stays logged in.
      window.location.reload();
    }
  };

  return (
    <AdminSessionProvider value={sessionValue}>
      <AcademicYearProvider>
        <ActiveSchoolProvider>
    <div
      className={clsx(
        "erp-app bg-background text-foreground md:flex print:block print:bg-white",
        lockOuterPageScroll ? "flex h-dvh flex-col overflow-hidden md:flex-row" : "min-h-screen"
      )}
    >
      <a href="#main-content" className="skip-link">Skip to main content</a>
      <OfflineBanner />
      {/* Mobile backdrop */}
      {mobileNavOpen && (
        <div
          onClick={() => setMobileNavOpen(false)}
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm md:hidden"
          aria-hidden="true"
        />
      )}

      <aside
        className={clsx(
          "max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-50 max-md:overflow-hidden flex w-[272px] max-w-[85vw] flex-col text-white shadow-2xl transition-[transform,visibility,width,opacity] duration-300 ease-out md:sticky md:top-0 md:z-40 md:h-screen md:max-w-none md:shrink-0 md:visible md:translate-x-0 print:hidden",
          isDesktop
            ? "border-r border-slate-800 bg-[linear-gradient(180deg,#0f172a_0%,#020617_100%)] md:shadow-[8px_0_24px_rgba(2,6,23,0.35)]"
            : "bg-[linear-gradient(180deg,#17217f_0%,#11195f_100%)] md:shadow-[12px_0_28px_rgba(18,27,105,0.12)]",
          mainNavCollapsed
            ? "md:w-0 md:overflow-hidden md:border-r-0 md:opacity-0 md:pointer-events-none"
            : navWide
              ? "md:w-[268px] md:overflow-visible"
              : "md:w-[72px] md:overflow-visible",
          mobileNavOpen ? "visible translate-x-0" : "max-md:invisible max-md:-translate-x-full"
        )}
      >
        <div
          className={clsx(
            "flex items-center gap-3 border-b border-white/10 px-4 py-3.5",
            !navWide && "md:justify-center md:px-0 md:py-4"
          )}
        >
          <div className="theme-preserve-light grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-lg bg-white p-1 shadow-lg shadow-black/10">
            <img src="/sri-narayana-high-school-logo.jpg" alt="Sri Narayana High School" className="h-full w-full object-cover" />
          </div>
          <div className={clsx("min-w-0 flex-1", !navWide && "md:hidden")}>
            <p className="truncate font-serif text-base font-bold leading-5 text-white">NarayanaOS</p>
            <p className="mt-0.5 truncate text-[10px] font-bold tracking-[0.08em] text-[#b7c3ff]">
              {isDesktop ? "DESKTOP WORKSTATION" : "SRI NARAYANA HIGH SCHOOL"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close menu"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-[#c5ceff] transition hover:bg-white/10 hover:text-white md:hidden"
          >
            <X size={20} />
          </button>
        </div>

        {!isPortalRole && (
          <div className={clsx("border-b border-white/10 px-3 py-2.5", !navWide && "md:hidden")}>
            <div className="relative">
              <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#9db0ff]" />
              <input
                type="search"
                value={navFilter}
                onChange={(e) => setNavFilter(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setNavFilter("");
                }}
                placeholder="Filter menu…"
                aria-label="Filter navigation menu"
                className="h-8 w-full rounded-lg border border-white/15 bg-white/[0.08] pl-8 pr-7 text-xs font-semibold text-white placeholder:text-[#9db0ff] focus:border-[#f7c948] focus:bg-white/[0.12] focus:outline-none"
              />
              {navFilter && (
                <button
                  type="button"
                  onClick={() => setNavFilter("")}
                  aria-label="Clear menu filter"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#b9c2ee] hover:text-white"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Mobile: full role-filtered navigation */}
        <nav
          id="mobile-navigation"
          ref={mobileNavRef}
          aria-label="Main navigation"
          className="nav-scroll min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain px-3 py-4 md:hidden"
        >
          {isPortalRole ? (
            mainNav.length === 0 ? (
              <p className="px-3 py-4 text-sm font-semibold text-[#b9c2ee]">No modules are assigned to this account.</p>
            ) : (
              mainNav.map((item) => (
                <NavEntry key={item.href} item={item} pathname={pathname} onNavigate={() => setMobileNavOpen(false)} />
              ))
            )
          ) : filteredAdminGroups.length === 0 ? (
            <p className="px-3 py-4 text-sm font-semibold text-[#b9c2ee]">No matching modules.</p>
          ) : (
            filteredAdminGroups.map((group) => (
              <AccordionGroupNav
                key={group.id}
                group={group}
                isGroupActive={group.id === activeNav.groupId}
                activeItemHref={activeNav.itemHref}
                rail={false}
                expanded={expandedGroupIds.includes(group.id)}
                forceExpand={Boolean(navFilter.trim())}
                badge={group.id === "admin" ? pendingApprovals : undefined}
                onToggle={() => toggleGroupExpand(group.id)}
                onNavigate={() => setMobileNavOpen(false)}
              />
            ))
          )}
        </nav>

        {/* Desktop & Web md+ unified accordion sidebar / compact icon rail */}
        <nav aria-label="Module navigation" className="nav-scroll hidden min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain px-2.5 py-3 md:block">
          {isPortalRole ? (
            mainNav.map((item) => (
              <NavEntry key={item.href} item={item} pathname={pathname} rail={!navWide} />
            ))
          ) : filteredAdminGroups.length === 0 ? (
            <p className="px-2 py-4 text-center text-xs font-semibold text-[#b9c2ee]">No matching menu items</p>
          ) : (
            filteredAdminGroups.map((group) => (
              <AccordionGroupNav
                key={group.id}
                group={group}
                isGroupActive={group.id === activeNav.groupId}
                activeItemHref={activeNav.itemHref}
                rail={!navWide}
                expanded={expandedGroupIds.includes(group.id)}
                forceExpand={Boolean(navFilter.trim())}
                badge={group.id === "admin" ? pendingApprovals : undefined}
                onToggle={() => toggleGroupExpand(group.id)}
              />
            ))
          )}
        </nav>
        <div className="hidden items-center justify-between gap-1 border-t border-white/10 p-2 md:flex">
          <button
            type="button"
            onClick={() => setSidebarCompact((v) => !v)}
            aria-label={sidebarCompact ? "Expand sidebar labels" : "Switch to compact icon rail"}
            title={sidebarCompact ? "Expand sidebar labels" : "Switch to compact icon rail"}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg px-2 py-2 text-xs font-bold text-[#c5ceff] transition hover:bg-white/10 hover:text-white"
          >
            {sidebarCompact ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            {navWide && <span>Compact</span>}
          </button>
          <button
            type="button"
            onClick={toggleMainNav}
            aria-label="Collapse main navigation"
            title="Collapse main navigation"
            className="flex flex-1 items-center justify-center gap-2 rounded-lg px-2 py-2 text-xs font-bold text-[#c5ceff] transition hover:bg-white/10 hover:text-white"
          >
            <ChevronLeft size={17} />
            {navWide && <span>Hide</span>}
          </button>
        </div>
      </aside>

      <main
        key={pathname}
        className={clsx(
          "flex min-w-0 flex-1 flex-col print:ml-0 print:block",
          lockOuterPageScroll && "min-h-0 overflow-hidden"
        )}
      >
        {isDesktop && (
          <div className="sticky top-0 z-30 flex h-10 shrink-0 items-center gap-2 border-b border-border bg-muted/95 px-3 text-xs font-bold text-foreground backdrop-blur print:hidden">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void desktopHistoryNav("back")}
                disabled={!windowState.canGoBack}
                title="Back (Alt+Left)"
                className="grid h-7 w-7 place-items-center rounded-md border border-border bg-card text-foreground transition hover:bg-accent disabled:opacity-40"
              >
                <ArrowLeft size={14} />
              </button>
              <button
                type="button"
                onClick={() => void desktopHistoryNav("forward")}
                disabled={!windowState.canGoForward}
                title="Forward (Alt+Right)"
                className="grid h-7 w-7 place-items-center rounded-md border border-border bg-card text-foreground transition hover:bg-accent disabled:opacity-40"
              >
                <ArrowRight size={14} />
              </button>
              <button
                type="button"
                onClick={() => void desktopHistoryNav("reload")}
                title="Reload page"
                className="grid h-7 w-7 place-items-center rounded-md border border-border bg-card text-foreground transition hover:bg-accent"
              >
                <RefreshCw size={13} />
              </button>
            </div>
            <span className="hidden items-center gap-1.5 rounded-md bg-primary/10 px-2 py-1 text-[11px] font-extrabold text-primary sm:inline-flex">
              <Monitor size={12} /> Desktop Workstation
            </span>
            <div className="ml-auto flex items-center gap-1.5">
              {!isPortalRole && (
                <button
                  type="button"
                  onClick={() => void openDesktopMessagingAgent()}
                  title="Open SMS / WhatsApp Messaging Agent (Ctrl+Shift+M)"
                  className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-[11px] font-bold text-foreground transition hover:border-primary/40 hover:text-primary"
                >
                  <Smartphone size={13} /> SMS / WhatsApp Agent
                </button>
              )}
              <button
                type="button"
                onClick={() => void printCurrentPage()}
                title="Print current screen"
                className="hidden h-7 items-center gap-1 rounded-md border border-border bg-card px-2 text-[11px] font-bold text-foreground transition hover:bg-accent sm:inline-flex"
              >
                <Printer size={13} /> Print
              </button>
              <button
                type="button"
                onClick={() => void savePagePdf()}
                title="Save screen as PDF"
                className="hidden h-7 items-center gap-1 rounded-md border border-border bg-card px-2 text-[11px] font-bold text-foreground transition hover:bg-accent md:inline-flex"
              >
                <FileDown size={13} /> PDF
              </button>
              <span className="mx-1 h-4 w-px bg-border" />
              <button
                type="button"
                onClick={() => void minimizeDesktopWindow()}
                title="Minimize window"
                aria-label="Minimize window"
                className="grid h-7 w-7 place-items-center rounded-md border border-border bg-card text-muted-foreground transition hover:bg-accent hover:text-foreground"
              >
                <Minus size={14} />
              </button>
              <button
                type="button"
                onClick={() => void toggleDesktopMaximize()}
                title={windowState.isMaximized ? "Restore window (Alt+Enter)" : "Maximize window (Alt+Enter)"}
                aria-label={windowState.isMaximized ? "Restore window" : "Maximize window"}
                className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-card px-2 text-[11px] font-bold text-foreground transition hover:border-primary/40 hover:bg-accent"
              >
                {windowState.isMaximized ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                <span className="hidden lg:inline">{windowState.isMaximized ? "Restore" : "Maximize"}</span>
              </button>
              <button
                type="button"
                onClick={() => void toggleDesktopFullscreen()}
                title="Toggle Fullscreen (F11)"
                className="hidden h-7 items-center rounded-md border border-border bg-card px-2 text-[11px] font-bold text-muted-foreground transition hover:bg-accent hover:text-foreground xl:inline-flex"
              >
                {windowState.isFullScreen ? "Exit F11" : "F11"}
              </button>
            </div>
          </div>
        )}
        <header
          className={clsx(
            "sticky z-20 flex shrink-0 items-center gap-2 border-b border-border bg-card/90 px-3 shadow-sm backdrop-blur md:gap-3 md:px-6 print:hidden",
            isDesktop ? "top-10 min-h-[56px] py-2" : "top-0 min-h-[64px] py-2.5 md:min-h-[72px] md:py-3"
          )}
        >
          <button
            ref={mobileMenuButtonRef}
            type="button"
            onClick={() => {
              setMobileNavOpen(true);
            }}
            aria-label="Open menu"
            aria-expanded={mobileNavOpen}
            aria-controls="mobile-navigation"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground transition hover:bg-muted md:hidden"
          >
            <Menu size={20} />
          </button>
          <button
            type="button"
            onClick={toggleMainNav}
            aria-label={mainNavCollapsed ? "Expand main navigation" : "Collapse main navigation"}
            aria-expanded={!mainNavCollapsed}
            title={mainNavCollapsed ? "Expand main navigation" : "Collapse main navigation"}
            className="hidden h-10 w-10 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground transition hover:bg-muted md:grid"
          >
            {mainNavCollapsed ? <ChevronRight size={19} /> : <ChevronLeft size={19} />}
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-extrabold tracking-tight text-foreground md:text-xl">
              {pathname === "/admin/dashboard" ? greetingForHour(now?.getHours()) : title}
            </h1>
            <p className="truncate text-xs font-medium text-muted-foreground"><HeaderDateLabel now={now} /></p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 md:gap-2">
            {portalConfig.modules.multiSchool && <ActiveSchoolBadge />}
            <AcademicYearBadge />
            <LiveClock className="hidden xl:inline-flex" />
            <DarkModeToggle />
            {role && canAccessModuleFromList(role, rolePermissions, "communication") && (
              <Link
                href="/admin/notifications"
                aria-label={notificationLabel}
                title={pendingCommunicationRequests > 0 ? `${pendingCommunicationRequests} pending request${pendingCommunicationRequests === 1 ? "" : "s"}` : "No pending requests"}
                className="relative grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground transition hover:bg-muted"
              >
                <BellRing size={18} />
                {pendingCommunicationRequests > 0 && (
                  <span className="absolute right-2.5 top-2.5 h-1.5 w-1.5 rounded-full bg-destructive ring-2 ring-card" />
                )}
              </Link>
            )}
            <button
              type="button"
              onClick={handleHardRefresh}
              disabled={refreshing}
              aria-label="Hard refresh app data"
              title="Hard refresh (clears cache & reloads the whole app)"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60"
            >
              <RefreshCw size={18} className={clsx(refreshing && "animate-spin")} />
            </button>
            <KeyboardShortcuts
              items={shortcutItems}
              variant="bar"
              wide={isDesktop}
              canSearchStudents={canSearchStudents}
            />
            <div ref={profileMenuRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((open) => !open)}
                aria-haspopup="menu"
                aria-expanded={profileMenuOpen}
                aria-label="Open profile menu"
                className="flex h-10 items-center gap-2 rounded-xl border border-border bg-card px-1.5 text-left shadow-sm transition hover:border-primary/30 md:pl-2"
              >
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-primary text-xs font-extrabold text-primary-foreground">
                  {profile ? initialsOf(profile.name) : "··"}
                </span>
                <span className="hidden min-w-0 2xl:block">
                  <span className="block max-w-[128px] truncate text-[12px] font-extrabold leading-4 text-foreground">{profile?.name ?? "User"}</span>
                  <span className="block text-[10px] font-semibold leading-3 text-muted-foreground">{roleLabel}</span>
                </span>
                <ChevronDown size={15} className={clsx("shrink-0 text-muted-foreground transition", profileMenuOpen && "rotate-180")} />
              </button>
              {profileMenuOpen && (
                <div role="menu" className="absolute right-0 top-[calc(100%+8px)] z-[70] w-72 overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-2xl">
                  <div className="border-b border-border px-4 py-3">
                    <p className="truncate text-sm font-extrabold text-foreground">{profile?.name ?? "User"}</p>
                    <p className="truncate text-xs font-medium text-muted-foreground">{profile?.email ?? roleLabel}</p>
                  </div>
                  <div className="p-1.5">
                    <Link
                      href="/admin/profile"
                      role="menuitem"
                      onClick={() => setProfileMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-semibold text-foreground transition hover:bg-muted"
                    >
                      <UserCircle size={17} /> My Profile
                    </Link>
                    {role && canAccessModuleFromList(role, rolePermissions, "settings") && isRoleAllowedForPath("/admin/settings", role) && (
                      <Link
                        href="/admin/settings"
                        role="menuitem"
                        onClick={() => setProfileMenuOpen(false)}
                        className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-semibold text-foreground transition hover:bg-muted"
                      >
                        <Settings size={17} /> Preferences
                      </Link>
                    )}
                  </div>
                  <div className="space-y-2.5 border-t border-border bg-muted/35 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">Display &amp; Window</span>
                      {autoFitScreen && (
                        <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-extrabold text-primary">
                          Auto-Fit On
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => void toggleMaximizeOrFullscreen()}
                        title={isDesktop ? (windowState.isMaximized ? "Restore Window" : "Maximize Window") : (isWebFullscreen ? "Exit Fullscreen" : "Maximize Screen")}
                        className="flex items-center justify-center gap-1 rounded-lg border border-border bg-card px-2 py-1.5 text-[11px] font-bold text-foreground transition hover:border-primary/40 hover:bg-muted"
                      >
                        {(isDesktop ? windowState.isMaximized : isWebFullscreen) ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                        <span>{(isDesktop ? windowState.isMaximized : isWebFullscreen) ? "Restore" : "Max"}</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => void handleMinimizeAction()}
                        title={isDesktop ? "Minimize Window" : "Toggle Focus Mode (Hide Sidebar)"}
                        className="flex items-center justify-center gap-1 rounded-lg border border-border bg-card px-2 py-1.5 text-[11px] font-bold text-foreground transition hover:border-primary/40 hover:bg-muted"
                      >
                        <Minus size={13} />
                        <span>{isDesktop ? "Min" : "Focus"}</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={handleAutoFitToggle}
                        aria-pressed={autoFitScreen}
                        title="Automatically scale typography and navigation to fit the current window"
                        className={clsx(
                          "flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-bold transition",
                          autoFitScreen
                            ? "border-primary bg-primary text-primary-foreground shadow-sm"
                            : "border-border bg-card text-foreground hover:border-primary/40 hover:bg-muted"
                        )}
                      >
                        <Monitor size={13} />
                        <span>Auto-Fit</span>
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5">
                      <span className="text-[11px] font-bold text-muted-foreground">Font Size</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => stepFontScale(-5)}
                          disabled={fontScalePct <= 80}
                          aria-label="Decrease font size"
                          title="Decrease font size"
                          className="grid h-6 w-7 place-items-center rounded-md border border-border bg-muted/60 text-xs font-extrabold text-foreground transition hover:bg-muted disabled:opacity-40"
                        >
                          A-
                        </button>
                        <button
                          type="button"
                          onClick={() => setFontScalePct(100)}
                          title="Reset font size to 100%"
                          className="min-w-[44px] rounded-md px-1.5 py-0.5 text-center text-[11px] font-extrabold text-foreground hover:bg-muted"
                        >
                          {fontScalePct}%
                        </button>
                        <button
                          type="button"
                          onClick={() => stepFontScale(5)}
                          disabled={fontScalePct >= 130}
                          aria-label="Increase font size"
                          title="Increase font size"
                          className="grid h-6 w-7 place-items-center rounded-md border border-border bg-muted/60 text-xs font-extrabold text-foreground transition hover:bg-muted disabled:opacity-40"
                        >
                          A+
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="border-t border-border p-1.5">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        setConfirmingSignOut(true);
                      }}
                      disabled={signingOut}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-semibold text-destructive transition hover:bg-destructive/10 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <LogOut size={17} /> Sign out
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>
        <HeaderContentFrame pathname={pathname} contentRef={contentRef} lockOuterScroll={lockOuterPageScroll}>
          <ErrorBoundary resetKey={pathname}>
            {sessionLoading || signingOut ? <AppLoader message={signingOut ? "Signing out…" : "Preparing your workspace…"} /> : featureDisabled ? <AccessDeniedState module={currentModule} disabledByAdmin homeHref={isPortalRole ? "/portal" : role === "accountant" ? "/admin/finance" : "/admin/dashboard"} /> : routeDenied ? <AccessDeniedState module={currentModule} homeHref={isPortalRole ? "/portal" : role === "accountant" ? "/admin/finance" : "/admin/dashboard"} /> : <>{children}</>}
          </ErrorBoundary>
          {isPortalRole && !sessionLoading && !signingOut && !lockOuterPageScroll && (
            <footer className="mt-6 border-t border-border bg-card/60 px-4 py-6 text-center md:px-7">
              <p className="text-sm font-extrabold tracking-tight text-foreground">{SCHOOL_CONTACT.name}</p>
              <div className="mt-2 flex flex-col items-center justify-center gap-1.5 text-xs font-medium text-muted-foreground sm:flex-row sm:gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <Phone size={13} className="text-primary" /> {SCHOOL_CONTACT.phone}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MapPin size={13} className="text-primary" /> {SCHOOL_CONTACT.address}
                </span>
              </div>
              <p className="mt-3 text-xs font-medium text-muted-foreground">© 2026 Sri Narayana High School · Powered by NarayanaOS</p>
            </footer>
          )}
          {!isPortalRole && !sessionLoading && !signingOut && !lockOuterPageScroll && (
            <footer className="mt-6 border-t border-border px-4 py-4 text-center md:px-7 print:hidden">
              {isDesktop ? (
                <p className="mb-1.5 text-[11px] font-bold text-muted-foreground">
                  Desktop Workstation · <kbd className="shortcut-key">Ctrl+K</kbd> Search · <kbd className="shortcut-key">G</kbd> Jump · <kbd className="shortcut-key">N</kbd> New · <kbd className="shortcut-key">Ctrl+S</kbd> Save · <kbd className="shortcut-key">J/K</kbd> Rows · <kbd className="shortcut-key">Z</kbd> Focus · <kbd className="shortcut-key">?</kbd> Keys
                </p>
              ) : (
                <p className="mb-1.5 text-[11px] font-bold text-muted-foreground">
                  Keyboard Mode · <kbd className="shortcut-key">Ctrl+K</kbd> Search · <kbd className="shortcut-key">G</kbd> Jump · <kbd className="shortcut-key">N</kbd> New · <kbd className="shortcut-key">Ctrl+S</kbd> Save · <kbd className="shortcut-key">J/K</kbd> Rows · <kbd className="shortcut-key">Z</kbd> Focus · <kbd className="shortcut-key">?</kbd> Keys
                </p>
              )}
              <p className="text-xs font-medium text-muted-foreground">© 2026 Sri Narayana High School · Powered by NarayanaOS</p>
            </footer>
          )}
        </HeaderContentFrame>
      </main>

      {/* Mobile bottom tab bar — quick access to the essentials */}
      <nav aria-label="Quick navigation" className="fixed inset-x-0 bottom-0 z-30 flex items-stretch border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden print:hidden">
        {bottomTabs.map((item) => {
          const Icon = item.icon ?? FallbackIcon;
          if (item.action === "more") {
            return (
              <button
                key="more"
                type="button"
                onClick={() => {
                  setMobileNavOpen(true);
                }}
                aria-label="Open all modules"
                aria-expanded={mobileNavOpen}
                className={clsx(
                  "flex flex-1 flex-col items-center justify-center gap-1 py-2 text-[10px] font-bold transition",
                  mobileNavOpen ? "text-primary" : "text-muted-foreground"
                )}
              >
                <Icon size={21} strokeWidth={mobileNavOpen ? 2.6 : 2.1} />
                <span className="leading-none">{item.short}</span>
              </button>
            );
          }
          const active =
            pathname === item.href ||
            (item.href !== "/portal" && item.href !== "/admin/dashboard" && pathname.startsWith(`${item.href}/`));
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={clsx(
                "flex flex-1 flex-col items-center justify-center gap-1 py-2 text-[10px] font-bold transition",
                active ? "text-primary" : "text-muted-foreground"
              )}
            >
              <Icon size={21} strokeWidth={active ? 2.6 : 2.1} />
              <span className="leading-none">{item.short}</span>
            </Link>
          );
        })}
      </nav>
    </div>
      <FloatingCalculator role={role} visible={FINANCE_CALC_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))} />
      <ModuleKeyboardController
        surface={isPortalRole ? "portal" : "admin"}
        isTargetAllowed={(href) => shortcutItems.some((item) => item.href === href)}
      />
      <LogoutConfirmDialog
        open={confirmingSignOut}
        busy={signingOut}
        onCancel={() => setConfirmingSignOut(false)}
        onConfirm={() => void handleSignOut()}
      />
        </ActiveSchoolProvider>
      </AcademicYearProvider>
    </AdminSessionProvider>
  );
}
