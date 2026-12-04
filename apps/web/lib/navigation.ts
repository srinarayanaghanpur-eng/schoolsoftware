import {
  BarChart3,
  Bell,
  BookOpen,
  BookOpenCheck,
  Brain,
  Building2,
  Bus,
  CalendarCheck,
  CalendarDays,
  CalendarRange,
  ClipboardCheck,
  FileStack,
  FileText,
  Fuel,
  Gauge,
  GraduationCap,
  Hotel,
  IdCard,
  IndianRupee,
  Layers,
  LayoutDashboard,
  Library,
  MapPin,
  Megaphone,
  MessageSquare,
  Navigation,
  NotebookPen,
  Package,
  ReceiptIndianRupee,
  RefreshCw,
  ScrollText,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  User,
  UserCircle,
  UserCog,
  Users,
  Wallet,
  Wrench,
  Zap
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Module } from "@sri-narayana/shared";
import { FINANCE_MODULE_DIRECTORY } from "./financeModules";

export type NavigationItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  module?: Module;
  activePrefixes?: string[];
};

export type NavigationGroup = {
  id: string;
  label: string;
  eyebrow: string;
  href: string;
  module: Module;
  icon: LucideIcon;
  activePrefixes: string[];
  matchPrefixes: string[];
  items: NavigationItem[];
  searchItems?: NavigationItem[];
};

const setupMasterSearchItems: NavigationItem[] = [
  { href: "/admin/masters/exam-types", label: "Exam Types", icon: BookOpenCheck, module: "exams" },
  { href: "/admin/masters/grades", label: "Grade Scales", icon: GraduationCap, module: "exams" },
  { href: "/admin/masters/cocurricular-areas", label: "Cocurricular Areas", icon: BookOpen, module: "exams" },
  { href: "/admin/masters/assessment-types", label: "Assessment Types", icon: BarChart3, module: "exams" },
  { href: "/admin/masters/assessments", label: "Assessments", icon: BookOpenCheck, module: "exams" },
  { href: "/admin/masters/exam-schedules", label: "Exam Datesheet", icon: CalendarDays, module: "exams" },
  { href: "/admin/masters/exam-remarks", label: "Exam Remarks", icon: FileText, module: "exams" },
  { href: "/admin/masters/lesson-plans", label: "Lesson Plans", icon: NotebookPen, module: "academics" },
  { href: "/admin/masters/buildings", label: "Buildings & Blocks", icon: Building2, module: "academics" },
  { href: "/admin/masters/classrooms", label: "Classrooms", icon: Building2, module: "academics" },
  { href: "/admin/masters/salary-templates", label: "Salary Templates", icon: Wallet, module: "payroll" },
  { href: "/admin/masters/appraisal-criteria", label: "Appraisal Criteria", icon: Gauge, module: "payroll" },
  { href: "/admin/masters/fee-types", label: "Fee Types", icon: IndianRupee, module: "fees" },
  { href: "/admin/masters/fee-groups", label: "Fee Groups", icon: Layers, module: "fees" },
  { href: "/admin/masters/income-heads", label: "Income Heads", icon: ReceiptIndianRupee, module: "fees" },
  { href: "/admin/masters/expense-heads", label: "Expense Heads", icon: Wallet, module: "fees" },
  { href: "/admin/masters/student-houses", label: "Student Houses", icon: Users, module: "students" },
  { href: "/admin/masters/student-categories", label: "Student Categories", icon: UserCircle, module: "students" },
  { href: "/admin/masters/id-card-designs", label: "ID Card Designs", icon: FileText, module: "students" },
  { href: "/admin/masters/qr-sessions", label: "QR Sessions", icon: ClipboardCheck, module: "attendance" },
  { href: "/admin/masters/survey-templates", label: "Survey Templates", icon: MessageSquare, module: "communication" },
  { href: "/admin/masters/surveys", label: "Surveys", icon: MessageSquare, module: "communication" },
  { href: "/admin/masters/gallery-albums", label: "Photo Gallery", icon: Megaphone, module: "communication" },
  { href: "/admin/masters/ptm-meetings", label: "PTM Meetings", icon: CalendarDays, module: "communication" },
  { href: "/admin/masters/ptm-records", label: "PTM Notes", icon: FileText, module: "communication" },
  { href: "/admin/masters/compliance-packs", label: "Compliance Packs", icon: ShieldCheck, module: "settings" },
  { href: "/admin/masters/compliance-items", label: "Compliance Checklist", icon: ShieldCheck, module: "settings" },
  { href: "/admin/masters/custom-fields", label: "Custom Fields", icon: Settings, module: "settings" },
  { href: "/admin/masters/payment-gateways", label: "Payment Gateways", icon: IndianRupee, module: "settings" },
  { href: "/admin/masters/subscription-plans", label: "Subscription Plans", icon: ReceiptIndianRupee, module: "settings" }
];

