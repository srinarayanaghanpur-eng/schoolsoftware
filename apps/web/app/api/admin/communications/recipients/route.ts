import { adminDb } from "@/lib/firebaseAdmin";
import { errorMessage, json, requirePermission } from "@/lib/apiUtils";
import { normalizePhone } from "@/lib/communications";

export const dynamic = "force-dynamic";

type StudentRow = {
  studentId: string;
  studentName: string;
  parentName: string;
  admissionNumber: string;
  className: string;
  section: string;
  phone: string;
  dueAmount: number;
  feeStatus: string;
};

/**
 * GET /api/admin/communications/recipients?class=6&section=A&duesOnly=1&academicYearId=...
 * Returns active students with a usable phone number for bulk messaging.
 */
export async function GET(req: Request) {
  const auth = await requirePermission(req, "communication.view");
  if (!auth) return json({ ok: false, error: "Access denied" }, { status: 403 });

  const { searchParams } = new URL(req.url);
  const className = String(searchParams.get("class") || "").trim();
  const section = String(searchParams.get("section") || "").trim();
  const academicYearId = String(searchParams.get("academicYearId") || "").trim();
  const duesOnly = searchParams.get("duesOnly") === "1" || searchParams.get("duesOnly") === "true";

  try {
    let query: FirebaseFirestore.Query = adminDb().collection("students");
    if (academicYearId) query = query.where("academicYearId", "==", academicYearId);
    if (className) query = query.where("class", "==", className);
    if (className && section) query = query.where("section", "==", section);

    const snap = await query.limit(500).get();
    const recipients: StudentRow[] = snap.docs
      .filter((doc) => {
        const d = doc.data() as Record<string, unknown>;
        const status = String(d.status ?? "active").toLowerCase();
        if (status !== "active" || d.deleted === true) return false;
        if (duesOnly && Math.max(0, Number(d.totalFeesDue ?? 0)) <= 0) return false;
        return true;
      })
      .map((doc) => {
        const data = doc.data() as Record<string, unknown>;
        const phone = String(
          data.parentMobile || data.phone || data.fatherPhone || data.motherPhone || data.guardianPhone || ""
        );
        return {
          studentId: doc.id,
          studentName: String(data.studentName || data.name || ""),
          parentName: String(data.parentName || data.fatherName || data.motherName || data.guardianName || ""),
          admissionNumber: String(data.admissionNumber || ""),
          className: String(data.class || data.className || ""),
          section: String(data.section || ""),
          phone,
          dueAmount: Math.max(0, Number(data.totalFeesDue ?? 0)),
          feeStatus: String(data.feeStatus || "pending")
        };
      })
      .filter((row) => Boolean(row.studentName) && normalizePhone(row.phone).length >= 10)
      .sort((a, b) => a.studentName.localeCompare(b.studentName));

    return json({ ok: true, recipients });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Unable to load recipients") }, { status: 500 });
  }
}
