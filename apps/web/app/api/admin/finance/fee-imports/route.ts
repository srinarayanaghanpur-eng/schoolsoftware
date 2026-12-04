import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { adminDb } from "@/lib/firebaseAdmin";
import { enforceBodyLimit, errorMessage, json, requirePermission } from "@/lib/apiUtils";
import { checkRateLimit } from "@/lib/quota/rateLimiter";
import { recalculateStudentFeeSummary } from "@/lib/feeRecalculation";
import { buildReceiptRecord, generateReceiptNumber, resolveAcademicYearLabel } from "@/lib/receiptService";
import { writeAuditLog } from "@/lib/auditLog";
import { getSchoolId } from "@/lib/schoolScope";

export const dynamic = "force-dynamic";

const importSchema = z.object({
  academicYearId: z.string().trim().min(1),
  track: z.enum(["opening_balances", "fee_collections", "concessions"]),
  dryRun: z.boolean().optional().default(true),
  rows: z
    .array(
      z.object({
        admissionNumber: z.string().trim().optional().default(""),
        studentId: z.string().trim().optional().default(""),
        amount: z.coerce.number().finite().min(0),
        method: z.string().trim().optional().default("cash"),
        paymentDate: z.string().trim().optional().default(""),
        reason: z.string().trim().optional().default(""),
        reference: z.string().trim().optional().default("")
      })
    )
    .min(1)
    .max(250)
});