const adminSettingsItems: NavigationItem[] = [
  {
    href: "/admin/settings",
    label: "Settings Manager",
    icon: Settings,
    module: "settings",
    activePrefixes: ["/admin/ai-agent/settings", "/admin/ai-agent/logs", "/admin/ai-agent/quota"]
  },
  { href: "/admin/users", label: "Users & Permission Matrix", icon: UserCog, module: "users" },
  { href: "/admin/approvals", label: "Approvals", icon: ShieldCheck, module: "settings" },
  { href: "/admin/recycle-bin", label: "Recycle Bin & Undo", icon: RefreshCw, module: "settings" },
  { href: "/admin/settings/academic-years", label: "Academic Years", icon: CalendarRange, module: "academic_years" },
  { href: "/admin/templates", label: "Templates & Uploads", icon: FileStack, module: "settings" },
  { href: "/admin/portal", label: "Portal & Module Switches", icon: ShieldCheck, module: "settings" },
  { href: "/admin/schools", label: "Multi-School Manager", icon: Building2, module: "settings" },
  { href: "/admin/branches", label: "Branches", icon: Building2, module: "settings" },
  { href: "/admin/masters", label: "Setup & Masters", icon: Layers, module: "settings" },
  { href: "/admin/settings/activity-logs", label: "Activity Log", icon: ScrollText, module: "settings" }
];

