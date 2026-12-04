import { adminDb } from "@/lib/firebaseAdmin";
import { errorMessage, json, requirePermission } from "@/lib/apiUtils";
import { resolveFeeState, toFeeAmount } from "@/lib/feeModel";
import { recalculateStudentFeeSummary } from "@/lib/feeRecalculation";
import { buildReceiptRecord, generateReceiptNumber, resolveAcademicYearLabel } from "@/lib/receiptService";

export const dynamic = "force-dynamic";

type AuditIssue = {
  id: string;
  kind: "missing_receipt" | "summary_mismatch" | "receipt_amount_mismatch";
  severity: "high" | "medium";
  studentId: string;
  studentName: string;
  admissionNumber: string;
  className: string;
  paymentId?: string;
  receiptNumber?: string;
  expectedValue: number;
  actualValue: number;
  detail: string;
};

export async function GET(req: Request) {
  const token = await requirePermission(req, "fees.view");
  if (!token) return json({ ok: false, error: "Access denied" }, { status: 403 });

  const { searchParams } = new URL(req.url);
  const academicYearId = searchParams.get("academicYearId")?.trim() || "";
  if (!academicYearId) {
    return json({ ok: false, error: "academicYearId is required" }, { status: 400 });
  }

  try {
    const db = adminDb();
    const [studentsSnap, summariesSnap, paymentsSnap, receiptsSnap] = await Promise.all([
      db.collection("students").where("academicYearId", "==", academicYearId).limit(1500).get(),
      db.collection("studentFeeSummaries").where("academicYearId", "==", academicYearId).limit(1500).get(),
      db.collection("payments").where("status", "==", "completed").limit(2000).get(),
      db.collection("receipts").limit(2000).get()
    ]);

    const studentsById = new Map<string, FirebaseFirestore.DocumentData>();
    studentsSnap.docs.forEach((d) => {
      if (d.data().deleted !== true && String(d.data().status || "active") === "active") {
        studentsById.set(d.id, d.data());
      }
    });

    const summaryByStudent = new Map<string, FirebaseFirestore.DocumentData>();
    summariesSnap.docs.forEach((d) => {
      const data = d.data();
      summaryByStudent.set(String(data.studentId || d.id.split("_")[0] || d.id), data);
    });

    const receiptsById = new Map<string, FirebaseFirestore.DocumentData>();
    const receiptsByPaymentId = new Map<string, FirebaseFirestore.DocumentData & { id: string }>();
    receiptsSnap.docs.forEach((d) => {
      const data = d.data();
      receiptsById.set(d.id, data);
      if (data.paymentId) {
        receiptsByPaymentId.set(String(data.paymentId), { ...data, id: d.id });
      }
    });

    const paidByStudent = new Map<string, number>();
    const issues: AuditIssue[] = [];

    for (const pDoc of paymentsSnap.docs) {
      const p = pDoc.data();
      const sid = String(p.studentId || "");
      const stu = studentsById.get(sid);
      if (!stu) continue;
      if (p.academicYearId && String(p.academicYearId) !== academicYearId) continue;

      const amt = toFeeAmount(p.amountPaid);
      paidByStudent.set(sid, (paidByStudent.get(sid) || 0) + amt);

      const rec =
        receiptsByPaymentId.get(pDoc.id) ||
        (p.receiptId ? receiptsById.get(String(p.receiptId)) : undefined);

      if (!rec) {
        issues.push({
          id: `missing_receipt:${pDoc.id}`,
          kind: "missing_receipt",
          severity: "high",
          studentId: sid,
          studentName: String(stu.studentName || p.studentName || ""),
          admissionNumber: String(stu.admissionNumber || ""),
          className: String(stu.class || stu.classId || ""),
          paymentId: pDoc.id,
          receiptNumber: String(p.receiptNumber || ""),
          expectedValue: amt,
          actualValue: 0,
          detail: `Completed payment (${amt}) has no corresponding receipt document.`
        });
      } else {
        const recAmt = toFeeAmount(rec.totalPaid ?? rec.amountPaid);
        if (Math.abs(recAmt - amt) > 1) {
          issues.push({
            id: `receipt_mismatch:${pDoc.id}`,
            kind: "receipt_amount_mismatch",
            severity: "medium",
            studentId: sid,
            studentName: String(stu.studentName || ""),
            admissionNumber: String(stu.admissionNumber || ""),
            className: String(stu.class || stu.classId || ""),
            paymentId: pDoc.id,
            receiptNumber: String(rec.receiptNo || rec.receiptNumber || ""),
            expectedValue: amt,
            actualValue: recAmt,
            detail: `Receipt shows ₹${recAmt} while completed payment is ₹${amt}.`
          });
        }
      }
    }

    for (const [sid, stu] of studentsById.entries()) {
      const fee = resolveFeeState(stu as Record<string, unknown>);
      const computedPaid = paidByStudent.get(sid) || 0;
      const computedDue = Math.max(0, fee.payableFee - computedPaid);
      const summary = summaryByStudent.get(sid);
      const summaryDue = summary ? toFeeAmount(summary.dueAmount) : -1;
      const summaryPaid = summary ? toFeeAmount(summary.totalPaid) : -1;

      if (!summary || Math.abs(summaryPaid - computedPaid) > 1 || Math.abs(summaryDue - computedDue) > 1) {
        issues.push({
          id: `summary_mismatch:${sid}`,
          kind: "summary_mismatch",
          severity: summary ? "medium" : "high",
          studentId: sid,
          studentName: String(stu.studentName || ""),
          admissionNumber: String(stu.admissionNumber || ""),
          className: String(stu.class || stu.classId || ""),
          expectedValue: computedDue,
          actualValue: summary ? summaryDue : 0,
          detail: !summary
            ? `Missing studentFeeSummaries document (expected Due ₹${computedDue}, Paid ₹${computedPaid}).`
            : `Summary due ₹${summaryDue} / paid ₹${summaryPaid} differs from ledger due ₹${computedDue} / paid ₹${computedPaid}.`
        });
      }
    }

    return json({
      ok: true,
      stats: {
        studentsScanned: studentsById.size,
        paymentsChecked: paymentsSnap.size,
        receiptsChecked: receiptsSnap.size,
        issueCount: issues.length
      },
      issues
    });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Audit failed") }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const token = await requirePermission(req, "fees.create");
  if (!token) return json({ ok: false, error: "Access denied" }, { status: 403 });

  try {
    const body = (await req.json()) as {
      action?: "repair_missing_receipt" | "recalc_summary" | "repair_all";
      paymentId?: string;
      studentId?: string;
      academicYearId?: string;
      paymentIds?: string[];
      studentIds?: string[];
    };
    const action = body.action;
    const academicYearId = String(body.academicYearId || "").trim();
    const db = adminDb();

    const repairOnePaymentReceipt = async (paymentId: string) => {
      const pSnap = await db.collection("payments").doc(paymentId).get();
      if (!pSnap.exists) return false;
      const p = pSnap.data() || {};
      const existing = await db.collection("receipts").where("paymentId", "==", paymentId).limit(1).get();
      if (!existing.empty) return false;

      const sSnap = await db.collection("students").doc(String(p.studentId || "")).get();
      const sData = sSnap.exists ? { id: sSnap.id, ...(sSnap.data() || {}) } : { id: String(p.studentId || "") };
      const ayLabel = await resolveAcademicYearLabel(
        db,
        String(p.academicYearId || academicYearId || ""),
        String((sData as Record<string, unknown>).academicYear || "")
      );
      const receiptNo =
        String(p.receiptNumber || "").trim() || (await generateReceiptNumber(db, ayLabel));
      const receiptRef = db.collection("receipts").doc();
      const record = buildReceiptRecord({
        receiptId: receiptRef.id,
        receiptNo,
        paymentId,
        academicYear: ayLabel,
        payment: p,
        student: sData as Record<string, unknown>,
        createdByUserId: token.uid,
        createdByUsername: String(token.email || "AUDIT_REPAIR"),
        createdAt: new Date()
      });
      await receiptRef.set(record);
      await pSnap.ref.set({ receiptId: receiptRef.id, receiptNumber: receiptNo }, { merge: true });
      return true;
    };

    if (action === "repair_missing_receipt" && body.paymentId) {
      const created = await repairOnePaymentReceipt(body.paymentId);
      return json({ ok: true, repairedReceipts: created ? 1 : 0 });
    }

    if (action === "recalc_summary" && body.studentId) {
      const result = await recalculateStudentFeeSummary(body.studentId, academicYearId || undefined);
      return json({ ok: true, recalculated: 1, result });
    }

    if (action === "repair_all") {
      let repairedReceipts = 0;
      let recalculated = 0;
      for (const pid of (body.paymentIds ?? []).slice(0, 100)) {
        if (await repairOnePaymentReceipt(pid)) repairedReceipts += 1;
      }
      for (const sid of (body.studentIds ?? []).slice(0, 100)) {
        await recalculateStudentFeeSummary(sid, academicYearId || undefined);
        recalculated += 1;
      }
      return json({ ok: true, repairedReceipts, recalculated });
    }

    return json({ ok: false, error: "Invalid audit repair action" }, { status: 400 });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Repair failed") }, { status: 500 });
  }
}
