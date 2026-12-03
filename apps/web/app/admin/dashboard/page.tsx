import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import {
  BellRing,
  BookOpenCheck,
  Brain,
  Bus,
  CalendarDays,
  Circle,
  ClipboardCheck,
  CreditCard,
  FileSpreadsheet,
  GraduationCap,
  Hotel,
  IndianRupee,
  Library,
  Megaphone,
  Package,
  Send,
  Settings,
  ShieldCheck,
  UserCog,
  UserPlus,
  UsersRound,
  Wallet,
  Sparkles
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { AggregateField } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebaseAdmin";
import { getSchoolSettings } from "@/lib/firestoreServer";
import { markSummaryClean } from "@/lib/markSummaryDirty";
import { logFirestoreAggregateRead, logFirestoreRead } from "@/lib/firestoreReadLogger";
import { BACK_OFFICE_ROLES, getServerSessionUser } from "@/lib/serverSession";
import { isAdminHrefEnabled } from "@/lib/portalConfig";
import { getPortalConfigServer } from "@/lib/portalConfigServer";

export const dynamic = "force-dynamic";

const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const quickActions = [
  { href: "/admin/students", label: "Add Student", icon: UserPlus, tone: "bg-[#edf1ff] text-[#2e38a4] dark:bg-indigo-500/15 dark:text-indigo-200" },
  { href: "/admin/attendance", label: "Mark Attendance", icon: ClipboardCheck, tone: "bg-[#fff4df] text-[#c67711] dark:bg-yellow-400/15 dark:text-yellow-300" },
  { href: "/admin/payments", label: "Collect Fee", icon: CreditCard, tone: "bg-[#e9f8f0] text-[#0d8f5b] dark:bg-emerald-500/15 dark:text-emerald-300" },
  { href: "/admin/teachers", label: "Add Staff", icon: GraduationCap, tone: "bg-[#eef6ff] text-[#1967b2] dark:bg-blue-500/15 dark:text-blue-300" },
  { href: "/admin/notices/circulars", label: "New Notice", icon: Megaphone, tone: "bg-[#fff0f2] text-[#d1485c] dark:bg-rose-500/15 dark:text-rose-300" },
  { href: "/admin/exams", label: "Create Exam", icon: BookOpenCheck, tone: "bg-[#f4efff] text-[#7445bd] dark:bg-indigo-500/15 dark:text-indigo-200" },
  { href: "/admin/reports", label: "Generate Report", icon: FileSpreadsheet, tone: "bg-[#eef7f8] text-[#17808a] dark:bg-cyan-500/15 dark:text-cyan-300" },
  { href: "/admin/ai-agent", label: "AI Agent", icon: Brain, tone: "bg-[#f0e7ff] text-[#7c3aed] dark:bg-purple-500/15 dark:text-purple-300" }
];

const moduleShortcuts = [
  { href: "/admin/parents", label: "Parents", icon: UsersRound, tone: "bg-[#edf1ff] text-[#2e38a4] dark:bg-indigo-500/15 dark:text-indigo-200" },
  { href: "/admin/exams", label: "Exams & Marks", icon: BookOpenCheck, tone: "bg-[#f4efff] text-[#7445bd] dark:bg-indigo-500/15 dark:text-indigo-200" },
  { href: "/admin/notices", label: "Communication", icon: Megaphone, tone: "bg-[#fff4df] text-[#c67711] dark:bg-yellow-400/15 dark:text-yellow-300" },
  { href: "/admin/messages", label: "Messages", icon: Send, tone: "bg-[#eef6ff] text-[#1967b2] dark:bg-blue-500/15 dark:text-blue-300" },
  { href: "/admin/promotions", label: "Promotion", icon: GraduationCap, tone: "bg-[#f4efff] text-[#7445bd] dark:bg-indigo-500/15 dark:text-indigo-200" },
  { href: "/admin/users", label: "Users & Roles", icon: UserCog, tone: "bg-[#edf1ff] text-[#2e38a4] dark:bg-indigo-500/15 dark:text-indigo-200" },
  { href: "/admin/approvals", label: "Approvals", icon: ShieldCheck, tone: "bg-[#eef7f8] text-[#17808a] dark:bg-cyan-500/15 dark:text-cyan-300" },
  { href: "/admin/timetable", label: "Timetable", icon: CalendarDays, tone: "bg-[#fff4df] text-[#c67711] dark:bg-yellow-400/15 dark:text-yellow-300" },
  { href: "/admin/transport", label: "Transport", icon: Bus, tone: "bg-[#eef6ff] text-[#1967b2] dark:bg-blue-500/15 dark:text-blue-300" },
  { href: "/admin/library", label: "Library", icon: Library, tone: "bg-[#f0f7ef] text-[#3d8b4d] dark:bg-emerald-500/15 dark:text-emerald-300" },
  { href: "/admin/hostel", label: "Hostel", icon: Hotel, tone: "bg-[#fff0f2] text-[#d1485c] dark:bg-rose-500/15 dark:text-rose-300" },
  { href: "/admin/inventory", label: "Inventory", icon: Package, tone: "bg-[#f4efff] text-[#7445bd] dark:bg-indigo-500/15 dark:text-indigo-200" }
];

function istDateKey(date: Date) {
  return new Date(date.getTime() + 330 * 60 * 1000).toISOString().slice(0, 10);
}

function formatINR(amount: number) {
  if (amount >= 100000) return `₹${(amount / 100000).toFixed(2)}L`;
  if (amount >= 1000) return `₹${(amount / 1000).toFixed(1)}K`;
  return `₹${amount.toLocaleString("en-IN")}`;
}

function clampPercent(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

type DashboardData = {
  totalStudents: number;
  totalTeachers: number;
  presentToday: number;
  feesCollected: number;
  feesCollectedToday: number;
  feesOutstanding: number;
  totalFeeAmount: number;
  studentsPending: number;
  pendingApprovalsCount: number;
  weekAttendance: { day: string; value: number }[];
  recentStudents: { name: string; cls: string; initials: string }[];
  notices: { title: string; meta: string }[];
  /** True when one or more money aggregates failed (e.g. missing composite
   *  index) — figures below may be partial, never present zeros as fact. */
  degraded: boolean;
  /** True once school start time + grace has passed (IST): staff who have not
   *  checked in are then "Absent", not "Pending". */
  attendanceCutoffPassed: boolean;
};

/** Minutes since midnight in IST for "now". */
function istMinutesNow(): number {
  const ist = new Date(Date.now() + 330 * 60 * 1000);
  return ist.getUTCHours() * 60 + ist.getUTCMinutes();
}

function parseTimeToMinutes(time: string | undefined, fallbackMinutes: number): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(time ?? "").trim());
  if (!match) return fallbackMinutes;
  return Number(match[1]) * 60 + Number(match[2]);
}

