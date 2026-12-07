export type PortalConfig = {
  portals: {
    parentPortal: boolean;
    teacherPortal: boolean;
    driverPortal: boolean;
  };
  parentTabs: {
    attendance: boolean;
    homework: boolean;
    fees: boolean;
    exams: boolean;
    onlineExams: boolean;
    notices: boolean;
    calendar: boolean;
    gallery: boolean;
    ptm: boolean;
    transport: boolean;
    downloads: boolean;
    contact: boolean;
  };
  teacherTabs: {
    homework: boolean;
    assignments: boolean;
    attendance: boolean;
    lessonPlans: boolean;
    salary: boolean;
  };
  modules: {
    students: boolean;
    parents: boolean;
    staff: boolean;
    attendance: boolean;
    academics: boolean;
    exams: boolean;
    onlineExams: boolean;
    promotions: boolean;
    fees: boolean;
    feeReminders: boolean;
    payroll: boolean;
    transport: boolean;
    busFinance: boolean;
    communications: boolean;
    library: boolean;
    hostel: boolean;
    inventory: boolean;
    certificates: boolean;
    reports: boolean;
    aiAgent: boolean;
    academicYears: boolean;
    templatesStudio: boolean;
    multiSchool: boolean;
  };
  attendanceSources: {
    esslBiometric: boolean;
    faceAttendance: boolean;
    gpsCheckIn: boolean;
    requireGeofence: boolean;
    requireTimeWindow: boolean;
  };
  payrollPages: {
    salaryGeneration: boolean;
    salaryAdvances: boolean;
    salaryApprovals: boolean;
    salarySlipsPrint: boolean;
  };
};

export const DEFAULT_PORTAL_CONFIG: PortalConfig = {
  portals: {
    parentPortal: true,
    teacherPortal: true,
    driverPortal: true
  },
  parentTabs: {
    attendance: true,
    homework: true,
    fees: true,
    exams: true,
    onlineExams: true,
    notices: true,
    calendar: true,
    gallery: true,
    ptm: true,
    transport: true,
    downloads: true,
    contact: true
  },
  teacherTabs: {
    homework: true,
    assignments: true,
    attendance: true,
    lessonPlans: true,
    salary: true
  },
  modules: {
    students: true,
    parents: true,
    staff: true,
    attendance: true,
    academics: true,
    exams: true,
    onlineExams: true,
    promotions: true,
    fees: true,
    feeReminders: true,
    payroll: true,
    transport: true,
    busFinance: true,
    communications: true,
    library: true,
    hostel: true,
    inventory: true,
    certificates: true,
    reports: true,
    aiAgent: true,
    academicYears: true,
    templatesStudio: true,
    multiSchool: false
  },
  attendanceSources: {
    esslBiometric: true,
    faceAttendance: false,
    gpsCheckIn: true,
    requireGeofence: false,
    requireTimeWindow: true
  },
  payrollPages: {
    salaryGeneration: true,
    salaryAdvances: true,
    salaryApprovals: true,
    salarySlipsPrint: true
  }
};

function mergeBoolGroup<T extends Record<string, boolean>>(defaults: T, incoming: unknown): T {
  const source = incoming && typeof incoming === "object" ? (incoming as Record<string, unknown>) : {};
  const result = { ...defaults };
  for (const key of Object.keys(defaults) as Array<keyof T>) {
    if (typeof source[key as string] === "boolean") {
      result[key] = source[key as string] as T[keyof T];
    }
  }
  return result;
}

export function normalizePortalConfig(raw: unknown): PortalConfig {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    portals: mergeBoolGroup(DEFAULT_PORTAL_CONFIG.portals, source.portals),
    parentTabs: mergeBoolGroup(DEFAULT_PORTAL_CONFIG.parentTabs, source.parentTabs),
    teacherTabs: mergeBoolGroup(DEFAULT_PORTAL_CONFIG.teacherTabs, source.teacherTabs),
    modules: mergeBoolGroup(DEFAULT_PORTAL_CONFIG.modules, source.modules),
    attendanceSources: mergeBoolGroup(DEFAULT_PORTAL_CONFIG.attendanceSources, source.attendanceSources),
    payrollPages: mergeBoolGroup(DEFAULT_PORTAL_CONFIG.payrollPages, source.payrollPages)
  };
}

const PARENT_PREFIX_TO_KEY: Array<{ prefix: string; key: keyof PortalConfig["parentTabs"] }> = [
  { prefix: "/portal/attendance", key: "attendance" },
  { prefix: "/portal/homework", key: "homework" },
  { prefix: "/portal/fees", key: "fees" },
  { prefix: "/portal/payments", key: "fees" },
  { prefix: "/portal/exams", key: "exams" },
  { prefix: "/portal/online-exams", key: "onlineExams" },
  { prefix: "/portal/notices", key: "notices" },
  { prefix: "/portal/calendar", key: "calendar" },
  { prefix: "/portal/gallery", key: "gallery" },
  { prefix: "/portal/ptm", key: "ptm" },
  { prefix: "/portal/transport", key: "transport" },
  { prefix: "/portal/downloads", key: "downloads" },
  { prefix: "/portal/contact", key: "contact" }
];

