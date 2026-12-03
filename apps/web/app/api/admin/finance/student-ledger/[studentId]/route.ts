import { NextRequest } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { json, requirePermission, serializeDoc } from "@/lib/apiUtils";
import { logFirestoreRead } from "@/lib/firestoreReadLogger";
import { buildSafeLedgerSummary } from "@/lib/feeLedgerHelpers";
import { getSchoolId } from "@/lib/schoolScope";

export const dynamic = "force-dynamic";

function createdMillis(doc: Record<string, unknown>): number {
  const raw = doc.paymentDate ?? doc.createdAt;
  if (!raw) return 0;
  if (typeof raw === "object" && raw !== null && "_seconds" in raw) {
    return Number((raw as { _seconds: number })._seconds) * 1000;
  }
  const ms = new Date(String(raw)).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * GET /api/admin/finance/student-ledger/[studentId]
 * Least-privilege financial ledger summary, fee heads, concessions, and payment history.
 * Requires `fees.view` and enforces active school scoping; never exposes PII (Aadhaar/phone/email).
 */
export async function GET(request: NextRequest, { params }: { params: { studentId: string } }) {
  const auth = await requirePermission(request, "fees.view");
  if (!auth) return json({ ok: false, error: "Access denied" }, { status: 403 });

  const studentId = String(params.studentId ?? "").trim();
  if (!studentId) {
    return json({ ok: false, error: "Student ID is required" }, { status: 400 });
  }

  try {
    const db = adminDb();
    const schoolId = getSchoolId(auth);
    const academicYearId = request.nextUrl.searchParams.get("academicYearId") || "";

    const studentSnap = await db.collection("students").doc(studentId).get();
    if (!studentSnap.exists) {
      return json({ ok: false, error: "Student not found" }, { status: 404 });
    }

    const student = serializeDoc<Record<string, unknown>>(studentSnap);
    if (student.schoolId && String(student.schoolId) !== schoolId) {
      return json({ ok: false, error: "Access denied" }, { status: 403 });
    }

    const [paySnap, concSnap] = await Promise.all([
      db.collection("payments").where("studentId", "==", studentId).limit(100).get(),
      db.collection("concessions").where("studentId", "==", studentId).limit(50).get()
    ]);

    logFirestoreRead("StudentLedgerAPI", "payments", paySnap, { studentId, academicYearId, schoolId });

    let payments = paySnap.docs.map((doc) => serializeDoc<Record<string, unknown>>(doc));
    let concessions = concSnap.docs.map((doc) => serializeDoc<Record<string, unknown>>(doc));

    if (academicYearId) {
      payments = payments.filter((p) => !p.academicYearId || p.academicYearId === academicYearId);
      concessions = concessions.filter((c) => !c.academicYearId || c.academicYearId === academicYearId);
    }

    payments.sort((a, b) => createdMillis(b) - createdMillis(a));

    const summary = buildSafeLedgerSummary(student, payments, concessions);

    return json({
      ok: true,
      summary,
      payments,
      concessions
    });
  } catch (error) {
    console.error("[StudentLedgerAPI] Error:", error);
    return json({ ok: false, error: "Unable to load student fee ledger" }, { status: 500 });
  }
}