export const adminNavigationGroups: NavigationGroup[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    eyebrow: "Overview",
    href: "/admin/dashboard",
    module: "dashboard",
    icon: LayoutDashboard,
    activePrefixes: ["/admin/dashboard", "/admin/explore"],
    matchPrefixes: ["/admin/dashboard", "/admin/explore"],
    items: [
      { href: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard, module: "dashboard" },
      { href: "/admin/explore", label: "ERP Navigator", icon: Layers, module: "dashboard" }
    ]
  },
  {
    id: "students",
    label: "Students",
    eyebrow: "Admissions & Records",
    href: "/admin/students",
    module: "students",
    icon: Users,
    activePrefixes: [
      "/admin/students",
      "/admin/student",
      "/admin/leads",
      "/admin/front-office",
      "/admin/student-attendance",
      "/admin/student-records",
      "/admin/parents",
      "/admin/admission-form",
      "/admin/id-cards",
      "/admin/certificates"
    ],
    matchPrefixes: [
      "/admin/students",
      "/admin/student",
      "/admin/leads",
      "/admin/front-office",
      "/admin/student-attendance",
      "/admin/student-records",
      "/admin/parents",
      "/admin/admission-form",
      "/admin/id-cards",
      "/admin/certificates"
    ],
    items: [
      { href: "/admin/students", label: "All Classes & Admissions", icon: Users, module: "students" },
      { href: "/admin/leads", label: "Admission Leads CRM", icon: UserCircle, module: "students" },
      { href: "/admin/front-office/gate-passes", label: "Gate Pass Desk", icon: ShieldCheck, module: "students" },
      { href: "/admin/student-attendance", label: "Student Attendance", icon: ClipboardCheck, module: "students" },
      { href: "/admin/student-records", label: "Behavior / Health / TC", icon: ShieldAlert, module: "students" },
      { href: "/admin/parents", label: "Parents Directory", icon: UserCircle, module: "parents" },
      { href: "/admin/id-cards", label: "ID Cards", icon: IdCard, module: "students" },
      { href: "/admin/certificates", label: "Certificates", icon: FileText, module: "certificates" }
    ]
  },
  {
    id: "academics",
    label: "Academics",
    eyebrow: "Learning & Exams",
    href: "/admin/academics",
    module: "academics",
    icon: BookOpen,
    activePrefixes: [
      "/admin/academics",
      "/admin/timetable",
      "/admin/homework",
      "/admin/exams",
      "/admin/report-cards",
      "/admin/online-exams",
      "/admin/promotions",
      "/admin/holidays"
    ],
    matchPrefixes: [
      "/admin/academics",
      "/admin/timetable",
      "/admin/homework",
      "/admin/exams",
      "/admin/report-cards",
      "/admin/online-exams",
      "/admin/promotions",
      "/admin/holidays"
    ],
    items: [
      { href: "/admin/academics", label: "Subjects & Overview", icon: BookOpen, module: "academics" },
      { href: "/admin/academics/assignments", label: "Subject Assignments", icon: Users, module: "academics" },
      { href: "/admin/timetable", label: "Class Timetable", icon: CalendarDays, module: "academics" },
      { href: "/admin/homework", label: "Homework", icon: NotebookPen, module: "exams" },
      { href: "/admin/exams", label: "Exams & Marks", icon: BookOpenCheck, module: "exams" },
      { href: "/admin/report-cards", label: "Report Cards", icon: ScrollText, module: "exams" },
      { href: "/admin/online-exams", label: "Online Exams", icon: FileText, module: "exams" },
      { href: "/admin/promotions", label: "Promotions", icon: GraduationCap, module: "promotions" },
      { href: "/admin/holidays", label: "Holidays", icon: CalendarDays, module: "academics" }
    ]
  },
  {
    id: "staff",
    label: "Staff & Payroll",
    eyebrow: "HR & Attendance",
    href: "/admin/staff",
    module: "staff",
    icon: UserCog,
    activePrefixes: [
      "/admin/staff",
      "/admin/teachers",
      "/admin/attendance",
      "/admin/my-attendance",
      "/admin/face-attendance",
      "/admin/biometric",
      "/admin/calendar",
      "/admin/salary"
    ],
    matchPrefixes: [
      "/admin/staff",
      "/admin/teachers",
      "/admin/attendance",
      "/admin/my-attendance",
      "/admin/face-attendance",
      "/admin/biometric",
      "/admin/calendar",
      "/admin/salary",
      "/admin/masters/departments",
      "/admin/masters/designations",
      "/admin/masters/leave-types",
      "/admin/masters/staff-loans",
      "/admin/masters/appraisals"
    ],
    items: [
      { href: "/admin/staff", label: "Staff Directory", icon: Users, module: "staff" },
      { href: "/admin/teachers", label: "Teachers", icon: GraduationCap, module: "staff" },
      { href: "/admin/attendance", label: "Staff Attendance", icon: ClipboardCheck, module: "attendance" },
      { href: "/admin/my-attendance", label: "My Attendance", icon: CalendarCheck, module: "attendance" },
      { href: "/admin/face-attendance", label: "Face Attendance", icon: Smartphone, module: "attendance" },
      { href: "/admin/biometric", label: "Biometric Logs & Devices", icon: ShieldCheck, module: "attendance" },
      { href: "/admin/calendar", label: "Attendance Calendar", icon: CalendarRange, module: "academics" },
      { href: "/admin/salary", label: "Salary & Payroll", icon: Wallet, module: "payroll" },
      { href: "/admin/masters/departments", label: "Departments", icon: Building2, module: "staff" },
      { href: "/admin/masters/designations", label: "Designations", icon: UserCog, module: "staff" },
      { href: "/admin/masters/leave-types", label: "Leave Types", icon: CalendarDays, module: "staff" },
      { href: "/admin/masters/staff-loans", label: "Staff Loans", icon: Wallet, module: "payroll" },
      { href: "/admin/masters/appraisals", label: "Staff Appraisals", icon: ClipboardCheck, module: "payroll" }
    ]
  },
  {
    id: "finance",
    label: "Fees & Accounts",
    eyebrow: "Finance",
    href: "/admin/finance",
    module: "fees",
    icon: IndianRupee,
    activePrefixes: [
      "/admin/finance",
      "/admin/payments",
      "/admin/fee-challans",
      "/admin/fee-concessions",
      "/admin/fee-reminders",
      "/admin/fee-structures",
      "/admin/fee-fine-rules"
    ],
    matchPrefixes: [
      "/admin/finance",
      "/admin/payments",
      "/admin/fee-challans",
      "/admin/fee-concessions",
      "/admin/fee-reminders",
      "/admin/fee-structures",
      "/admin/fee-fine-rules"
    ],
    items: [
      { href: "/admin/finance", label: "Finance Overview", icon: BarChart3, module: "fees" },
      { href: "/admin/payments", label: "Collect Fee", icon: ReceiptIndianRupee, module: "fees" },
      { href: "/admin/payments/rapid", label: "Rapid Fee POS", icon: Zap, module: "fees" },
      { href: "/admin/finance/dues", label: "Dues & Due Slips", icon: FileStack, module: "fees" },
      { href: "/admin/fee-challans", label: "Challans", icon: ReceiptIndianRupee, module: "fees" },
      { href: "/admin/finance/invoices", label: "Invoices", icon: FileText, module: "fees" },
      { href: "/admin/fee-concessions", label: "Concessions", icon: ShieldCheck, module: "fees" },
      { href: "/admin/fee-reminders", label: "Auto Reminders (Rules)", icon: Bell, module: "fee_reminders" },
      { href: "/admin/finance/reminders", label: "Manual Due Reminders", icon: MessageSquare, module: "fees" },
      { href: "/admin/finance/expenses", label: "Expenses", icon: Wallet, module: "fees" },
      { href: "/admin/finance/banking", label: "Bank Book & Accounts", icon: Building2, module: "fees" },
      { href: "/admin/fee-structures", label: "Fee Structures", icon: Layers, module: "fees" },
      { href: "/admin/fee-fine-rules", label: "Fine Rules", icon: ShieldAlert, module: "fees" },
      { href: "/admin/finance/carry-forward", label: "Carry Forward", icon: RefreshCw, module: "fees" },
      { href: "/admin/finance/fee-audit", label: "Fee Integrity Audit", icon: ShieldCheck, module: "fees" },
      { href: "/admin/finance/fee-imports", label: "Fee Import Hub", icon: FileStack, module: "fees" }
    ],
    searchItems: FINANCE_MODULE_DIRECTORY.map((entry) => ({
      href: entry.href,
      label: entry.label,
      icon: IndianRupee,
      module: entry.module
    }))
  },
  {
    id: "transport",
    label: "Transport & Fleet",
    eyebrow: "Buses & Routes",
    href: "/admin/transport",
    module: "transport",
    icon: Bus,
    activePrefixes: ["/admin/transport"],
    matchPrefixes: ["/admin/transport"],
    items: [
      { href: "/admin/transport", label: "Vehicles & Routes", icon: Bus, module: "transport" },
      { href: "/admin/transport/live-map", label: "Live Bus Map", icon: Navigation, module: "transport" },
      { href: "/admin/transport/trips", label: "Driver Trips", icon: MapPin, module: "transport" },
      { href: "/admin/transport/drivers", label: "Drivers", icon: User, module: "transport" },
      { href: "/admin/transport/fuel-logs", label: "Fuel Logs", icon: Fuel, module: "transport" },
      { href: "/admin/transport/daily-km", label: "Daily KM", icon: Gauge, module: "transport" },
      { href: "/admin/transport/maintenance", label: "Maintenance", icon: Wrench, module: "transport" },
      { href: "/admin/transport/insurance", label: "Insurance", icon: ShieldCheck, module: "transport" },
      { href: "/admin/transport/bus-finance", label: "Bus Finance / EMI", icon: Wallet, module: "bus_finance" }
    ]
  },
  {
    id: "communication",
    label: "Communication",
    eyebrow: "Notices & Alerts",
    href: "/admin/notices",
    module: "communication",
    icon: Megaphone,
    activePrefixes: ["/admin/notices", "/admin/messages", "/admin/communications", "/admin/notifications"],
    matchPrefixes: ["/admin/notices", "/admin/messages", "/admin/communications", "/admin/notifications"],
    items: [
      { href: "/admin/notices", label: "Notices & Circulars", icon: Megaphone, module: "communication" },
      { href: "/admin/messages", label: "Parent Messages", icon: MessageSquare, module: "communication" },
      { href: "/admin/communications", label: "Bulk SMS & WhatsApp", icon: Smartphone, module: "communication" },
      { href: "/admin/notifications", label: "Requests & Logs", icon: Bell, module: "communication" }
    ]
  },
  {
    id: "campus",
    label: "Campus Facilities",
    eyebrow: "Assets & Store",
    href: "/admin/library",
    module: "library",
    icon: Package,
    activePrefixes: ["/admin/library", "/admin/hostel", "/admin/inventory"],
    matchPrefixes: ["/admin/library", "/admin/hostel", "/admin/inventory"],
    items: [
      { href: "/admin/library", label: "Library", icon: Library, module: "library" },
      { href: "/admin/hostel", label: "Hostel", icon: Hotel, module: "hostel" },
      { href: "/admin/inventory", label: "Inventory & Store", icon: Package, module: "inventory" }
    ]
  },
  {
    id: "insights",
    label: "Reports & AI",
    eyebrow: "Insights",
    href: "/admin/reports",
    module: "reports",
    icon: BarChart3,
    activePrefixes: ["/admin/reports", "/admin/ai-agent"],
    matchPrefixes: ["/admin/reports", "/admin/ai-agent"],
    items: [
      { href: "/admin/reports", label: "Reports", icon: BarChart3, module: "reports" },
      { href: "/admin/ai-agent", label: "AI Agent", icon: Brain, module: "ai_agent", activePrefixes: ["/admin/ai-agent"] }
    ]
  },
  {
    id: "admin",
    label: "Administration",
    eyebrow: "System & Setup",
    href: "/admin/settings",
    module: "settings",
    icon: Settings,
    activePrefixes: [
      "/admin/settings",
      "/admin/users",
      "/admin/approvals",
      "/admin/recycle-bin",
      "/admin/templates",
      "/admin/portal",
      "/admin/schools",
      "/admin/branches"
    ],
    matchPrefixes: [
      "/admin/settings",
      "/admin/users",
      "/admin/approvals",
      "/admin/recycle-bin",
      "/admin/templates",
      "/admin/portal",
      "/admin/schools",
      "/admin/branches",
      "/admin/masters",
      "/admin/ai-agent/settings",
      "/admin/ai-agent/logs",
      "/admin/ai-agent/quota"
    ],
    items: adminSettingsItems,
    searchItems: [
      ...adminSettingsItems,
      { href: "/admin/settings?tab=ai", label: "AI Settings & Quota", icon: Brain, module: "ai_agent" },
      { href: "/admin/ai-agent/settings", label: "AI Provider & Model", icon: Settings, module: "ai_agent" },
      { href: "/admin/ai-agent/quota", label: "AI Quota & Usage", icon: BarChart3, module: "ai_agent" },
      { href: "/admin/ai-agent/logs", label: "AI Queries & Logs", icon: FileText, module: "ai_agent" },
      ...setupMasterSearchItems
    ]
  }
];

