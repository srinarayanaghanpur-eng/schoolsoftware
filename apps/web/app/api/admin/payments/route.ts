import { NextRequest } from 'next/server';
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebaseAdmin";
import { requirePermission, json } from "@/lib/apiUtils";
import { docCursor, logFirestoreRead, readLimit } from "@/lib/firestoreReadLogger";
import { getSchoolId } from "@/lib/schoolScope";
import { buildReceiptRecord, generateReceiptNumber, resolveAcademicYearLabel } from "@/lib/receiptService";
import { validatePaymentAllowed, recalculateStudentFeeSummary } from "@/lib/feeRecalculation";
import { resolveFeeState } from "@/lib/feeModel";
import { markSummaryDirty } from "@/lib/markSummaryDirty";
import { firstNameOf, getParentUidsForStudents, notifyManagementUpdate, sendPushToUsers } from "@/lib/push/sendPush";

/**
 * GET /api/admin/payments
 * Get payments/receipts with Firestore filters and cursor pagination.
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await requirePermission(request, "fees.view");
    if (!auth) return json({ success: false, error: "Unauthorized" }, { status: 401 });

    const db = adminDb();
    const searchParams = request.nextUrl.searchParams;
    const studentId = searchParams.get('studentId');
    const status = searchParams.get('status');
    const branchId = searchParams.get("branchId") || "";
    const schoolId = searchParams.get("schoolId") || "";
    const academicYearId = searchParams.get("academicYearId") || "";
    const classId = searchParams.get("classId") || searchParams.get("class") || "";
    const sectionId = searchParams.get("sectionId") || searchParams.get("section") || "";
    const paymentMethod = searchParams.get("paymentMode") || searchParams.get("paymentMethod") || "";
    const receiptNo = searchParams.get("receiptNo") || searchParams.get("receiptNumber") || "";
    const q = (searchParams.get("q") || "").trim().toLowerCase();
    const createdBy = searchParams.get("createdBy") || "";
    const dateFrom = searchParams.get("dateFrom") || "";
    const dateTo = searchParams.get("dateTo") || "";
    const pageSize = readLimit(searchParams.get("pageSize") ?? searchParams.get("limit"), 25, 100);
    const cursor = docCursor(searchParams.get("cursor"));

    let query: any = db.collection('payments');

    if (schoolId) query = query.where("schoolId", "==", schoolId);
    if (branchId) query = query.where("branchId", "==", branchId);
    if (academicYearId) query = query.where("academicYearId", "==", academicYearId);
    if (classId) query = query.where("classId", "==", classId);
    if (sectionId) query = query.where("sectionId", "==", sectionId);
    if (studentId) {
      query = query.where('studentId', '==', studentId);
    }
    if (status) {
      query = query.where('status', '==', status);
    }
    if (paymentMethod) query = query.where("paymentMethod", "==", paymentMethod);
    if (receiptNo) query = query.where("receiptNumber", "==", receiptNo);
    if (createdBy) query = query.where("recordedBy", "==", createdBy);
    if (dateFrom) query = query.where("createdAt", ">=", new Date(dateFrom));
    if (dateTo) query = query.where("createdAt", "<=", new Date(`${dateTo}T23:59:59.999`));

    // Keep the filtered-but-unordered query for the missing-index fallback.
    const filteredQuery = query;

    query = query.orderBy('createdAt', 'desc');
    if (cursor && !q) {
      const cursorDoc = await db.collection("payments").doc(cursor).get();
      if (cursorDoc.exists) query = query.startAfter(cursorDoc);
    }
    const fetchLimit = q ? Math.max(pageSize * 8, 250) : pageSize + 1;
    query = query.limit(fetchLimit);

    let snapshot;
    let degraded = false;
    try {
      snapshot = await query.get();
    } catch (error: any) {
      // FAILED_PRECONDITION (code 9) = missing composite index for this
      // filter combination. Instead of a 500 + empty page, retry without
      // orderBy (which is what requires the index) and sort in memory.
      // Cursor paging is unavailable in this degraded mode.
      const code = String(error?.code ?? "");
      const message = String(error?.message ?? "");
      if (code !== "9" && !message.includes("FAILED_PRECONDITION") && !message.toLowerCase().includes("index")) {
        throw error;
      }
      console.error(`[PaymentsAPI] Missing Firestore index — degraded unordered query used. Create the index via this link:\n${message}`);
      snapshot = await filteredQuery.limit(Math.max(pageSize * 3, q ? 250 : pageSize * 3)).get();
      degraded = true;
    }

    logFirestoreRead("PaymentsAPI", "payments", snapshot, { schoolId, branchId, academicYearId, classId, sectionId, studentId, status, paymentMethod, receiptNo, q, pageSize, degraded });

    let docs = snapshot.docs;
    if (degraded) {
      const ts = (doc: any) => {
        const created = doc.data()?.createdAt;
        return created?.toMillis?.() ?? new Date(created ?? 0).getTime() ?? 0;
      };
      docs = [...docs].sort((a: any, b: any) => ts(b) - ts(a));
    }

    if (q) {
      docs = docs.filter((doc: { data: () => any }) => {
        const d = (doc.data() ?? {}) as Record<string, unknown>;
        return (
          String(d.studentName ?? "").toLowerCase().includes(q) ||
          String(d.admissionNumber ?? "").toLowerCase().includes(q) ||
          String(d.receiptNumber ?? "").toLowerCase().includes(q)
        );
      });
    }

    const pageDocs = docs.slice(0, pageSize);
    // Cancelled receipts must disappear from lists/print automatically.
    // Explicit ?status= still shows them on request (e.g. audit views).
    const visibleDocs = status
      ? pageDocs
      : pageDocs.filter((doc: { data: () => any }) => (doc.data() as Record<string, unknown>)?.status !== "cancelled");
    const payments = visibleDocs.map((doc: { id: string; data: () => any }) => ({
      id: doc.id,
      ...doc.data()
    }));
    const nextCursor = !degraded && !q && docs.length > pageSize && pageDocs.length > 0
      ? pageDocs[pageDocs.length - 1].id
      : null;

    return json({ success: true, data: payments, pageSize, nextCursor, hasMore: Boolean(nextCursor), degraded });
  } catch (error) {
    console.error('Error fetching payments:', error);
    const message = error instanceof Error ? error.message : 'Failed to fetch payments';
    return json(
      { success: false, error: `Failed to fetch payments: ${message.slice(0, 300)}` },
      { status: 500 }
    );
  }
}

/**
 * POST /api/admin/payments
 * Record a new payment
 */
