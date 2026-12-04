import { adminDb } from "@/lib/firebaseAdmin";
import { requirePermission, json } from "@/lib/apiUtils";
import { firestoreQuotaResponse, isFirestoreQuotaPaused } from "@/lib/firebaseErrors";
import { logFirestoreRead, readLimit } from "@/lib/firestoreReadLogger";
import { cached } from "@/lib/serverCache";
// GET /api/admin/finance/defaulters?class=X – students with outstanding dues.
export async function GET(req: Request) {
  const token = await requirePermission(req, "fees.view");
  if (!token) return json({ ok: false, error: "Access denied" }, { status: 403 });

  if (isFirestoreQuotaPaused()) {
    return firestoreQuotaResponse();
  }

  const { searchParams } = new URL(req.url);
  const classFilter = searchParams.get("classId") || searchParams.get("class") || "";
  const sectionFilter = searchParams.get("sectionId") || searchParams.get("section") || "";
  const branchId = searchParams.get("branchId") || "";
  const schoolId = searchParams.get("schoolId") || "";
  const academicYearId = searchParams.get("academicYearId") || "";
  const q = (searchParams.get("q") || "").trim().toLowerCase();
  const pageSize = readLimit(searchParams.get("pageSize") ?? searchParams.get("limit"), 100, 1000);
  const cursor = searchParams.get("cursor")?.trim() || "";

  const db = adminDb();
  // The list changes only when fees change; 60s is short enough for a finance
  // page and avoids re-reading the summary collection on every tab focus.
  const cacheKey = new URL(req.url).search || "all";
  const payload = await cached("admin:finance:defaulters", cacheKey, 60_000, async () => {
    let query: FirebaseFirestore.Query = db.collection("studentFeeSummaries");
    if (academicYearId) query = query.where("academicYearId", "==", academicYearId);
    else if (schoolId) query = query.where("schoolId", "==", schoolId);
    const snap = await query.limit(1000).get();
    logFirestoreRead("FinanceDefaultersAPI", "studentFeeSummaries", snap, { schoolId, branchId, academicYearId, classFilter, sectionFilter, pageSize });
    const today = new Date();
    const defaulterList: {
      id: string;
      studentName: string;
      className: string;
      section: string;
      admissionNumber: string;
      totalFee: number;
      totalPaid: number;
      totalDue: number;
      lastPaymentDate: string | null;
      daysOverdue: number;
    }[] = [];

    const filteredDocs = snap.docs
      .filter((doc) => {
        const data = doc.data();
        const balanceDue = Math.max(0, Number(data.dueAmount) || 0);
        const matchesQuery =
          !q ||
          String(data.studentName || "").toLowerCase().includes(q) ||
          String(data.admissionNumber || "").toLowerCase().includes(q);
        return balanceDue > 0
          && String(data.feeStatus || "") !== "paid"
          && (!schoolId || String(data.schoolId || "") === schoolId)
          && (!branchId || String(data.branchId || "") === branchId)
          && (!academicYearId || String(data.academicYearId || "") === academicYearId)
          && (!classFilter || String(data.classId || data.className || "") === classFilter)
          && (!sectionFilter || String(data.sectionId || data.sectionName || "") === sectionFilter)
          && matchesQuery;
      })
      .sort((left, right) => (Number(right.data().dueAmount) || 0) - (Number(left.data().dueAmount) || 0));
    const startIndex = cursor ? Math.max(0, filteredDocs.findIndex((doc) => doc.id === cursor) + 1) : 0;
    const pageDocs = filteredDocs.slice(startIndex, startIndex + pageSize);
    pageDocs.forEach((d: any) => {
      const s = d.data();
      const totalDue = Math.max(0, Number(s.dueAmount) || 0);
      if (totalDue <= 0) return;

      const lastDate = s.lastPaymentDate?.toDate?.().toISOString() || s.lastPaymentDate || null;
      const daysOverdue = lastDate
        ? Math.floor((today.getTime() - new Date(lastDate).getTime()) / (1000 * 60 * 60 * 24))
        : 0;

      defaulterList.push({
        id: String(s.studentId || d.id),
        studentName: String(s.studentName || ""),
        className: String(s.className || s.classId || "—"),
        section: String(s.sectionName || s.sectionId || ""),
        admissionNumber: String(s.admissionNumber || ""),
        totalFee: Math.max(0, Number(s.totalFee) || 0),
        totalPaid: Math.max(0, Number(s.totalPaid) || 0),
        totalDue,
        lastPaymentDate: lastDate,
        daysOverdue
      });
    });

    const nextCursor = startIndex + pageSize < filteredDocs.length && pageDocs.length > 0 ? pageDocs[pageDocs.length - 1].id : null;
    return { ok: true, data: defaulterList, pageSize, nextCursor, hasMore: Boolean(nextCursor) };
  });
  return json(payload);
}

