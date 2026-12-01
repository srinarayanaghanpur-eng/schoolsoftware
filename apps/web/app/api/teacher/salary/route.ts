import { NextResponse } from "next/server";
import { serializeDoc, requireTeacher } from "@/lib/apiUtils";
import { adminDb } from "@/lib/firebaseAdmin";
import { requirePortalFeature } from "@/lib/portalConfigServer";
import { normalizeSalaryReport, type SalaryReport } from "@sri-narayana/shared";

export async function GET(req: Request) {
  try {
    const decodedToken = await requireTeacher(req);
    if (!decodedToken) {
      return NextResponse.json({ ok: false, error: "Authentication required" }, { status: 401 });
    }
    const disabled = await requirePortalFeature((c) => c.portals.teacherPortal && c.teacherTabs.salary && c.modules.payroll);
    if (disabled) return disabled;

    const month = new URL(req.url).searchParams.get("month") ?? new Date().toISOString().slice(0, 7);
    const db = adminDb();

    let teacherId = typeof decodedToken.teacherId === "string" ? decodedToken.teacherId : "";
    if (!teacherId) {
      const userSnap = await db.collection("users").doc(decodedToken.uid).get();
      teacherId = String((userSnap.data() as Record<string, unknown> | undefined)?.teacherId || "");
    }
    const lookupIds = Array.from(new Set([teacherId, decodedToken.uid].filter(Boolean)));

    const snapshot = await db
      .collection("salary_reports")
      .where("teacherId", "in", lookupIds)
      .where("month", "==", month)
      .get();

    // Safety formula re-applied so legacy stored reports can never show a
    // fully-absent month as full salary (see salaryService safety totals).
    const reports = snapshot.docs.map((doc) => normalizeSalaryReport(serializeDoc<SalaryReport>(doc)));

    return NextResponse.json({ ok: true, reports });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load salary reports";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