/** Active academic year id — money figures are scoped to it so old-year or
 *  leftover summary docs can't inflate the dashboard. */
async function getActiveAcademicYearId(db: FirebaseFirestore.Firestore): Promise<string> {
  try {
    const snap = await db.collection("academic_years").where("isActive", "==", true).limit(1).get();
    return snap.docs[0]?.id ?? "";
  } catch {
    return "";
  }
}

/** Check the sync document: if clean (no mutations since last rebuild) and a
 *  pre-built summary exists, serve that. Otherwise rebuild from aggregates. */
async function loadDashboard(): Promise<DashboardData> {
  const db = adminDb();
  const yearId = await getActiveAcademicYearId(db);

  try {
    const syncSnap = await db.collection("sync").doc("dashboard_summary").get();
    const syncData = syncSnap.data();
    if (syncData) {
      const dirtyAt = syncData.dirtyAt?.toDate?.() ?? null;
      const cleanAt = syncData.cleanAt?.toDate?.() ?? null;
      const isClean = cleanAt && (!dirtyAt || dirtyAt.getTime() <= cleanAt.getTime());

      if (isClean) {
        const summarySnap = await db.collection("dashboardSummaries").doc("current").get();
        if (summarySnap.exists) {
          const summary = summarySnap.data()! as unknown as DashboardData;
          // A degraded snapshot must never be served as "clean" — otherwise a
          // single transient failure pins the warning banner until the next
          // mutation. Rebuild instead.
          if (summary.totalStudents !== undefined && summary.pendingApprovalsCount !== undefined && !summary.degraded) {
            return summary;
          }
        }
      }
    }
  } catch {
    // sync doc missing or malformed — fall through to rebuild
  }

  return loadDashboardUncached(yearId);
}