function matchScore(pathname: string, prefix: string): number {
  if (!prefix) return -1;
  if (pathname === prefix) return prefix.length + 1000;
  if (pathname.startsWith(`${prefix}/`)) return prefix.length;
  return -1;
}

/**
 * Resolves the single best-matching navigation group and child item for `pathname`
 * using longest-prefix-wins so sub-routes such as `/admin/masters/staff-loans`
 * never accidentally light up Administration -> Setup & Masters (`/admin/masters`),
 * and `/admin/finance/expenses` never also lights up Finance Overview (`/admin/finance`).
 */
export function resolveActiveNav(
  pathname: string,
  groups: readonly NavigationGroup[]
): { groupId: string; itemHref: string } {
  let bestGroupId = "";
  let bestItemHref = "";
  let bestItemScore = -1;

  for (const group of groups) {
    for (const item of group.items) {
      const prefixes = [item.href, ...(item.activePrefixes ?? [])];
      for (const prefix of prefixes) {
        const score = matchScore(pathname, prefix);
        if (score > bestItemScore) {
          bestItemScore = score;
          bestGroupId = group.id;
          bestItemHref = item.href;
        }
      }
    }
  }

  if (bestItemScore >= 0) {
    return { groupId: bestGroupId, itemHref: bestItemHref };
  }

  let bestGroupScore = -1;
  for (const group of groups) {
    const prefixes = [group.href, ...group.matchPrefixes, ...group.activePrefixes];
    for (const prefix of prefixes) {
      const score = matchScore(pathname, prefix);
      if (score > bestGroupScore) {
        bestGroupScore = score;
        bestGroupId = group.id;
      }
    }
  }

  return { groupId: bestGroupId, itemHref: "" };
}

