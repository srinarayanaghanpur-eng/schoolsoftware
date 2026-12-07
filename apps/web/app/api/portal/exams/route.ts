import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import {
  authorizePortalRequest,
  getPortalLinkedStudents,
  verifyStudentLinked
} from "@/lib/portalHelpers";
import { requirePortalFeature } from "@/lib/portalConfigServer";

export async function GET(req: Request) {
  const access = await authorizePortalRequest(req);
  if (!access.ok) {
    return NextResponse.json(
      { ok: false, error: access.status === 401 ? "Authentication required" : "Portal access denied" },
      { status: access.status }
    );
  }
  const disabled = await requirePortalFeature((c) => c.portals.parentPortal && c.parentTabs.exams);
  if (disabled) return disabled;
  const { token } = access;

  const db = adminDb();
  const { searchParams } = new URL(req.url);
  const requestedStudentId = searchParams.get("studentId");

  const linkedStudents = await getPortalLinkedStudents(token);
  if (linkedStudents.length === 0) {
    return NextResponse.json({ ok: false, error: "No student linked" }, { status: 404 });
  }
  if (requestedStudentId && !linkedStudents.some((s) => s.id === requestedStudentId)) {
    return NextResponse.json({ ok: false, error: "Access denied" }, { status: 403 });
  }

  const studentId = requestedStudentId || linkedStudents[0].id;

  const valid = await verifyStudentLinked(token, studentId);
  if (!valid) {
    return NextResponse.json({ ok: false, error: "Access denied" }, { status: 403 });
  }

  const studentSnap = await db.collection("students").doc(studentId).get();
  if (!studentSnap.exists) return NextResponse.json({ ok: false, error: "Student not found" }, { status: 404 });
  const s = studentSnap.data() as Record<string, unknown>;

  const marksSnap = await db.collection("exam_marks").where("studentId", "==", studentId).limit(500).get();
  const examIds = [...new Set(marksSnap.docs.map((d) => String(d.data().examId || "")).filter(Boolean))].slice(0, 50);

  const examsMap = new Map<string, { name: string; status: string; examType: string; startDate?: string; endDate?: string; className: string }>();
  if (examIds.length > 0) {
    const examDocs = await db.getAll(...examIds.map((eid) => db.collection("exams").doc(eid)));
    examDocs.forEach((ex) => {
      if (ex.exists) {
        const d = ex.data() as Record<string, unknown>;
        if (d.status !== "published") return;
        examsMap.set(ex.id, {
          name: (d.name as string) || "",
          status: (d.status as string) || "",
          examType: (d.examType as string) || "",
          startDate: d.startDate ? String(d.startDate) : undefined,
          endDate: d.endDate ? String(d.endDate) : undefined,
          className: (d.className as string) || ""
        });
      }
    });
  }

  const allExams = await db.collection("exams")
    .where("className", "==", String(s.class || ""))
    .orderBy("startDate", "asc")
    .limit(200)
    .get();

  const publishedExams = allExams.docs.filter((doc) => (doc.data() as Record<string, unknown>).status === "published");

  const timetable = publishedExams.map((doc) => {
    const d = doc.data() as Record<string, unknown>;
    return {
      id: doc.id,
      name: d.name || "",
      examType: d.examType || "",
      status: d.status || "",
      startDate: d.startDate ? String(d.startDate) : "",
      endDate: d.endDate ? String(d.endDate) : "",
    };
  });

  const marks = marksSnap.docs
    .filter((d) => examsMap.has(String(d.data().examId || "")))
    .map((d) => {
      const m = d.data();
      const exam = examsMap.get(String(m.examId || ""));
      return {
        id: d.id,
        examId: m.examId,
        examName: exam?.name || "",
        examStatus: exam?.status || "",
        subject: m.subject || "",
        marksObtained: m.marksObtained || 0,
        maxMarks: m.maxMarks || 0,
        grade: m.grade || "",
        remarks: m.remarks || "",
      };
    });

  const subjectPerformance: Record<string, { total: number; obtained: number; count: number }> = {};
  marks.forEach((m) => {
    if (!subjectPerformance[m.subject]) subjectPerformance[m.subject] = { total: 0, obtained: 0, count: 0 };
    subjectPerformance[m.subject].total += m.maxMarks;
    subjectPerformance[m.subject].obtained += m.marksObtained;
    subjectPerformance[m.subject].count += 1;
  });

  return NextResponse.json({
    ok: true,
    timetable,
    marks,
    subjectPerformance: Object.entries(subjectPerformance).map(([subject, data]) => ({
      subject,
      total: data.total,
      obtained: data.obtained,
      percentage: data.total > 0 ? Math.round((data.obtained / data.total) * 100) : 0,
      exams: data.count,
    })),
    exams: publishedExams.map((doc) => {
      const d = doc.data() as Record<string, unknown>;
      return {
        id: doc.id,
        name: d.name || "",
        examType: d.examType || "",
        className: (d.className as string) || "",
        startDate: d.startDate ? String(d.startDate) : "",
        endDate: d.endDate ? String(d.endDate) : "",
        timetable: (d.timetable as unknown[]) || []
      };
    })
  });
}