const TEACHER_PREFIX_TO_KEY: Array<{ prefix: string; key: keyof PortalConfig["teacherTabs"] }> = [
  { prefix: "/teacher/homework", key: "homework" },
  { prefix: "/teacher/assignments", key: "assignments" },
  { prefix: "/teacher/attendance", key: "attendance" },
  { prefix: "/teacher/lesson-plans", key: "lessonPlans" },
  { prefix: "/teacher/salary", key: "salary" }
];

// Ordered longest/most-specific prefix first so sub-modules (e.g. bus-finance,
// online-exams, academic-years, fee-reminders) override broader parent prefixes.
const ADMIN_PREFIX_TO_MODULE: Array<{ prefix: string; key: keyof PortalConfig["modules"] }> = [
  { prefix: "/admin/schools", key: "multiSchool" },
  { prefix: "/admin/branches", key: "multiSchool" },
  { prefix: "/admin/finance/branch-accounts", key: "multiSchool" },
  { prefix: "/admin/masters/subscription-plans", key: "multiSchool" },
  { prefix: "/admin/masters/staff-loans", key: "payroll" },
  { prefix: "/admin/masters/appraisals", key: "payroll" },
  { prefix: "/admin/masters/salary-templates", key: "payroll" },
  { prefix: "/admin/masters/appraisal-criteria", key: "payroll" },
  { prefix: "/admin/masters/departments", key: "staff" },
  { prefix: "/admin/masters/designations", key: "staff" },
  { prefix: "/admin/masters/leave-types", key: "staff" },
  { prefix: "/admin/templates", key: "templatesStudio" },
  { prefix: "/admin/transport/bus-finance", key: "busFinance" },
  { prefix: "/admin/transport", key: "transport" },
  { prefix: "/admin/settings/academic-years", key: "academicYears" },
  { prefix: "/admin/academic-years", key: "academicYears" },
  { prefix: "/admin/fee-reminders", key: "feeReminders" },
  { prefix: "/admin/fee-structures", key: "fees" },
  { prefix: "/admin/fee-concessions", key: "fees" },
  { prefix: "/admin/fee-fine-rules", key: "fees" },
  { prefix: "/admin/fee-challans", key: "fees" },
  { prefix: "/admin/fee-reports", key: "fees" },
  { prefix: "/admin/finance", key: "fees" },
  { prefix: "/admin/payments", key: "fees" },
  { prefix: "/admin/salary", key: "payroll" },
  { prefix: "/admin/online-exams", key: "onlineExams" },
  { prefix: "/admin/exams", key: "exams" },
  { prefix: "/admin/report-cards", key: "exams" },
  { prefix: "/admin/homework", key: "exams" },
  { prefix: "/admin/academics", key: "academics" },
  { prefix: "/admin/timetable", key: "academics" },
  { prefix: "/admin/calendar", key: "academics" },
  { prefix: "/admin/holidays", key: "academics" },
  { prefix: "/admin/promotions", key: "promotions" },
  { prefix: "/admin/students", key: "students" },
  { prefix: "/admin/student-records", key: "students" },
  { prefix: "/admin/student-attendance", key: "students" },
  { prefix: "/admin/admission-form", key: "students" },
  { prefix: "/admin/id-cards", key: "students" },
  { prefix: "/admin/parents", key: "parents" },
  { prefix: "/admin/teachers", key: "staff" },
  { prefix: "/admin/attendance", key: "attendance" },
  { prefix: "/admin/my-attendance", key: "attendance" },
  { prefix: "/admin/biometric", key: "attendance" },
  { prefix: "/admin/face-attendance", key: "attendance" },
  { prefix: "/admin/communications", key: "communications" },
  { prefix: "/admin/notices", key: "communications" },
  { prefix: "/admin/messages", key: "communications" },
  { prefix: "/admin/notifications", key: "communications" },
  { prefix: "/admin/library", key: "library" },
  { prefix: "/admin/hostel", key: "hostel" },
  { prefix: "/admin/inventory", key: "inventory" },
  { prefix: "/admin/certificates", key: "certificates" },
  { prefix: "/admin/reports", key: "reports" },
  { prefix: "/admin/ai-agent", key: "aiAgent" }
];

function matchPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function isPortalPathEnabled(pathname: string, config: PortalConfig): boolean {
  if (matchPrefix(pathname, "/portal")) {
    if (!config.portals.parentPortal) return false;
    const tab = PARENT_PREFIX_TO_KEY.find((entry) => matchPrefix(pathname, entry.prefix));
    if (tab && !config.parentTabs[tab.key]) return false;
    return true;
  }

  if (matchPrefix(pathname, "/teacher")) {
    if (!config.portals.teacherPortal) return false;
    const tab = TEACHER_PREFIX_TO_KEY.find((entry) => matchPrefix(pathname, entry.prefix));
    if (tab && !config.teacherTabs[tab.key]) return false;
    return true;
  }

  return true;
}

export function isAdminHrefEnabled(href: string, config: PortalConfig): boolean {
  const mod = ADMIN_PREFIX_TO_MODULE.find((entry) => matchPrefix(href, entry.prefix));
  if (!mod) return true;
  return config.modules[mod.key];
}
