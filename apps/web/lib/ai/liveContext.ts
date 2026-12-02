import "server-only";

import { AggregateField } from "firebase-admin/firestore";
import { SCHOOL_CONTACT } from "@sri-narayana/shared";
import { adminDb } from "@/lib/firebaseAdmin";

export type LiveErpContext = {
  schoolName: string;
  schoolId: string;
  academicYearId: string;
  academicYearName: string;
  syncedAt: string;
  students: {
    total: number;
    byClass: Record<string, number>;
    totalClasses: number;
  };
  teachers: {
    total: number;
  };
  attendance: {
    date: string;
    staffPresent: number;
    staffAbsent: number;
    staffMarked: number;
    studentPresent: number;
    studentAbsent: number;
  };
  fee: {
    summary: {
      academicYearId: string;
      totalFeeAmount: number;
      totalPaidAmount: number;
      totalDueAmount: number;
      totalDueStudents: number;
      collectedToday: number;
      classWiseDue: Record<string, { count: number; total: number }>;
      topDueCases: Array<{ studentId: string; studentName: string; className: string; totalDue: number }>;
    };
  };
  notices: {
    recent: Array<{ title: string; date: string; target: string }>;
  };
  pendingApprovals: number;
};

const CONTEXT_CACHE_TTL_MS = 60_000;
const liveContextCache = new Map<string, { data: LiveErpContext; expiresAt: number }>();

export function invalidateAiLiveContextCache(): void {
  liveContextCache.clear();
}

function istDateKey(date = new Date()): string {
  return new Date(date.getTime() + 330 * 60 * 1000).toISOString().slice(0, 10);
}

function toIsoDate(value: unknown): string {
  if (!value) return "";
  if (typeof value === "string") return value.slice(0, 10);
  if (typeof value === "object" && value !== null && "toDate" in value && typeof (value as { toDate?: unknown }).toDate === "function") {
    return ((value as { toDate: () => Date }).toDate()).toISOString().slice(0, 10);
  }
  return "";
}

export async function resolveActiveAcademicYear(requestedYearId?: string): Promise<{ id: string; name: string }> {
  const db = adminDb();
  if (requestedYearId && requestedYearId !== "current") {
    const snap = await db.collection("academic_years").doc(requestedYearId).get().catch(() => null);
    if (snap?.exists) {
      return { id: snap.id, name: String((snap.data() as Record<string, unknown>).name || snap.id) };
    }
  }
  const activeSnap = await db.collection("academic_years").where("isActive", "==", true).limit(1).get().catch(() => null);
  if (activeSnap && !activeSnap.empty) {
    const doc = activeSnap.docs[0];
    return { id: doc.id, name: String((doc.data() as Record<string, unknown>).name || doc.id) };
  }
  const anySnap = await db.collection("academic_years").limit(1).get().catch(() => null);
  if (anySnap && !anySnap.empty) {
    const doc = anySnap.docs[0];
    return { id: doc.id, name: String((doc.data() as Record<string, unknown>).name || doc.id) };
  }
  return { id: "", name: "Current Session" };
}

