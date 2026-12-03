import { AggregateField } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebaseAdmin";
import { json, requirePermission } from "@/lib/apiUtils";
import { firestoreErrorResponse, firestoreQuotaResponse, isFirestoreQuotaPaused } from "@/lib/firebaseErrors";
import { getSchoolId } from "@/lib/schoolScope";
import { getCached, setCached } from "@/lib/serverCache";
import { classifyStaffCategory, type StaffLike } from "@/lib/staffCategory";

export const dynamic = "force-dynamic";

const OVERVIEW_CACHE_KEY = "admin:reports:overview-360";
const OVERVIEW_CACHE_TTL_MS = 60_000;

/**
 * GET /api/admin/reports/overview-360
 * Cross-module executive KPI snapshot for Reports Hub 360°.
 */
export async function GET(req: Request) {
  const token = await requirePermission(req, "reports.view");
  if (!token) {
    return json({ ok: false, error: "Access denied" }, { status: 403 });
  }

  if (isFirestoreQuotaPaused()) {
    return firestoreQuotaResponse();
  }

  const url = new URL(req.url);
  const requestedYearId = (url.searchParams.get("academicYearId") || "").trim();
  const schoolId = getSchoolId(token);

  try {
    const db = adminDb();
    let academicYearId = requestedYearId;
    if (!academicYearId) {
      const activeYearSnap = await db.collection("academic_years").where("isActive", "==", true).limit(1).get().catch(() => null);
      academicYearId = activeYearSnap?.docs[0]?.id ?? "";
    }

    const cacheSubKey = `${schoolId}:${academicYearId || "all"}`;
    const cached = getCached<Record<string, unknown>>(OVERVIEW_CACHE_KEY, cacheSubKey);
    if (cached) {
      return json(cached);
    }

    const scopedSummaries = academicYearId
      ? db.collection("studentFeeSummaries").where("academicYearId", "==", academicYearId)
      : db.collection("studentFeeSummaries");

    const scopedExams = academicYearId
      ? db.collection("exams").where("academicYearId", "==", academicYearId)
      : db.collection("exams");

    const [
      studentsCountSnap,
      driversCountSnap,
      teachersSnap,
      feeAggSnap,
      pendingApprovalsSnap,
      cancelledPaymentsSnap,
      rejectedExpensesSnap,
      examsCountSnap,
      publishedExamsCountSnap,
      biometricLogsCountSnap
    ] = await Promise.all([
      db.collection("students").count().get().catch(() => null),
      db.collection("drivers").count().get().catch(() => null),
      db.collection("teachers").limit(300).get().catch(() => null),
      scopedSummaries
        .aggregate({
          totalFee: AggregateField.sum("totalFee"),
          totalPaid: AggregateField.sum("totalPaid"),
          dueAmount: AggregateField.sum("dueAmount")
        })
        .get()
        .catch(() => null),
      db.collection("approval_requests").where("status", "==", "pending").count().get().catch(() => null),
      db.collection("payments").where("status", "==", "cancelled").count().get().catch(() => null),
      db.collection("expenses").where("status", "==", "rejected").count().get().catch(() => null),
      scopedExams.count().get().catch(() => null),
      scopedExams.where("status", "==", "published").count().get().catch(() => null),
      db.collection("biometric_logs").count().get().catch(() => null)
    ]);

    let teachingCount = 0;
    let driverTaggedInTeachers = 0;
    let supportCount = 0;
    if (teachersSnap) {
      for (const doc of teachersSnap.docs) {
        const cat = classifyStaffCategory(doc.data() as StaffLike);
        if (cat === "driver") driverTaggedInTeachers += 1;
        else if (cat === "support") supportCount += 1;
        else teachingCount += 1;
      }
    }

    const feeData = (feeAggSnap?.data() ?? {}) as Record<string, unknown>;
    const totalFee = Number(feeData.totalFee || 0);
    const totalPaid = Number(feeData.totalPaid || 0);
    const totalDue = Number(feeData.dueAmount || 0);
    const collectionRatePct = totalFee > 0 ? Math.min(100, Math.round((totalPaid / totalFee) * 100)) : 0;

    const degraded =
      studentsCountSnap === null ||
      feeAggSnap === null ||
      examsCountSnap === null;

    const payload = {
      ok: true,
      degraded,
      academicYearId: academicYearId || null,
      snapshot: {
        totalStudents: Number(studentsCountSnap?.data().count || 0),
        teachingStaff: teachingCount,
        driversCount: Math.max(Number(driversCountSnap?.data().count || 0), driverTaggedInTeachers),
        supportStaff: supportCount,
        totalFee,
        totalPaid,
        totalDue,
        collectionRatePct,
        pendingApprovals: Number(pendingApprovalsSnap?.data().count || 0),
        cancelledPayments: Number(cancelledPaymentsSnap?.data().count || 0),
        rejectedExpenses: Number(rejectedExpensesSnap?.data().count || 0),
        totalExams: Number(examsCountSnap?.data().count || 0),
        publishedExams: Number(publishedExamsCountSnap?.data().count || 0),
        biometricPunchesTotal: Number(biometricLogsCountSnap?.data().count || 0)
      }
    };

    setCached(OVERVIEW_CACHE_KEY, cacheSubKey, payload, OVERVIEW_CACHE_TTL_MS);
    return json(payload);
  } catch (error) {
    return firestoreErrorResponse(error, "Unable to build 360-degree overview");
  }
}
