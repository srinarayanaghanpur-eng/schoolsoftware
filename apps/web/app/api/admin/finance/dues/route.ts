import { adminDb } from "@/lib/firebaseAdmin";
import { requirePermission, json } from "@/lib/apiUtils";
import { firestoreQuotaResponse, isFirestoreQuotaPaused } from "@/lib/firebaseErrors";
import { logFirestoreRead, readLimit } from "@/lib/firestoreReadLogger";
// GET /api/admin/finance/dues — outstanding fees grouped by class.
export async function GET(req: Request) {
  const token = await requirePermission(req, "fees.view");
  if (!token) return json({ ok: false, error: "Access denied" }, { status: 403 });

  if (isFirestoreQuotaPaused()) {
    return firestoreQuotaResponse();
  }

  const { searchParams } = new URL(req.url);
  const branchId = searchParams.get("branchId") || "";
  const schoolId = searchParams.get("schoolId") || "";
  const academicYearId = searchParams.get("academicYearId") || "";
  const classFilter = searchParams.get("classId") || searchParams.get("class") || "";
  const sectionFilter = searchParams.get("sectionId") || searchParams.get("section") || "";
  const rawBasis = searchParams.get("dueBasis") || "full_outstanding";
  const dueBasis: "current_month" | "till_this_month" | "full_outstanding" =
    rawBasis === "current_month" || rawBasis === "till_this_month" ? rawBasis : "full_outstanding";
  // Default 100 for dues register; exports/reports may request more explicitly (up to 2000).
  const pageSize = readLimit(searchParams.get("limit") ?? searchParams.get("pageSize"), 100, 2000);
  const cursor = searchParams.get("cursor")?.trim() || "";

  const db = adminDb();

  // Compute academic-year month progress (Apr = 1 .. Mar = 12) for 3-tier due basis.
  const now = new Date();
  const calMonth = now.getMonth() + 1; // 1..12
  const currentYearMonth = `${now.getFullYear()}-${String(calMonth).padStart(2, "0")}`;
  const elapsedMonths = calMonth >= 4 ? calMonth - 3 : calMonth + 9; // Apr->1 .. Mar->12

  // Optional installment plans keyed by studentId when filtering by Current Month / Till This Month.
  const installmentsByStudent = new Map<string, Array<{ dueDate: string; amount: number; paidAmount: number; status: string }>>();
  if (dueBasis !== "full_outstanding") {
    let instQ: FirebaseFirestore.Query = db.collection("installment_plans");
    if (academicYearId) instQ = instQ.where("academicYearId", "==", academicYearId);
    const instSnap = await instQ.limit(1000).get();
    instSnap.docs.forEach((doc) => {
      const row = doc.data();
      const sid = String(row.studentId || "");
      if (!sid) return;
      const list = installmentsByStudent.get(sid) ?? [];
      list.push({
        dueDate: String(row.dueDate || ""),
        amount: Math.max(0, Number(row.amount) || 0),
        paidAmount: Math.max(0, Number(row.paidAmount) || 0),
        status: String(row.status || "pending")
      });
      installmentsByStudent.set(sid, list);
    });
  }

  const endOfCurrentMonth = `${now.getFullYear()}-${String(calMonth).padStart(2, "0")}-31`;
  const startOfCurrentMonth = `${now.getFullYear()}-${String(calMonth).padStart(2, "0")}-01`;

  const computeEffectiveDue = (docId: string, data: FirebaseFirestore.DocumentData): number => {
    const fullDue = Math.max(0, Number(data.dueAmount) || 0);
    if (fullDue <= 0 || dueBasis === "full_outstanding") return fullDue;

    const studentId = String(data.studentId || docId);
    const plans = installmentsByStudent.get(studentId);
    if (plans && plans.length > 0) {
      const matched = plans.filter((p) => {
        if (p.status === "paid") return false;
        if (!p.dueDate) return true;
        return dueBasis === "current_month"
          ? p.dueDate >= startOfCurrentMonth && p.dueDate <= endOfCurrentMonth
          : p.dueDate <= endOfCurrentMonth;
      });
      const planDue = matched.reduce((sum, p) => sum + Math.max(0, p.amount - p.paidAmount), 0);
      return Math.min(fullDue, Math.round(planDue));
    }

    const totalFee = Math.max(0, Number(data.totalFee) || fullDue + (Number(data.totalPaid) || 0));
    const totalPaid = Math.max(0, Number(data.totalPaid) || 0);
    if (dueBasis === "till_this_month") {
      const accruedTarget = Math.round((totalFee * elapsedMonths) / 12);
      return Math.min(fullDue, Math.max(0, accruedTarget - totalPaid));
    }
    // current_month: monthly share capped by remaining fullDue
    const monthlySlice = Math.round(totalFee / 12);
    return Math.min(fullDue, Math.max(0, monthlySlice));
  };

  const matchesScope = (docId: string, data: FirebaseFirestore.DocumentData) => {
    const balanceDue = computeEffectiveDue(docId, data);
    return balanceDue > 0
      && data.deleted !== true
      && data.active !== false
      && String(data.feeStatus || "") !== "paid"
      && (!schoolId || String(data.schoolId || "") === schoolId)
      && (!branchId || String(data.branchId || "") === branchId)
      && (!academicYearId || String(data.academicYearId || "") === academicYearId)
      && (!classFilter || String(data.classId || data.className || "") === classFilter)
      && (!sectionFilter || String(data.sectionId || data.sectionName || "") === sectionFilter);
  };

  let baseQuery: FirebaseFirestore.Query = db.collection("studentFeeSummaries").where("dueAmount", ">", 0);
  if (academicYearId) baseQuery = baseQuery.where("academicYearId", "==", academicYearId);
  else if (schoolId) baseQuery = baseQuery.where("schoolId", "==", schoolId);

  const allScopedSnap = await baseQuery.limit(2000).get();
  logFirestoreRead("FinanceDuesAPI", "studentFeeSummaries", allScopedSnap, { schoolId, branchId, academicYearId, classFilter, sectionFilter, pageSize, dueBasis });
  const allFilteredDocs = allScopedSnap.docs
    .filter((doc) => matchesScope(doc.id, doc.data()))
    .sort((left, right) => computeEffectiveDue(right.id, right.data()) - computeEffectiveDue(left.id, left.data()));

  const grandTotalDue = allFilteredDocs.reduce((sum, doc) => sum + computeEffectiveDue(doc.id, doc.data()), 0);
  const totalStudentsWithDues = allFilteredDocs.length;

  const startIndex = cursor ? Math.max(0, allFilteredDocs.findIndex((doc) => doc.id === cursor) + 1) : 0;
  const pageDocs = allFilteredDocs.slice(startIndex, startIndex + pageSize);
  const nextCursor = startIndex + pageSize < allFilteredDocs.length && pageDocs.length > 0 ? pageDocs[pageDocs.length - 1].id : null;

  const byClass = new Map<string, { className: string; studentCount: number; totalDue: number; students: { id: string; name: string; phone: string; parentName: string; due: number; fullDue: number }[] }>();
  let pageTotalDue = 0;

  // Legacy summaries may lack phone — backfill from student docs in one batch.
  const missingIds = pageDocs
    .filter((doc) => !doc.data().phone)
    .map((doc) => String(doc.data().studentId || doc.id))
    .filter(Boolean);
  const studentById = new Map<string, FirebaseFirestore.DocumentData>();
  for (let i = 0; i < missingIds.length; i += 30) {
    const refs = missingIds.slice(i, i + 30).map((id) => db.collection("students").doc(id));
    const snaps = await db.getAll(...refs);
    snaps.forEach((s) => { if (s.exists) studentById.set(s.id, s.data() || {}); });
  }

  pageDocs.forEach((d) => {
    const s = d.data();
    const due = computeEffectiveDue(d.id, s);
    const fullDue = Math.max(0, Number(s.dueAmount) || 0);
    if (due <= 0) return;
    pageTotalDue += due;
    const cls = String(s.className || s.classId || "—");
    const entry = byClass.get(cls) ?? { className: cls, studentCount: 0, totalDue: 0, students: [] };
    const student = studentById.get(String(s.studentId || d.id)) || {};
    entry.studentCount += 1;
    entry.totalDue += due;
    entry.students.push({
      id: String(s.studentId || d.id),
      name: String(s.studentName || student.studentName || ""),
      phone: String(s.phone || student.phone || student.fatherPhone || ""),
      parentName: String(s.fatherName || student.fatherName || student.motherName || ""),
      due,
      fullDue
    });
    byClass.set(cls, entry);
  });

  const classes = Array.from(byClass.values()).sort((a, b) => a.className.localeCompare(b.className));
  return json({ ok: true, dueBasis, currentYearMonth, elapsedMonths, classes, grandTotalDue, pageTotalDue, studentsWithDues: totalStudentsWithDues, shownStudents: pageDocs.length, pageSize, nextCursor, hasMore: Boolean(nextCursor), truncated: Boolean(nextCursor) });
}