async function loadDashboardUncached(yearId: string): Promise<DashboardData> {
  const db = adminDb();

  // Scope financial aggregates to the active academic year (when one is
  // configured). Without this, sums span every year and erased/test leftovers,
  // producing impossible numbers like ₹62L collected with 1 student.
  const scoped = <T extends FirebaseFirestore.Query>(query: T): T =>
    (yearId ? (query.where("academicYearId", "==", yearId) as T) : query);
  const now = new Date();
  const today = istDateKey(now);
  const weekAgo = istDateKey(new Date(Date.now() - 6 * 24 * 60 * 60 * 1000));
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);

  const studentsCountQuery = db.collection("students").count();
  const activeTeachersCountQuery = db.collection("teachers").where("status", "==", "active").count();
  const feeTotalsQuery = scoped(db.collection("studentFeeSummaries")).aggregate({
    totalFeeAmount: AggregateField.sum("totalFee"),
    feesOutstanding: AggregateField.sum("dueAmount"),
    totalPaid: AggregateField.sum("totalPaid")
  });
  const studentsPendingQuery = scoped(db.collection("studentFeeSummaries")).where("dueAmount", ">", 0).count();
  const feesCollectedQuery = scoped(db.collection("financeSummaries")).aggregate({
    feesCollected: AggregateField.sum("totalIncome")
  });
  const feesCollectedTodayQuery = db.collection("payments")
    .where("status", "==", "completed")
    .where("createdAt", ">=", startOfToday)
    .where("createdAt", "<=", endOfToday)
    .aggregate({ feesCollectedToday: AggregateField.sum("amountPaid") });

  const [
    studentsCountSnap,
    activeTeachersCountSnap,
    feeTotalsSnap,
    studentsPendingSnap,
    feesCollectedSnap,
    feesCollectedTodaySnap,
    weekAttSnap,
    noticesSnap,
    recentStudentsSnap,
    pendingApprovalReqSnap,
    pendingConcessionsSnap,
    pendingPasswordSnap,
    pendingLeavesSnap
  ] = await Promise.all([
    studentsCountQuery.get(),
    activeTeachersCountQuery.get(),
    feeTotalsQuery.get().catch((e) => { console.error("[AdminDashboard] feeTotals aggregate failed:", e?.message ?? e); return null; }),
    studentsPendingQuery.get().catch((e) => { console.error("[AdminDashboard] studentsPending count failed:", e?.message ?? e); return null; }),
    feesCollectedQuery.get().catch((e) => { console.error("[AdminDashboard] feesCollected aggregate failed:", e?.message ?? e); return null; }),
    feesCollectedTodayQuery.get().catch((e) => { console.error("[AdminDashboard] feesCollectedToday aggregate failed:", e?.message ?? e); return null; }),
    // Bounded: 7 days of attendance; the limit guards against runaway reads
    // if the collection ever mixes student + staff records.
    db.collection("attendance").where("date", ">=", weekAgo).where("date", "<=", today).limit(2000).get(),
    db.collection("notifications").orderBy("createdAt", "desc").limit(3).get().catch(() => null),
    db.collection("students").orderBy("createdAt", "desc").limit(3).get().catch(() => null),
    db.collection("approval_requests").where("status", "==", "pending").count().get().catch(() => null),
    db.collection("concessions").where("status", "==", "pending").count().get().catch(() => null),
    db.collection("password_reset_requests").where("status", "==", "pending").count().get().catch(() => null),
    db.collection("leave_requests").where("status", "==", "pending").count().get().catch(() => null)
  ]);

  logFirestoreAggregateRead("AdminDashboard", "students", { operation: "count" });
  logFirestoreAggregateRead("AdminDashboard", "teachers", { operation: "active-count" });
  logFirestoreAggregateRead("AdminDashboard", "studentFeeSummaries", { operation: "sum-total-and-due" });
  logFirestoreAggregateRead("AdminDashboard", "financeSummaries", { operation: "sum-income" });
  logFirestoreAggregateRead("AdminDashboard", "payments", { operation: "today-sum" });
  logFirestoreRead("AdminDashboard", "attendance", weekAttSnap, { from: weekAgo, to: today });
  if (noticesSnap) logFirestoreRead("AdminDashboard", "notifications", noticesSnap, { limit: 3 });
  if (recentStudentsSnap) logFirestoreRead("AdminDashboard", "students", recentStudentsSnap, { limit: 3, purpose: "recent" });

  const totalStudents = Number(studentsCountSnap.data().count || 0);
  const totalTeachers = Number(activeTeachersCountSnap.data().count || 0);
  const feeTotals = (feeTotalsSnap?.data() ?? {}) as Record<string, unknown>;
  const totalFeeAmount = Number(feeTotals.totalFeeAmount || 0);
  const feesOutstanding = Number(feeTotals.feesOutstanding || 0);
  const studentsPending = Number(studentsPendingSnap?.data().count || 0);
  const pendingApprovalsCount =
    Number(pendingApprovalReqSnap?.data().count || 0) +
    Number(pendingConcessionsSnap?.data().count || 0) +
    Number(pendingPasswordSnap?.data().count || 0) +
    Number(pendingLeavesSnap?.data().count || 0);
  const feesCollected = Number(feesCollectedSnap?.data().feesCollected || feeTotals.totalPaid || 0);
  const feesCollectedToday = Number(feesCollectedTodaySnap?.data().feesCollectedToday || 0);

  const present = (status?: string) => status === "present" || status === "late";
  const byDay = new Map<string, { present: number }>();
  let presentToday = 0;

  weekAttSnap.docs.forEach((doc) => {
    const attendance = doc.data();
    if (attendance.date === today && present(attendance.status)) presentToday += 1;
    const entry = byDay.get(attendance.date) ?? { present: 0 };
    if (present(attendance.status)) entry.present += 1;
    byDay.set(attendance.date, entry);
  });

  const weekAttendance = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(Date.now() - (6 - index) * 24 * 60 * 60 * 1000);
    const key = istDateKey(date);
    const presentCount = byDay.get(key)?.present ?? 0;
    return {
      day: DAY_LABELS[date.getDay()],
      value: totalTeachers > 0 ? Math.round((presentCount / totalTeachers) * 100) : 0
    };
  });

  const recentStudents = (recentStudentsSnap?.docs ?? [])
    .map((doc) => doc.data())
    .map((student) => {
      const name = student.studentName || "Unknown";
      return {
        name: `${name}${student.class ? ` · Class ${student.class}${student.section || ""}` : ""}`,
        cls: student.class || "",
        initials: name.split(" ").map((part: string) => part[0]).join("").slice(0, 2).toUpperCase() || "?"
      };
    });

  const notices = (noticesSnap?.docs ?? []).map((doc) => {
    const notice = doc.data();
    return {
      title: notice.title || notice.message || "Notice",
      meta: notice.createdAt ? new Date(notice.createdAt).toLocaleDateString("en-IN") : "Recently"
    };
  });

  // "Pending" is only meaningful before check-in closes. After school start
  // time + grace (from Settings), anyone without a check-in is Absent.
  let attendanceCutoffPassed = false;
  try {
    const settings = await getSchoolSettings();
    const startMinutes = parseTimeToMinutes(settings.schoolStartTime, 9 * 60);
    const graceMinutes = Number(settings.graceMinutes ?? 10) || 0;
    attendanceCutoffPassed = istMinutesNow() > startMinutes + graceMinutes;
  } catch {
    // settings unavailable → keep "Pending" wording
  }

  const result: DashboardData = {
    degraded:
      feeTotalsSnap === null ||
      studentsPendingSnap === null ||
      feesCollectedSnap === null ||
      feesCollectedTodaySnap === null,
    totalStudents,
    totalTeachers,
    presentToday,
    feesCollected,
    feesCollectedToday,
    feesOutstanding,
    totalFeeAmount,
    studentsPending,
    pendingApprovalsCount,
    weekAttendance,
    recentStudents,
    notices,
    attendanceCutoffPassed
  };

  // Persist to dashboardSummaries so subsequent loads skip the aggregate queries
  // until the next mutation marks the summary dirty. Uses the shared helper so
  // the sync doc stays in the same shape as the rebuild route writes.
  try {
    await db.collection("dashboardSummaries").doc("current").set(result as Record<string, unknown>, { merge: true });
    await markSummaryClean();
  } catch {
    // non-critical — next load will rebuild
  }

  return result;
}