export async function POST(request: NextRequest) {
  try {
    const auth = await requirePermission(request, "fees.create");
    if (!auth) return json({ success: false, error: "Unauthorized" }, { status: 401 });

    const db = adminDb();
    const body = await request.json();
    const {
      studentId,
      amountPaid,
      paymentType,
      paymentMethod,
      concessionId,
      transactionId,
      remarks,
      userId,
      idempotencyKey,
      feeType
    } = body;

    // Validation
    if (!studentId || !amountPaid || !paymentType || !paymentMethod) {
      return json(
        { success: false, error: 'Missing required fields' },
        { status: 400 }
      );
    }

    const payable = Number(amountPaid);
    if (!Number.isFinite(payable) || payable <= 0) {
      return json(
        { success: false, error: 'Payment amount must be greater than 0.' },
        { status: 400 }
      );
    }

    // Pre-validation: check if student has pending balance before processing.
    const validation = await validatePaymentAllowed(studentId, payable, "");
    if (!validation.allowed) {
      return json(
        { success: false, error: validation.error },
        { status: 400 }
      );
    }

    // Idempotency: the client sends a unique key per payment attempt. If the
    // same key is submitted twice (double-click, network retry, future offline
    // sync), the second call returns the FIRST payment instead of creating a
    // duplicate payment/receipt. Key is stored as the doc id of
    // payment_idempotency/{key} and written inside the same transaction.
    const idemKey = typeof idempotencyKey === "string" && /^[\w-]{8,100}$/.test(idempotencyKey)
      ? idempotencyKey
      : null;
    const idemRef = idemKey ? db.collection("payment_idempotency").doc(idemKey) : null;

    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const year = now.getFullYear();
    const monthKey = `${year}-${month}`;
    const studentRef = db.collection("students").doc(studentId);
    const paymentRef = db.collection("payments").doc();
    const receiptRef = db.collection("receipts").doc();

    let paymentData: Record<string, unknown> = {};
    let receiptData: Record<string, unknown> = {};
    let receiptNumber = "";
    let existingPaymentId: string | null = null;
    let existingReceiptId: string | null = null;

    await db.runTransaction(async (transaction) => {
      // All reads first (Firestore transaction rule), including the
      // idempotency marker.
      const [studentSnap, idemSnap] = await Promise.all([
        transaction.get(studentRef),
        idemRef ? transaction.get(idemRef) : Promise.resolve(null)
      ]);

      // Same key already processed → return the original, write nothing.
      if (idemSnap?.exists) {
        existingPaymentId = String(idemSnap.data()?.paymentId ?? "");
        existingReceiptId = String(idemSnap.data()?.receiptId ?? existingPaymentId);
        return;
      }
      if (!studentSnap.exists) throw new Error("Student not found");
      const student = studentSnap.data();
      if (!student) throw new Error("Student data unavailable");

      // Re-validate against the FRESH student snapshot (the pre-check above
      // reads outside the transaction — a concurrent payment could have
      // consumed the balance in between). Same rules as validatePaymentAllowed.
      const fee = resolveFeeState(student as Record<string, unknown>);
      const freshDue = fee.due;
      const freshPaid = fee.paid;
      if (fee.status === "paid" || freshDue <= 0) {
        throw new Error("This student has already paid the full fee. No due amount pending.");
      }
      if (payable > freshDue) {
        throw new Error(`Payment amount cannot be greater than pending due of ₹${freshDue.toLocaleString("en-IN")}.`);
      }

      const amountDue = freshDue;
      const remainingAmount = Math.max(0, amountDue - payable);
      const feeStatus: 'paid' | 'partial' | 'pending' = remainingAmount <= 0 ? 'paid' : payable > 0 ? 'partial' : 'pending';
      const branchId = student.branchId || "default-branch";
      const schoolId = student.schoolId || getSchoolId(auth);
      const academicYearId = student.academicYearId || "";
      const classId = student.classId || student.class || "";
      const sectionId = student.sectionId || student.section || "";
      const academicYear = await resolveAcademicYearLabel(db, String(academicYearId || ""), String(student.academicYear || ""), transaction);
      receiptNumber = await generateReceiptNumber(db, academicYear, transaction);

      paymentData = {
        studentId,
        admissionNumber: student.admissionNumber,
        studentName: student.studentName,
        schoolId,
        branchId,
        academicYearId,
        classId,
        sectionId,
        class: student.class,
        section: student.section,
        amountDue,
        amountPaid: Number(amountPaid),
        remainingAmount,
        paymentType,
        feeType: feeType || paymentType || 'annual_enrollment',
        concessionApplied: !!concessionId,
        concessionId: concessionId || null,
        paymentDate: now,
        paymentMethod,
        transactionId: transactionId || null,
        receiptId: receiptRef.id,
        receiptNumber,
        remarks: remarks || null,
        recordedBy: userId || auth.uid,
        status: 'completed',
        transactionType: "income",
        voucherType: "receipt",
        createdAt: now,
        updatedAt: now
      };

      receiptData = buildReceiptRecord({
        receiptId: receiptRef.id,
        receiptNo: receiptNumber,
        paymentId: paymentRef.id,
        academicYear,
        payment: paymentData,
        student,
        createdByUserId: userId || auth.uid,
        createdByUsername: auth.name ?? auth.email ?? auth.uid,
        createdAt: now
      });

      if (idemRef) {
        transaction.set(idemRef, {
          paymentId: paymentRef.id,
          receiptId: receiptRef.id,
          receiptNumber,
          studentId,
          amountPaid: Number(amountPaid),
          createdBy: userId || auth.uid,
          createdAt: now
        });
      }
      transaction.set(paymentRef, paymentData);
      transaction.set(receiptRef, receiptData);
      transaction.update(studentRef, {
        totalFeesPaid: freshPaid + Number(amountPaid),
        totalFeesDue: remainingAmount,
        feeStatus,
        lastPaymentDate: now,
        feeLastUpdated: now
      });
      transaction.set(db.collection("studentFeeSummaries").doc(`${studentId}_${academicYearId || "default"}`), {
        studentId,
        schoolId,
        branchId,
        academicYearId,
        classId,
        sectionId,
        studentName: student.studentName || "",
        admissionNumber: student.admissionNumber || "",
        phone: student.phone || student.fatherPhone || "",
        className: student.class || classId,
        sectionName: student.section || sectionId,
        totalFee: fee.payableFee,
        totalPaid: freshPaid + Number(amountPaid),
        totalConcession: fee.concession,
        dueAmount: remainingAmount,
        feeStatus,
        lastPaymentDate: now,
        updatedAt: now
      }, { merge: true });
      transaction.set(db.collection("financeSummaries").doc(`${branchId}_${academicYearId || "default"}_${monthKey}`), {
        branchId,
        schoolId,
        academicYearId,
        month: monthKey,
        totalIncome: FieldValue.increment(Number(amountPaid)),
        totalReceipts: FieldValue.increment(1),
        updatedAt: now
      }, { merge: true });
      transaction.set(db.collection("feeAuditLogs").doc(), {
        action: 'payment_recorded',
        entityType: 'payment',
        entityId: paymentRef.id,
        studentId,
        changes: { oldData: {}, newData: paymentData },
        userId: userId || auth.uid,
        timestamp: now
      });
    });

    // After transaction, recalculate fee summary to ensure consistency.
    recalculateStudentFeeSummary(studentId).catch((err) => {
      console.error(`[PaymentPost] Recalculation failed for ${studentId}:`, err);
    });

    // Duplicate submission: return the original payment (HTTP 200, not 201)
    // so retries are safe and no second receipt is ever issued.
    if (existingPaymentId) {
      const existingSnap = await db.collection("payments").doc(existingPaymentId).get();
      return json({
        success: true,
        duplicate: true,
        data: existingSnap.exists ? { id: existingSnap.id, ...existingSnap.data(), receiptId: existingReceiptId } : { id: existingPaymentId, receiptId: existingReceiptId }
      });
    }

    await markSummaryDirty("payment:create");

    const studentFirst = firstNameOf(paymentData.studentName) || "Student";
    const formattedAmount = Number(paymentData.amountPaid).toLocaleString("en-IN");
    await Promise.all([
      notifyManagementUpdate({
        title: "Fee payment recorded",
        body: `${studentFirst} · ₹${formattedAmount} (${String(paymentData.paymentMethod || "cash")})`,
        category: "fees",
        soundType: "update",
        routeSuffix: `/receipt/${paymentRef.id}`
      }),
      getParentUidsForStudents([studentId]).then((parentUids) =>
        parentUids.length > 0
          ? sendPushToUsers(parentUids, {
              title: "Fee payment received",
              body: `₹${formattedAmount} paid for ${studentFirst} (Receipt ${receiptNumber}).`,
              category: "fees",
              soundType: "update",
              route: "/parent/fees"
            })
          : undefined
      ).catch(() => undefined)
    ]);

    return json(
      {
        success: true,
        data: {
          id: paymentRef.id,
          ...paymentData,
          receipt: { ...receiptData, id: receiptRef.id }
        }
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Error recording payment:', error);
    const message = error instanceof Error ? error.message : 'Failed to record payment';
    // In-transaction validation failures (balance raced to zero) → 400 with
    // the real reason; everything else stays a generic 500.
    if (message.includes('pending due') || message.includes('already paid the full fee')) {
      return json({ success: false, error: message }, { status: 400 });
    }
    return json(
      { success: false, error: 'Failed to record payment' },
      { status: 500 }
    );
  }
}

