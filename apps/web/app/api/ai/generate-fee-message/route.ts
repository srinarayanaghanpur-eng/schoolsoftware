import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { requirePermission } from "@/lib/apiUtils";
import { aiLog } from "@/lib/ai/aiLogger";
import { AI_PERMISSIONS } from "@/lib/ai/aiPermissions";
import { FEE_REMINDER_TEMPLATE } from "@/lib/ai/aiPrompts";
import { resolveActiveAcademicYear } from "@/lib/ai/liveContext";
import { resolveFeeState } from "@/lib/feeModel";
import { getSchoolId } from "@/lib/schoolScope";
import { checkQuotaBeforeOp } from "@/lib/quota/firebaseQuotaGuard";

async function findStudentDoc(db: FirebaseFirestore.Firestore, queryOrId: string) {
  const clean = queryOrId.trim();
  const byId = await db.collection("students").doc(clean).get();
  if (byId.exists) return byId;

  const byAdmission = await db.collection("students").where("admissionNumber", "==", clean).limit(1).get();
  if (!byAdmission.empty) return byAdmission.docs[0];

  const byUpper = await db.collection("students").where("admissionNumber", "==", clean.toUpperCase()).limit(1).get();
  if (!byUpper.empty) return byUpper.docs[0];

  const kw = clean.toLowerCase().split(/\s+/)[0];
  if (kw) {
    const byKw = await db.collection("students").where("searchKeywords", "array-contains", kw).limit(10).get().catch(() => null);
    if (byKw && !byKw.empty) {
      const lower = clean.toLowerCase();
      return (
        byKw.docs.find((d) => String(d.data().studentName || "").toLowerCase().includes(lower)) ??
        byKw.docs[0]
      );
    }
  }
  return null;
}

export async function POST(req: Request) {
  try {
    const token = await requirePermission(req, AI_PERMISSIONS.GENERATE_FEE_MESSAGE);
    if (!token) {
      return NextResponse.json({ ok: false, error: "Access denied. Missing permission: ai_agent.generate_fee_message" }, { status: 403 });
    }

    const body = await req.json();
    const { studentId, academicYearId } = body as { studentId?: string; academicYearId?: string };

    if (!studentId || !String(studentId).trim()) {
      return NextResponse.json({ ok: false, error: "Select a student or enter Student ID / Admission No." }, { status: 400 });
    }

    const schoolId = getSchoolId(token);
    const db = adminDb();

    const fbQuota = await checkQuotaBeforeOp(schoolId, 4);
    if (!fbQuota.allowed) {
      return NextResponse.json({
        ok: false,
        error: fbQuota.message || "Firebase quota protection active.",
        mode: fbQuota.mode
      }, { status: 429 });
    }

    const studentSnap = await findStudentDoc(db, String(studentId));
    if (!studentSnap || !studentSnap.exists) {
      return NextResponse.json({ ok: false, error: "Student not found. Pick a student from search or enter exact Admission No." }, { status: 404 });
    }

    const student = studentSnap.data() as Record<string, unknown>;
    const resolvedId = studentSnap.id;
    const studentName = String(student.studentName || student.name || "");
    const parentName = String(student.parentName || student.fatherName || student.motherName || "Parent");
    const className = String(student.class || student.className || "");
    const section = String(student.section || "");
    const sectionText = section ? ` - ${section}` : "";
    const parentMobile = String(student.parentMobile || student.phone || student.mobile || "");
    const hasConsent = student.smsConsent !== false && student.whatsappConsent !== false;

    const activeYear = await resolveActiveAcademicYear(academicYearId || String(student.academicYearId || ""));
    const summaryQuery = await db
      .collection("studentFeeSummaries")
      .where("studentId", "==", resolvedId)
      .limit(5)
      .get()
      .catch(() => null);

    const matchedSummary =
      summaryQuery?.docs.find((d) => String(d.data().academicYearId || "") === activeYear.id)?.data() ??
      summaryQuery?.docs[0]?.data();

    const fallbackFee = resolveFeeState(student);
    const totalDue = matchedSummary
      ? Math.max(0, Number(matchedSummary.dueAmount ?? 0))
      : Math.max(0, fallbackFee.due);

    if (totalDue <= 0) {
      return NextResponse.json({
        ok: false,
        error: `${studentName || "This student"} has ₹0 pending fee dues for ${activeYear.name}.`
      }, { status: 404 });
    }

    const feeHeads = Array.isArray(student.feeHeads) ? (student.feeHeads as Array<{ name?: string; committed?: unknown; amount?: unknown }>) : [];
    const feeTypeLabel =
      feeHeads.length > 0
        ? feeHeads.map((h) => String(h.name || "Tuition Fee")).filter(Boolean).slice(0, 3).join(", ")
        : "Tuition / School Fees";

    const warnings: string[] = [];
    if (!parentMobile) {
      warnings.push("Parent mobile number not available. Update student contact before sending SMS/WhatsApp.");
    }
    if (!hasConsent) {
      warnings.push("SMS/WhatsApp consent is turned off for this student.");
    }

    const message = FEE_REMINDER_TEMPLATE
      .replace("{{parentName}}", parentName)
      .replace("{{studentName}}", studentName)
      .replace("{{className}}", className)
      .replace("{{sectionText}}", sectionText)
      .replace("{{dueAmount}}", totalDue.toLocaleString("en-IN"))
      .replace("{{feeType}}", feeTypeLabel);

    await aiLog({
      schoolId,
      userId: token.uid,
      userName: (token.name as string) || "Unknown",
      role: (token.role as string) || "unknown",
      feature: "fee_reminder",
      promptType: "generate_fee_message",
      inputPreview: `Generate fee reminder for ${studentName} (${resolvedId})`,
      outputPreview: message.slice(0, 500),
      status: "success"
    });

    return NextResponse.json({
      ok: true,
      message,
      warnings,
      variables: {
        studentId: resolvedId,
        studentName,
        parentName,
        className,
        section,
        totalDue,
        feeTypes: [feeTypeLabel],
        parentMobile,
        hasConsent,
        academicYearName: activeYear.name
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to generate fee message";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