function MetricCard({
  label,
  value,
  helper,
  icon: Icon,
  tone,
  helperTone = "text-muted-foreground"
}: {
  label: string;
  value: string;
  helper: string;
  icon?: LucideIcon;
  tone: string;
  helperTone?: string;
}) {
  const SafeIcon = Icon ?? Circle;
  return (
    <article className="dashboard-animate rounded-lg border border-border bg-card p-4 text-card-foreground shadow-[0_10px_26px_rgba(31,42,116,0.05)] transition hover:-translate-y-0.5 hover:shadow-[0_16px_32px_rgba(31,42,116,0.08)] dark:bg-slate-900 dark:shadow-black/20">
      <div className="flex items-start justify-between gap-3">
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg ${tone}`}>
          <SafeIcon size={20} strokeWidth={2.3} />
        </span>
        <span className="rounded-full bg-muted px-2 py-1 text-[11px] font-extrabold text-muted-foreground">Live</span>
      </div>
      <p className="mt-4 min-w-0 text-sm font-bold text-muted-foreground">{label}</p>
      <p className="mt-1 min-w-0 text-2xl font-extrabold leading-tight tracking-tight text-foreground [overflow-wrap:anywhere] dark:text-white md:text-[28px]">{value}</p>
      <p className={`mt-1 min-w-0 text-xs font-bold ${helperTone}`}>{helper}</p>
    </article>
  );
}

function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <article className={`dashboard-animate rounded-lg border border-border bg-card text-card-foreground shadow-[0_10px_26px_rgba(31,42,116,0.05)] dark:bg-slate-900 dark:shadow-black/20 ${className}`}>
      {children}
    </article>
  );
}

function AttendanceTrend({ data }: { data: { day: string; value: number }[] }) {
  const width = 680;
  const height = 230;
  const paddingX = 36;
  const paddingTop = 22;
  const paddingBottom = 36;
  const chartHeight = height - paddingTop - paddingBottom;
  const span = Math.max(1, data.length - 1);
  const points = data.map((item, index) => {
    const x = paddingX + (index / span) * (width - paddingX * 2);
    const y = paddingTop + (1 - clampPercent(item.value) / 100) * chartHeight;
    return { ...item, x, y };
  });
  const line = points.map((point) => `${point.x},${point.y}`).join(" ");
  const area = `${paddingX},${height - paddingBottom} ${line} ${width - paddingX},${height - paddingBottom}`;

  return (
    <svg className="mt-4 h-[230px] w-full overflow-visible" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Staff attendance trend for the last seven days">
      <defs>
        <linearGradient id="attendanceArea" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="hsl(var(--accent-number))" stopOpacity="0.28" />
          <stop offset="100%" stopColor="hsl(var(--accent-number))" stopOpacity="0.04" />
        </linearGradient>
      </defs>
      {[0, 25, 50, 75, 100].map((tick) => {
        const y = paddingTop + (1 - tick / 100) * chartHeight;
        return (
          <g key={tick}>
            <line x1={paddingX} x2={width - paddingX} y1={y} y2={y} stroke="hsl(var(--chart-grid))" strokeWidth="1" />
            <text x={8} y={y + 4} fill="hsl(var(--chart-label))" fontSize="12" fontWeight="700">{tick}%</text>
          </g>
        );
      })}
      <polygon points={area} fill="url(#attendanceArea)" />
      <polyline points={line} fill="none" stroke="hsl(var(--accent-number))" strokeLinecap="round" strokeLinejoin="round" strokeWidth="4" />
      {points.map((point) => (
        <g key={`${point.day}-${point.x}`}>
          <circle cx={point.x} cy={point.y} r="5" fill="hsl(var(--accent-number))" stroke="hsl(var(--card))" strokeWidth="3" />
          <text x={point.x} y={height - 8} textAnchor="middle" fill="hsl(var(--chart-label))" fontSize="13" fontWeight="800">{point.day}</text>
        </g>
      ))}
    </svg>
  );
}

function ActivityItem({
  icon: Icon,
  title,
  meta,
  tone
}: {
  icon?: LucideIcon;
  title: string;
  meta: string;
  tone: string;
}) {
  const SafeIcon = Icon ?? Circle;
  return (
    <div className="flex items-start gap-3 rounded-lg px-2 py-2.5 transition hover:bg-muted">
      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${tone}`}>
        <SafeIcon size={17} strokeWidth={2.25} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-extrabold text-foreground">{title}</span>
        <span className="block truncate text-xs font-semibold text-muted-foreground">{meta}</span>
      </span>
    </div>
  );
}

