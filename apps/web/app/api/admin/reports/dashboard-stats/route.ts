import { NextRequest } from 'next/server';
import { AggregateField } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebaseAdmin";
import { requirePermission, json } from "@/lib/apiUtils";
import { logFirestoreAggregateRead } from "@/lib/firestoreReadLogger";
import { firestoreErrorResponse, firestoreQuotaResponse, isFirestoreQuotaPaused } from "@/lib/firebaseErrors";
import { getCached, setCached } from "@/lib/serverCache";

export const dynamic = "force-dynamic";

const DASHBOARD_CACHE = "admin:reports:dashboard-stats";
const DASHBOARD_CACHE_TTL_MS = 60_000;

/**
 * GET /api/admin/reports/dashboard-stats
 * Get dashboard statistics
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await requirePermission(request, "reports.view");
    if (!auth) return json({ success: false, error: "Unauthorized" }, { status: 401 });

    if (isFirestoreQuotaPaused()) {
      return firestoreQuotaResponse();
    }

    const cachedPayload = getCached<Record<string, unknown>>(DASHBOARD_CACHE, "default");
    if (cachedPayload) return json(cachedPayload);

    const db = adminDb();
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

    // Fee aggregates scoped to the active academic year so old-year summary
    // docs can't skew the stats (matches admin + finance dashboards).
    const activeYearSnap = await db.collection("academic_years").where("isActive", "==", true).limit(1).get().catch(() => null);
    const activeYearId = activeYearSnap?.docs[0]?.id ?? "";
    const scopedSummaries = activeYearId
      ? db.collection("studentFeeSummaries").where("academicYearId", "==", activeYearId)
      : db.collection("studentFeeSummaries");

    // Strict-read stats: every figure below is a count()/aggregate (billed per
    // 1,000 index entries), never a document scan.
    const [
      studentsCountSnap,
      feeTotalsSnap,
      studentsWithOutstandingSnap,
      approvedConcessionsSnap,
      pendingConcessionsCountSnap,
      feeCollectedSnap,
      monthlyCollectionSnap
    ] = await Promise.all([
      db.collection("students").count().get(),
      scopedSummaries.aggregate({
        totalFeeAmount: AggregateField.sum("totalFee"),
        totalFeeDue: AggregateField.sum("dueAmount"),
        totalPaid: AggregateField.sum("totalPaid")
      }).get().catch(() => null),
      scopedSummaries.where("dueAmount", ">", 0).count().get().catch(() => null),
      db.collection("concessions")
        .where("status", "==", "approved")
        .where("isActive", "==", true)
        .aggregate({
          count: AggregateField.count(),
          amount: AggregateField.sum("concessionAmount")
        })
        .get()
        .catch(() => null),
      db.collection("concessions").where("status", "==", "pending").count().get().catch(() => null),
      (activeYearId
        ? db.collection("financeSummaries").where("academicYearId", "==", activeYearId)
        : db.collection("financeSummaries")
      ).aggregate({
        totalFeeCollected: AggregateField.sum("totalIncome")
      }).get().catch(() => null),
      db.collection("payments")
        .where("status", "==", "completed")
        .where("createdAt", ">=", monthStart)
        .where("createdAt", "<=", monthEnd)
        .aggregate({ total: AggregateField.sum("amountPaid") })
        .get()
        .catch(() => null)
    ]);

    logFirestoreAggregateRead("DashboardStatsAPI", "students", { operation: "count" });
    logFirestoreAggregateRead("DashboardStatsAPI", "studentFeeSummaries", { operation: "sum-total-due-paid" });
    logFirestoreAggregateRead("DashboardStatsAPI", "studentFeeSummaries", { operation: "count-outstanding", field: "dueAmount" });
    logFirestoreAggregateRead("DashboardStatsAPI", "concessions", { operation: "approved-active-count-sum" });
    logFirestoreAggregateRead("DashboardStatsAPI", "concessions", { operation: "pending-count" });
    logFirestoreAggregateRead("DashboardStatsAPI", "payments", { operation: "monthly-collection-sum" });

    const totalStudents = Number(studentsCountSnap.data().count || 0);
    const feeTotals = (feeTotalsSnap?.data() ?? {}) as Record<string, unknown>;
    const totalFeeAmount = Number(feeTotals.totalFeeAmount || 0);
    const totalFeeDue = Number(feeTotals.totalFeeDue || 0);
    const totalFeeCollected = Number(feeCollectedSnap?.data().totalFeeCollected || feeTotals.totalPaid || 0);
    const totalFeeOutstanding = totalFeeDue;
    const studentsWithOutstandingFees = Number(studentsWithOutstandingSnap?.data().count || 0);
    const averageAnnualFee = totalStudents > 0 ? totalFeeAmount / totalStudents : 0;
    const studentsWithConcession = Number(approvedConcessionsSnap?.data().count || 0);
    const totalConcessionAmount = Number(approvedConcessionsSnap?.data().amount || 0);
    const pendingApprovals = Number(pendingConcessionsCountSnap?.data().count || 0);
    const monthlyCollection = Number(monthlyCollectionSnap?.data().total || 0);

    const averageConcession =
      studentsWithConcession > 0
        ? (totalConcessionAmount / studentsWithConcession).toFixed(2)
        : 0;

    // If any aggregate failed (e.g. missing composite index), flag degraded so
    // the UI never presents zeros as fact. See BUG-002.
    const degraded =
      feeTotalsSnap === null ||
      studentsWithOutstandingSnap === null ||
      feeCollectedSnap === null ||
      monthlyCollectionSnap === null ||
      approvedConcessionsSnap === null ||
      pendingConcessionsCountSnap === null;

    const payload = {
      success: true,
      degraded,
      data: {
        totalStudents,
        totalFeeAmount,
        totalFeeDue,
        totalFeeCollected,
        totalFeeOutstanding,
        studentsWithOutstandingFees,
        averageAnnualFee,
        // Legacy concession metrics preserved for backward compatibility
        studentsWithConcession,
        totalConcessionAmount,
        pendingApprovals,
        monthlyCollection,
        averageConcession
      }
    };
    setCached(DASHBOARD_CACHE, "default", payload, DASHBOARD_CACHE_TTL_MS);
    return json(payload);
  } catch (error) {
    console.error('Error getting dashboard stats:', error);
    return firestoreErrorResponse(error, 'Failed to get stats');
  }
}

