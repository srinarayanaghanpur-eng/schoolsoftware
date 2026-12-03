import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebaseAdmin";
import { requirePermission, serializeDoc, json } from "@/lib/apiUtils";
import { writeAuditLog } from "@/lib/auditLog";
import { createApprovalRequest } from "@/lib/approvalEngine";
import { docCursor, logFirestoreRead, readLimit } from "@/lib/firestoreReadLogger";
import { getSchoolId } from "@/lib/schoolScope";

const CLASS_ORDER = ["Nur", "LKG", "UKG", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"];
const ROMAN_CLASSES: Record<string, string> = {
  i: "1", ii: "2", iii: "3", iv: "4", v: "5",
  vi: "6", vii: "7", viii: "8", ix: "9", x: "10"
};

function normalizeClass(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const cleaned = raw
    .replace(/^(class|std|standard|grade)\s*[:\-]?\s*/i, "")
    .replace(/(st|nd|rd|th)$/i, "")
    .trim();
  if (!cleaned) return null;
  const lower = cleaned.toLowerCase();
  if (lower === "nursery" || lower === "nur") return "Nur";
  if (lower === "lkg" || lower === "l.k.g") return "LKG";
  if (lower === "ukg" || lower === "u.k.g") return "UKG";
  if (/^\d+$/.test(cleaned)) {
    const num = Number(cleaned);
    return num >= 1 && num <= 10 ? String(num) : null;
  }
  return ROMAN_CLASSES[lower] ?? null;
}

function nextClass(currentClass: unknown): string | null {
  const normalized = normalizeClass(currentClass);
  if (!normalized) return null;
  const idx = CLASS_ORDER.indexOf(normalized);
  if (idx === -1 || idx >= CLASS_ORDER.length - 1) return null;
  return CLASS_ORDER[idx + 1];
}

function prevClass(currentClass: unknown): string | null {
  const normalized = normalizeClass(currentClass);
  if (!normalized) return null;
  const idx = CLASS_ORDER.indexOf(normalized);
  if (idx <= 0) return null;
  return CLASS_ORDER[idx - 1];
}

const COLLECTION = "promotions";

export async function GET(req: Request) {
  const db = adminDb();
  const token = await requirePermission(req, "promotions.view");
  if (!token) {
    return json({ ok: false, error: "Access denied" }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const academicYearId = searchParams.get("academicYearId") || "";
    const promotionType = searchParams.get("promotionType") || "";
    const status = searchParams.get("status") || "";
    const classStr = searchParams.get("class") || "";
    const schoolId = searchParams.get("schoolId") || "";
    const pageSize = readLimit(searchParams.get("pageSize") ?? searchParams.get("limit"), 25, 100);
    const cursor = docCursor(searchParams.get("cursor"));

    let query: FirebaseFirestore.Query = db.collection(COLLECTION);

    if (academicYearId) query = query.where("academicYearId", "==", academicYearId);
    if (promotionType) query = query.where("promotionType", "==", promotionType);
    if (status) query = query.where("status", "==", status);
    if (classStr) query = query.where("fromClass", "==", classStr);
    if (schoolId) query = query.where("schoolId", "==", schoolId);
    query = query.orderBy("createdAt", "desc");

    if (cursor) {
      const cursorDoc = await db.collection(COLLECTION).doc(cursor).get();
      if (cursorDoc.exists) query = query.startAfter(cursorDoc);
    }

    const snapshot = await query.limit(pageSize + 1).get();
    logFirestoreRead("PromotionsAPI", COLLECTION, snapshot, { academicYearId, promotionType, status, class: classStr, schoolId, pageSize });
    const pageDocs = snapshot.docs.slice(0, pageSize);
    const records = pageDocs.map((doc) => serializeDoc(doc));
    const nextCursor = snapshot.docs.length > pageSize && pageDocs.length > 0 ? pageDocs[pageDocs.length - 1].id : null;

    return json({ ok: true, records, pageSize, nextCursor, hasMore: Boolean(nextCursor) });
  } catch (error) {
    console.error("Error fetching promotions:", error);
    return json({ ok: false, error: "Failed to fetch promotions" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const db = adminDb();
  const token = await requirePermission(req, "promotions.create");
  if (!token) {
    return json({ ok: false, error: "Access denied" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const { promotionType, academicYearId, studentIds, fromClass, fromSection, toClass, toSection, feeBalanceCarryForward, notes } = body;

    if (!studentIds || !Array.isArray(studentIds) || studentIds.length === 0) {
      return json({ ok: false, error: "At least one student must be selected" }, { status: 400 });
    }

    if (!["promote", "demote", "detain", "section_change"].includes(promotionType)) {
      return json({ ok: false, error: "Invalid promotion type" }, { status: 400 });
    }

    if (!academicYearId) {
      return json({ ok: false, error: "Target academic year is required" }, { status: 400 });
    }

    // Firestore `in` queries accept at most 30 values. Chunk instead of the
    // old slice(0, 30), which SILENTLY dropped every student past #30 and
    // produced partial promotions for real class sizes (40+).
    const requestedIds = Array.from(new Set(studentIds.map(String)));
    const studentDocs: FirebaseFirestore.QueryDocumentSnapshot[] = [];
    for (let i = 0; i < requestedIds.length; i += 30) {
      const chunk = requestedIds.slice(i, i + 30);
      const snap = await db.collection("students").where("__name__", "in", chunk).get();
      studentDocs.push(...snap.docs);
    }

    if (studentDocs.length === 0) {
      return json({ ok: false, error: "No students found for the given IDs" }, { status: 404 });
    }

    const foundIds = studentDocs.map((doc) => doc.id);
    const missingCount = requestedIds.length - foundIds.length;

    const now = FieldValue.serverTimestamp();
    const schoolId = getSchoolId(token);
    const batch = db.batch();
    const promotionIds: string[] = [];
    const promotionRecords: Record<string, unknown>[] = [];

    const firstStudent = studentDocs[0]?.data();
    const aggregateToSection = toSection || firstStudent?.section || "A";
    let aggregateToClass = "";

    for (const doc of studentDocs) {
      const studentData = doc.data();
      const currentClass = normalizeClass(studentData.class ?? fromClass);
      if (!currentClass) {
        return json(
          { ok: false, error: `Unrecognised class "${studentData.class ?? fromClass}" for ${studentData.studentName || doc.id}.` },
          { status: 400 }
        );
      }

      // Move exactly one class at a time. The client's toClass is ignored for
      // promote/demote so no request can skip grades or wrap 10 → Nursery.
      let resolvedToClass = currentClass;
      if (promotionType === "promote") {
        resolvedToClass = nextClass(currentClass) ?? "";
        if (!resolvedToClass) {
          return json(
            { ok: false, error: `${studentData.studentName || "Student"} is in Class ${currentClass}, the final class. There is no next class to promote to.` },
            { status: 400 }
          );
        }
      } else if (promotionType === "demote") {
        resolvedToClass = prevClass(currentClass) ?? "";
        if (!resolvedToClass) {
          return json(
            { ok: false, error: `${studentData.studentName || "Student"} is in Class ${currentClass}, the first class. There is no previous class to demote to.` },
            { status: 400 }
          );
        }
      }
      if (!aggregateToClass) aggregateToClass = resolvedToClass;
      const resolvedToSection = toSection || studentData.section || "A";

      // Promotion/demotion NEVER applies immediately: records stay pending and
      // the class change happens only when a super admin approves (see
      // applyApprovalEffect "promotion"). Detain keeps class/section.
      const record: Record<string, unknown> = {
        promotionType,
        schoolId,
        academicYearId,
        fromAcademicYearId: studentData.academicYearId || "",
        studentId: doc.id,
        studentName: studentData.studentName || "",
        admissionNumber: studentData.admissionNumber || "",
        fromClass: studentData.class || fromClass,
        fromSection: studentData.section || fromSection,
        toClass: resolvedToClass,
        toSection: resolvedToSection,
        feeBalanceCarriedForward: feeBalanceCarryForward ? (studentData.totalFeesDue || 0) : 0,
        notes: notes || "",
        status: "pending",
        createdBy: token.uid,
        createdAt: now,
        updatedAt: now
      };

      if (promotionType === "detain") {
        record.toClass = studentData.class;
        record.toSection = studentData.section || "A";
      }

      const ref = db.collection(COLLECTION).doc();
      batch.set(ref, record);
      promotionIds.push(ref.id);
      promotionRecords.push({ ...record, id: ref.id });
    }

    const approvalId = await createApprovalRequest({
      requestType: "promotion",
      entityType: "promotion",
      entityId: promotionIds.join(","),
      title: `${promotionType === "demote" ? "Demotion" : "Promotion"}: ${promotionRecords.length} student(s) to ${aggregateToClass}`,
      description: `${promotionType} - ${fromClass}${fromSection ? " " + fromSection : ""} → ${aggregateToClass}${aggregateToSection ? " " + aggregateToSection : ""}`,
      payload: { studentIds: foundIds, promotionIds, promotionType, fromClass, fromSection, toClass, toSection, feeBalanceCarryForward, academicYearId },
      requestedBy: token.uid,
      requestedByName: token.name || token.email || "Admin",
      requestedByRole: token.role || "admin",
      academicYearId
    });

    for (const rec of promotionRecords) {
      batch.update(db.collection(COLLECTION).doc(rec.id as string), {
        approvalId
      });
    }

    await batch.commit();

    for (let i = 0; i < promotionRecords.length; i += 20) {
      await Promise.all(
        promotionRecords.slice(i, i + 20).map((rec) =>
          writeAuditLog({
            action: promotionType === "demote" ? "student.demoted" : "student.promoted",
            entityType: "student",
            entityId: rec.studentId as string,
            actorId: token.uid,
            actorRole: token.role || "admin",
            newValues: rec as Record<string, unknown>,
            reason: notes || `Student ${promotionType} requested from ${rec.fromClass}-${rec.fromSection} (pending super-admin approval)`,
            academicYearId
          })
        )
      );
    }

    return json({
      ok: true,
      count: promotionRecords.length,
      missingCount,
      ids: promotionIds,
      approvalId,
      records: promotionRecords,
      message: missingCount > 0
        ? `${promotionRecords.length} student(s) submitted for super-admin approval; ${missingCount} ID(s) matched no student and were skipped. Classes change only after approval.`
        : `${promotionRecords.length} student(s) submitted for super-admin approval. Classes change only after approval.`
    });
  } catch (error) {
    console.error("Error processing promotion:", error);
    return json({ ok: false, error: "Failed to process promotion" }, { status: 500 });
  }
}