function QuickAction({ href, label, icon: Icon, tone }: { href: string; label: string; icon?: LucideIcon; tone: string }) {
  const SafeIcon = Icon ?? Circle;
  return (
    <Link href={href} className="group flex min-w-[92px] flex-col items-center gap-2 rounded-lg px-2 py-2 text-center transition hover:bg-muted">
      <span className={`grid h-11 w-11 place-items-center rounded-lg transition group-hover:scale-105 ${tone}`}>
        <SafeIcon size={21} strokeWidth={2.3} />
      </span>
      <span className="text-xs font-extrabold leading-4 text-foreground">{label}</span>
    </Link>
  );
}

function ModuleShortcut({ href, label, icon: Icon, tone }: { href: string; label: string; icon?: LucideIcon; tone: string }) {
  const SafeIcon = Icon ?? Circle;
  return (
    <Link href={href} className="dashboard-animate group flex min-h-[96px] flex-col items-center justify-center gap-3 rounded-lg border border-border bg-card px-3 py-4 text-center text-card-foreground shadow-[0_8px_18px_rgba(31,42,116,0.04)] transition hover:-translate-y-0.5 hover:border-ring/40 hover:shadow-[0_14px_28px_rgba(31,42,116,0.08)] dark:bg-slate-900 dark:shadow-black/20">
      <span className={`grid h-11 w-11 place-items-center rounded-lg transition group-hover:scale-105 ${tone}`}>
        <SafeIcon size={21} strokeWidth={2.25} />
      </span>
      <span className="text-xs font-extrabold leading-4 text-foreground">{label}</span>
    </Link>
  );
}