export async function POST(req: Request) {
  const token = await requirePermission(req, "fees.create");
  if (!token) return json({ ok: false, error: "Access denied" }, { status: 403 });

  const limit = await checkRateLimit({ key: `fee-import:${token.uid}`, maxRequests: 10, windowMinutes: 1 });
  if (!limit.allowed) return json({ ok: false, error: "Too many import requests" }, { status: 429 });

  const bodyLimit = enforceBodyLimit(req, 256 * 1024);
  if (bodyLimit) return bodyLimit;

  try {
    const parsed = importSchema.parse(await req.json());
    const db = adminDb();

    const studentsSnap = await db
      .collection("students")
      .where("academicYearId", "==", parsed.academicYearId)
      .limit(1500)
      .get();

    const byId = new Map<string, FirebaseFirestore.DocumentData & { id: string }>();
    const byAdmission = new Map<string, FirebaseFirestore.DocumentData & { id: string }>();
    studentsSnap.docs.forEach((doc) => {
      const data = doc.data();
      if (data.deleted === true) return;
      const rec = { ...data, id: doc.id };
      byId.set(doc.id, rec);
      const adm = String(data.admissionNumber || "").trim().toUpperCase();
      if (adm) byAdmission.set(adm, rec);
    });

    const previews: Array<{
      index: number;
      admissionNumber: string;
      studentId: string;
      studentName: string;
      className: string;
      amount: number;
      status: "ready" | "error" | "imported";
      message: string;
    }> = [];

    let importedCount = 0;
    const ayLabel = parsed.dryRun
      ? ""
      : await resolveAcademicYearLabel(db, parsed.academicYearId);

    for (let i = 0; i < parsed.rows.length; i += 1) {
      const row = parsed.rows[i]!;
      const admKey = row.admissionNumber.trim().toUpperCase();
      const stu = (row.studentId ? byId.get(row.studentId) : undefined) || (admKey ? byAdmission.get(admKey) : undefined);

      if (!stu) {
        previews.push({
          index: i + 1,
          admissionNumber: row.admissionNumber,
          studentId: row.studentId,
          studentName: "—",
          className: "—",
          amount: row.amount,
          status: "error",
          message: "Student not found in selected academic year"
        });
        continue;
      }

      if (row.amount <= 0) {
        previews.push({
          index: i + 1,
          admissionNumber: String(stu.admissionNumber || row.admissionNumber),
          studentId: stu.id,
          studentName: String(stu.studentName || ""),
          className: String(stu.class || stu.classId || ""),
          amount: row.amount,
          status: "error",
          message: "Amount must be greater than 0"
        });
        continue;
      }

      if (parsed.dryRun) {
        previews.push({
          index: i + 1,
          admissionNumber: String(stu.admissionNumber || row.admissionNumber),
          studentId: stu.id,
          studentName: String(stu.studentName || ""),
          className: String(stu.class || stu.classId || ""),
          amount: row.amount,
          status: "ready",
          message:
            parsed.track === "opening_balances"
              ? `Will add ₹${row.amount.toLocaleString("en-IN")} to previous/opening due`
              : parsed.track === "fee_collections"
                ? `Will issue completed receipt for ₹${row.amount.toLocaleString("en-IN")}`
                : `Will record ₹${row.amount.toLocaleString("en-IN")} fee concession`
        });
        continue;
      }

      const studentRef = db.collection("students").doc(stu.id);
      const now = FieldValue.serverTimestamp();
      if (parsed.track === "opening_balances") {
        const currentPrevDue = Math.max(0, Number(stu.previousYearDue) || 0);
        const currentTotalFee = Math.max(0, Number(stu.totalFeeAmount) || 0);
        await studentRef.set(
          {
            previousYearDue: currentPrevDue + row.amount,
            totalFeeAmount: currentTotalFee + row.amount,
            updatedAt: now
          },
          { merge: true }
        );
      } else if (parsed.track === "concessions") {
        const nextConcession = Math.max(0, Number(stu.concessionAmount) || 0) + row.amount;
        await db.collection("fee_concessions").add({
          studentId: stu.id,
          studentName: String(stu.studentName || ""),
          admissionNumber: String(stu.admissionNumber || ""),
          academicYearId: parsed.academicYearId,
          schoolId: String(stu.schoolId || getSchoolId(token)),
          amount: row.amount,
          reason: row.reason || "Bulk Import Concession",
          status: "approved",
          createdBy: token.uid,
          createdAt: now,
          updatedAt: now
        });
        await studentRef.set({ concessionAmount: nextConcession, updatedAt: now }, { merge: true });
      } else {
        const payRef = db.collection("payments").doc();
        const recRef = db.collection("receipts").doc();
        const receiptNo = await generateReceiptNumber(db, ayLabel);
        const payDate = row.paymentDate ? new Date(row.paymentDate) : new Date();
        const monthKey = `${payDate.getFullYear()}-${String(payDate.getMonth() + 1).padStart(2, "0")}`;
        const paymentPayload = {
          studentId: stu.id,
          studentName: String(stu.studentName || ""),
          admissionNumber: String(stu.admissionNumber || ""),
          classId: String(stu.classId || stu.class || ""),
          sectionId: String(stu.sectionId || stu.section || ""),
          schoolId: String(stu.schoolId || getSchoolId(token)),
          branchId: String(stu.branchId || "default-branch"),
          academicYearId: parsed.academicYearId,
          amountPaid: row.amount,
          paymentMethod: row.method || "cash",
          paymentType: "tuition_fee",
          transactionId: row.reference || `IMP-${Date.now()}-${i}`,
          receiptId: recRef.id,
          receiptNumber: receiptNo,
          remarks: row.reason || "Imported collection",
          status: "completed",
          monthKey,
          paymentDate: payDate,
          createdBy: token.uid,
          createdAt: now,
          updatedAt: now
        };
        await payRef.set(paymentPayload);
        await recRef.set(
          buildReceiptRecord({
            receiptId: recRef.id,
            receiptNo,
            paymentId: payRef.id,
            academicYear: ayLabel,
            payment: paymentPayload,
            student: stu,
            createdByUserId: token.uid,
            createdByUsername: String(token.email || "IMPORT"),
            createdAt: new Date()
          })
        );
      }

      await recalculateStudentFeeSummary(stu.id, parsed.academicYearId);
      importedCount += 1;
      previews.push({
        index: i + 1,
        admissionNumber: String(stu.admissionNumber || row.admissionNumber),
        studentId: stu.id,
        studentName: String(stu.studentName || ""),
        className: String(stu.class || stu.classId || ""),
        amount: row.amount,
        status: "imported",
        message: "Imported & ledger synced"
      });
    }

    if (!parsed.dryRun && importedCount > 0) {
      await writeAuditLog({
        action: parsed.track === "concessions" ? "concession.added" : "fee.collected",
        entityType: "fee_imports",
        entityId: parsed.track,
        actorId: token.uid,
        actorRole: String(token.role ?? "admin"),
        academicYearId: parsed.academicYearId,
        source: "fee-imports",
        newValues: { track: parsed.track, importedCount }
      });
    }

    return json({
      ok: true,
      dryRun: parsed.dryRun,
      importedCount,
      readyCount: previews.filter((p) => p.status === "ready").length,
      errorCount: previews.filter((p) => p.status === "error").length,
      previews
    });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Fee import failed") }, { status: 400 });
  }
}