export async function buildLiveErpContext(options: {
  schoolId: string;
  academicYearId?: string;
  refresh?: boolean;
}): Promise<LiveErpContext> {
  const db = adminDb();
  const activeYear = await resolveActiveAcademicYear(options.academicYearId);
  const cacheKey = `${options.schoolId}:${activeYear.id || "all"}`;
  if (!options.refresh) {
    const cached = liveContextCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
  }

  const today = istDateKey();
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);

  const scopeSchool = <T extends FirebaseFirestore.Query>(query: T): T =>
    options.schoolId && options.schoolId !== "default-school"
      ? (query.where("schoolId", "==", options.schoolId) as T)
      : query;

  const scopeYear = <T extends FirebaseFirestore.Query>(query: T): T =>
    activeYear.id ? (query.where("academicYearId", "==", activeYear.id) as T) : query;

  const [
    schoolSnap,
    studentsSnap,
    teachersCountSnap,
    feeTotalsSnap,
    feeDueDocsSnap,
    paymentsTodaySnap,
    noticesSnap,
    pendingApprovalsSnap,
    staffAttendanceSnap,
    studentAttendanceSnap
  ] = await Promise.all([
    db.collection("settings").doc("school").get().catch(() => null),
    scopeSchool(db.collection("students")).select("class", "status", "academicYearId").get().catch(() => null),
    scopeSchool(db.collection("teachers")).where("status", "==", "active").count().get().catch(() => null),
    scopeYear(scopeSchool(db.collection("studentFeeSummaries")))
      .aggregate({
        totalFeeAmount: AggregateField.sum("totalFee"),
        totalPaidAmount: AggregateField.sum("totalPaid"),
        totalDueAmount: AggregateField.sum("dueAmount")
      })
      .get()
      .catch(() => null),
    scopeYear(scopeSchool(db.collection("studentFeeSummaries")))
      .where("dueAmount", ">", 0)
      .limit(1000)
      .get()
      .catch(() => null),
    scopeSchool(db.collection("payments"))
      .where("status", "==", "completed")
      .where("createdAt", ">=", startOfToday)
      .where("createdAt", "<=", endOfToday)
      .aggregate({ collectedToday: AggregateField.sum("amountPaid") })
      .get()
      .catch(() => null),
    scopeSchool(db.collection("notices")).orderBy("createdAt", "desc").limit(5).get().catch(() => null),
    scopeSchool(db.collection("approval_requests")).where("status", "==", "pending").count().get().catch(() => null),
    scopeSchool(db.collection("attendance")).where("date", "==", today).get().catch(() => null),
    scopeSchool(db.collection("student_attendance")).where("date", "==", today).get().catch(() => null)
  ]);

  const studentsByClass: Record<string, number> = {};
  let totalStudents = 0;
  studentsSnap?.docs.forEach((doc) => {
    const data = doc.data() as Record<string, unknown>;
    if (data.status && data.status !== "active") return;
    if (activeYear.id && data.academicYearId && data.academicYearId !== activeYear.id) return;
    totalStudents += 1;
    const cls = String(data.class || "Unknown");
    studentsByClass[cls] = (studentsByClass[cls] || 0) + 1;
  });

  const classWiseDue: Record<string, { count: number; total: number }> = {};
  const topDueCases: Array<{ studentId: string; studentName: string; className: string; totalDue: number }> = [];
  let computedDueTotal = 0;
  let totalDueStudents = 0;

  feeDueDocsSnap?.docs.forEach((doc) => {
    const d = doc.data() as Record<string, unknown>;
    const due = Number(d.dueAmount ?? 0);
    if (due <= 0) return;
    totalDueStudents += 1;
    computedDueTotal += due;
    const cls = String(d.className || d.class || "Unknown");
    if (!classWiseDue[cls]) classWiseDue[cls] = { count: 0, total: 0 };
    classWiseDue[cls].count += 1;
    classWiseDue[cls].total += due;
    topDueCases.push({
      studentId: String(d.studentId || doc.id),
      studentName: String(d.studentName || "Student"),
      className: cls,
      totalDue: due
    });
  });
  topDueCases.sort((a, b) => b.totalDue - a.totalDue);

  const feeAgg = (feeTotalsSnap?.data() ?? {}) as Record<string, unknown>;
  const totalFeeAmount = Number(feeAgg.totalFeeAmount || 0);
  const totalPaidAmount = Number(feeAgg.totalPaidAmount || 0);
  const totalDueAmount = Number(feeAgg.totalDueAmount || computedDueTotal);
  const collectedToday = Number((paymentsTodaySnap?.data() as Record<string, unknown> | undefined)?.collectedToday || 0);

  let staffPresent = 0;
  let staffAbsent = 0;
  staffAttendanceSnap?.docs.forEach((doc) => {
    const st = String((doc.data() as Record<string, unknown>).status || "");
    if (["present", "late", "checked_in", "half_day", "short_hours", "cl"].includes(st)) staffPresent += 1;
    else if (st === "absent" || st === "not_marked") staffAbsent += 1;
  });

  let studentPresent = 0;
  let studentAbsent = 0;
  studentAttendanceSnap?.docs.forEach((doc) => {
    const st = String((doc.data() as Record<string, unknown>).status || "");
    if (["present", "late", "half_day"].includes(st)) studentPresent += 1;
    else if (st === "absent") studentAbsent += 1;
  });

  const schoolName = String((schoolSnap?.data() as Record<string, unknown> | undefined)?.schoolName || SCHOOL_CONTACT.name);

  const context: LiveErpContext = {
    schoolName,
    schoolId: options.schoolId,
    academicYearId: activeYear.id || "default",
    academicYearName: activeYear.name,
    syncedAt: new Date().toISOString(),
    students: {
      total: totalStudents,
      byClass: studentsByClass,
      totalClasses: Object.keys(studentsByClass).length
    },
    teachers: {
      total: Number(teachersCountSnap?.data().count ?? 0)
    },
    attendance: {
      date: today,
      staffPresent,
      staffAbsent,
      staffMarked: staffPresent + staffAbsent,
      studentPresent,
      studentAbsent
    },
    fee: {
      summary: {
        academicYearId: activeYear.id || "default",
        totalFeeAmount,
        totalPaidAmount,
        totalDueAmount,
        totalDueStudents,
        collectedToday,
        classWiseDue,
        topDueCases: topDueCases.slice(0, 10)
      }
    },
    notices: {
      recent:
        noticesSnap?.docs.map((doc) => {
          const d = doc.data() as Record<string, unknown>;
          return {
            title: String(d.title || d.topic || "Notice").slice(0, 120),
            date: toIsoDate(d.createdAt),
            target: String(d.target || d.audience || "all")
          };
        }) ?? []
    },
    pendingApprovals: Number(pendingApprovalsSnap?.data().count ?? 0)
  };

  liveContextCache.set(cacheKey, { data: context, expiresAt: Date.now() + CONTEXT_CACHE_TTL_MS });
  return context;
}