export default async function AdminDashboardPage() {
  const session = await getServerSessionUser();
  if (!session || (session.role && !BACK_OFFICE_ROLES.has(session.role))) {
    redirect("/login");
  }

  const [data, portalConfig] = await Promise.all([
    loadDashboard().catch(() => null),
    getPortalConfigServer()
  ]);
  const visibleQuickActions = quickActions.filter((action) => isAdminHrefEnabled(action.href, portalConfig));
  const visibleModuleShortcuts = moduleShortcuts.filter((mod) => isAdminHrefEnabled(mod.href, portalConfig));

  const d: DashboardData = data ?? {
    degraded: true,
    totalStudents: 0,
    totalTeachers: 0,
    presentToday: 0,
    feesCollected: 0,
    feesCollectedToday: 0,
    feesOutstanding: 0,
    totalFeeAmount: 0,
    studentsPending: 0,
    pendingApprovalsCount: 0,
    weekAttendance: DAY_LABELS.map((day) => ({ day, value: 0 })),
    recentStudents: [],
    notices: [],
    attendanceCutoffPassed: false
  };

  const collectedPct = clampPercent(d.totalFeeAmount > 0 ? (d.feesCollected / d.totalFeeAmount) * 100 : 0);
  const attendancePct = clampPercent(d.totalTeachers > 0 ? (d.presentToday / d.totalTeachers) * 100 : 0);
  const weekAvg = d.weekAttendance.length ? clampPercent(d.weekAttendance.reduce((sum, item) => sum + item.value, 0) / d.weekAttendance.length) : 0;
  const recentActivities = [
    ...d.recentStudents.map((student) => ({
      title: "New student admission",
      meta: student.name,
      icon: UserPlus,
      tone: "bg-[#edf1ff] text-[#2e38a4] dark:bg-indigo-500/15 dark:text-indigo-200"
    })),
    ...d.notices.map((notice) => ({
      title: notice.title,
      meta: `Notice · ${notice.meta}`,
      icon: Megaphone,
      tone: "bg-[#fff4df] text-[#c67711] dark:bg-yellow-400/15 dark:text-yellow-300"
    }))
  ].slice(0, 5);

  return (
    <section className="space-y-5 p-4 md:p-6">
      {d.degraded && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
          Fee figures are temporarily unavailable (reporting index building or unreachable). Counts below may be partial — they will refresh automatically.
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Total Students"
          value={d.totalStudents.toLocaleString("en-IN")}
          helper={d.totalStudents ? "Active student records" : "No students yet"}
          icon={UsersRound}
          tone="bg-[#edf1ff] text-[#2e38a4] dark:bg-indigo-500/15 dark:text-indigo-200"
        />
        <MetricCard
          label="Staff Attendance"
          value={`${attendancePct}%`}
          helper={`${d.presentToday}/${d.totalTeachers} present today`}
          icon={ClipboardCheck}
          tone="bg-[#e9f8f0] text-[#0d8f5b] dark:bg-emerald-500/15 dark:text-emerald-300"
        />
        <MetricCard
          label="Fee Collection"
          value={formatINR(d.feesCollected)}
          helper={`${collectedPct}% of ${formatINR(d.totalFeeAmount)}`}
          icon={IndianRupee}
          tone="bg-[#fff4df] text-[#c67711] dark:bg-yellow-400/15 dark:text-yellow-300"
        />
        <MetricCard
          label="Outstanding Dues"
          value={formatINR(d.feesOutstanding)}
          helper={`${d.studentsPending} pending account${d.studentsPending === 1 ? "" : "s"}`}
          helperTone="text-destructive dark:text-rose-300"
          icon={BellRing}
          tone="bg-[#fff0f2] text-[#d1485c] dark:bg-rose-500/15 dark:text-rose-300"
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(280px,0.78fr)_minmax(270px,0.82fr)]">
        <Panel className="p-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-extrabold text-foreground dark:text-slate-100">Staff Attendance · Last 7 Days</h2>
              <p className="mt-1 text-xs font-semibold text-muted-foreground">Daily present and late staff count as attendance coverage.</p>
            </div>
            <span className="rounded-full bg-accent px-3 py-1.5 text-xs font-extrabold text-accent-foreground dark:bg-indigo-500/15 dark:text-indigo-200">Average {weekAvg}%</span>
          </div>
          <AttendanceTrend data={d.weekAttendance} />
        </Panel>

        <Panel className="p-5">
          <h2 className="text-base font-extrabold text-foreground dark:text-slate-100">Fee Collection Overview</h2>
          <div className="mt-6 flex flex-col items-center gap-5">
            <div className="grid h-36 w-36 place-items-center rounded-full" style={{ background: `conic-gradient(hsl(var(--accent-number)) 0 ${collectedPct}%, hsl(var(--muted)) ${collectedPct}% 100%)` }}>
              <div className="flex h-[102px] w-[102px] flex-col items-center justify-center gap-1 rounded-full bg-card text-center shadow-inner dark:bg-slate-950">
                <span className="text-2xl font-extrabold leading-none text-accent-number dark:text-indigo-200">{collectedPct}%</span>
                <span className="text-xs font-bold leading-none text-muted-foreground">Collected</span>
              </div>
            </div>
            <div className="grid w-full gap-3 text-sm">
              <div className="flex items-center justify-between rounded-lg bg-muted px-3 py-2">
                <span className="flex items-center gap-2 font-bold text-muted-foreground"><span className="h-2.5 w-2.5 rounded-sm bg-accent-number" />Collected</span>
                <strong className="text-foreground dark:text-white">{formatINR(d.feesCollected)}</strong>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-muted px-3 py-2">
                <span className="flex items-center gap-2 font-bold text-muted-foreground"><span className="h-2.5 w-2.5 rounded-sm bg-border" />Pending</span>
                <strong className="text-foreground dark:text-white">{formatINR(d.feesOutstanding)}</strong>
              </div>
            </div>
          </div>
        </Panel>

        <Panel className="p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-extrabold text-foreground dark:text-slate-100">Recent Activity</h2>
            <Link href="/admin/notifications" className="text-xs font-extrabold text-accent-number hover:underline">View all</Link>
          </div>
          <div className="mt-4 space-y-1">
            {recentActivities.length === 0 ? (
              <div className="rounded-lg bg-muted px-4 py-8 text-center text-sm font-semibold text-muted-foreground">No recent activity yet</div>
            ) : (
              recentActivities.map((activity, index) => (
                <ActivityItem key={`${activity.title}-${index}`} {...activity} />
              ))
            )}
          </div>
        </Panel>
      </div>

      <Panel className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 px-1">
          <div>
            <h2 className="text-base font-extrabold text-foreground dark:text-slate-100">Quick Actions</h2>
            <p className="mt-1 text-xs font-semibold text-muted-foreground">Common super-admin workflows in one tap.</p>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
          {visibleQuickActions.map((action) => (
            <QuickAction key={action.label} {...action} />
          ))}
        </div>
      </Panel>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Panel className="p-4">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-lg bg-[#edf1ff] text-[#2e38a4] dark:bg-indigo-500/15 dark:text-indigo-200"><ClipboardCheck size={20} /></span>
            <div>
              <p className="text-xs font-bold text-muted-foreground">Today&apos;s Attendance</p>
              <p className="mt-1 text-sm font-extrabold text-foreground dark:text-white">Present: {d.presentToday}</p>
              {/* Before check-in closes (school start + grace) staff are Pending;
                  after that, no check-in = Absent. */}
              <p className="text-xs font-bold text-destructive dark:text-rose-300">
                {d.attendanceCutoffPassed ? "Absent" : "Pending"}: {Math.max(0, d.totalTeachers - d.presentToday)}
              </p>
            </div>
          </div>
        </Panel>
        <Panel className="p-4">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-lg bg-[#e9f8f0] text-[#0d8f5b] dark:bg-emerald-500/15 dark:text-emerald-300"><Wallet size={20} /></span>
            <div>
              <p className="text-xs font-bold text-muted-foreground">Today&apos;s Collections</p>
              <p className="mt-1 text-sm font-extrabold text-foreground dark:text-white">{formatINR(d.feesCollectedToday)}</p>
              <p className="text-xs font-bold text-muted-foreground">Recorded today</p>
            </div>
          </div>
        </Panel>
        <Link href="/admin/approvals" className="block transition hover:-translate-y-0.5">
          <Panel className="p-4">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-lg bg-[#fff0f2] text-[#d1485c] dark:bg-rose-500/15 dark:text-rose-300"><ShieldCheck size={20} /></span>
              <div>
                <p className="text-xs font-bold text-muted-foreground">Pending Approvals</p>
                <p className="mt-1 text-sm font-extrabold text-foreground dark:text-white">{d.pendingApprovalsCount}</p>
                <p className="text-xs font-bold text-muted-foreground">
                  {d.pendingApprovalsCount > 0 ? "Review in Approvals Inbox" : "All caught up"}
                </p>
              </div>
            </div>
          </Panel>
        </Link>
        <Panel className="p-4">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-lg bg-[#fff4df] text-[#c67711] dark:bg-yellow-400/15 dark:text-yellow-300"><CalendarDays size={20} /></span>
            <div>
              <p className="text-xs font-bold text-muted-foreground">Upcoming Events</p>
              <p className="mt-1 text-sm font-extrabold text-foreground dark:text-white">{d.notices.length}</p>
              <p className="text-xs font-bold text-muted-foreground">Recent notices</p>
            </div>
          </div>
        </Panel>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(280px,0.8fr)]">
        <section>
          <div className="mb-3">
            <h2 className="text-base font-extrabold text-foreground dark:text-slate-100">More Powerful Modules</h2>
            <p className="mt-1 text-xs font-semibold text-muted-foreground">Everything the office team needs, organized by task.</p>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
            {visibleModuleShortcuts.map((module) => (
              <ModuleShortcut key={module.label} {...module} />
            ))}
          </div>
        </section>

        <section>
          <div className="mb-3">
            <h2 className="text-base font-extrabold text-foreground dark:text-slate-100">System Management</h2>
            <p className="mt-1 text-xs font-semibold text-muted-foreground">Safety checks and control settings.</p>
          </div>
          <div className="grid gap-3">
            <Link href="/admin/ai-agent" className="dashboard-animate rounded-lg border border-purple-200 bg-gradient-to-br from-purple-50 to-white p-4 text-card-foreground shadow-[0_8px_18px_rgba(124,58,237,0.08)] transition hover:-translate-y-0.5 hover:border-purple-300 hover:shadow-[0_8px_24px_rgba(124,58,237,0.15)] dark:border-purple-800/40 dark:from-purple-950/30 dark:to-slate-900">
              <span className="flex items-center gap-3">
                <span className="relative grid h-10 w-10 place-items-center rounded-lg bg-gradient-to-br from-purple-500 to-indigo-600 text-white shadow-md">
                  <Sparkles size={18} />
                  <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full bg-amber-400 shadow-sm" />
                </span>
                <span>
                  <span className="flex items-center gap-2">
                    <span className="block text-sm font-extrabold text-foreground dark:text-white">AI Agent</span>
                    <span className="rounded-full bg-gradient-to-r from-purple-500 to-indigo-600 px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-white">New</span>
                  </span>
                  <span className="text-xs font-semibold text-muted-foreground">Generate notices, fee reminders, summaries, and more</span>
                </span>
              </span>
            </Link>
            <Link href="/admin/settings" className="dashboard-animate rounded-lg border border-border bg-card p-4 text-card-foreground shadow-[0_8px_18px_rgba(31,42,116,0.04)] transition hover:-translate-y-0.5 hover:border-ring/40 dark:bg-slate-900 dark:shadow-black/20">
              <span className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-lg bg-[#edf1ff] text-[#2e38a4] dark:bg-indigo-500/15 dark:text-indigo-200"><Settings size={20} /></span>
                <span>
                  <span className="block text-sm font-extrabold text-foreground dark:text-white">Settings</span>
                  <span className="text-xs font-semibold text-muted-foreground">Role access, rules, and school setup</span>
                </span>
              </span>
            </Link>
            <Link href="/admin/settings#backup-restore" className="dashboard-animate rounded-lg border border-border bg-card p-4 text-card-foreground shadow-[0_8px_18px_rgba(31,42,116,0.04)] transition hover:-translate-y-0.5 hover:border-ring/40 dark:bg-slate-900 dark:shadow-black/20">
              <span className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-lg bg-[#e9f8f0] text-[#0d8f5b] dark:bg-emerald-500/15 dark:text-emerald-300"><ShieldCheck size={20} /></span>
                <span>
                  <span className="block text-sm font-extrabold text-foreground dark:text-white">Backup & Restore</span>
                  <span className="text-xs font-semibold text-muted-foreground">Keep critical records protected</span>
                </span>
              </span>
            </Link>
          </div>
        </section>
      </div>
    </section>
  );
}