/**
 * Resolves the top-bar page title for `pathname` using exact match first,
 * then longest matching route prefix across `exactTitles` and navigation items.
 */
export function resolvePageTitle(
  pathname: string,
  exactTitles: Record<string, string>,
  groups: readonly NavigationGroup[]
): string {
  if (exactTitles[pathname]) {
    return exactTitles[pathname];
  }

  let bestTitle = "";
  let bestScore = -1;

  for (const [prefix, label] of Object.entries(exactTitles)) {
    if (prefix === "/portal" || prefix === "/admin") continue;
    const score = matchScore(pathname, prefix);
    if (score > bestScore) {
      bestScore = score;
      bestTitle = label;
    }
  }

  for (const group of groups) {
    const candidates = [...group.items, ...(group.searchItems ?? [])];
    for (const item of candidates) {
      const prefixes = [item.href, ...(item.activePrefixes ?? [])];
      for (const prefix of prefixes) {
        const cleanPrefix = prefix.split("?")[0] ?? prefix;
        const score = matchScore(pathname, cleanPrefix);
        if (score > bestScore) {
          bestScore = score;
          bestTitle = item.label;
        }
      }
    }
  }

  if (bestScore >= 0 && bestTitle) {
    return bestTitle;
  }

  return pathname.startsWith("/portal") ? "Portal" : "Administration";
}
