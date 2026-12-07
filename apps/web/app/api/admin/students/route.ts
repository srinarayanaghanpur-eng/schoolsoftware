import { NextRequest } from 'next/server';
import { adminDb } from "@/lib/firebaseAdmin";
import { requirePermission, enforceBodyLimit, json } from "@/lib/apiUtils";
import { createApprovalRequest } from "@/lib/approvalEngine";
import { docCursor, logFirestoreRead, readLimit } from "@/lib/firestoreReadLogger";
import { firestoreErrorResponse, firestoreQuotaResponse, isFirestoreQuotaPaused } from "@/lib/firebaseErrors";
import { getSchoolId } from "@/lib/schoolScope";
import { blindIndex, decryptField, encryptFieldIfConfigured } from "@/lib/crypto/fieldCipher";
import { markSummaryDirty } from "@/lib/markSummaryDirty";
import { buildFeeFields, feeHeadsTotals } from "@/lib/feeModel";
import { notifyManagementUpdate } from "@/lib/push/sendPush";
import { createHash } from "node:crypto";

function normalizeText(value: unknown) {
  return String(value ?? "").trim().toLowerCase();
}

function searchKeywords(name: string, admissionNumber: string, phone: string) {
  const words = name.toLowerCase().split(/\s+/).filter(Boolean);
  return Array.from(new Set([admissionNumber.toLowerCase(), phone, ...words].filter(Boolean)));
}

/**
 * GET /api/admin/students
 * Get students with Firestore-level filtering and cursor pagination.
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await requirePermission(request, "students.view");
    if (!auth) return json({ success: false, error: "Unauthorized" }, { status: 401 });

    if (isFirestoreQuotaPaused()) {
      return firestoreQuotaResponse();
    }

    const db = adminDb();
    const searchParams = request.nextUrl.searchParams;
    const classStr = searchParams.get('class');
    const section = searchParams.get('section');
    const branchId = searchParams.get("branchId") || "";
    const schoolId = searchParams.get("schoolId") || "";
    const academicYearId = searchParams.get("academicYearId") || "";
    const classId = searchParams.get("classId") || classStr || "";
    const sectionId = searchParams.get("sectionId") || section || "";
    const status = searchParams.get("status") || "";
    // Soft-delete default: archived students stay out of every list unless the
    // caller explicitly asks for them (status=archived) or for all (status=all).
    const statusFilter = status === "all" ? "" : status || "active";
    const q = searchParams.get("q")?.trim() || "";
    const pageSize = readLimit(searchParams.get("pageSize") ?? searchParams.get("limit"), 25, 100);
    const cursor = docCursor(searchParams.get("cursor"));

    const applyScope = (baseQuery: any) => {
      let scoped = baseQuery;
      if (schoolId) scoped = scoped.where("schoolId", "==", schoolId);
      if (branchId) scoped = scoped.where("branchId", "==", branchId);
      if (academicYearId) scoped = scoped.where("academicYearId", "==", academicYearId);
      if (classId) scoped = scoped.where("class", "==", classId);
      if (sectionId) scoped = scoped.where("section", "==", sectionId);
      if (statusFilter && statusFilter !== "active") scoped = scoped.where("status", "==", statusFilter);
      return scoped;
    };

    // count=1 → return only an aggregate count for the current scope (1 read
    // per 1000 docs instead of reading every matching document).
    if (searchParams.get("count") === "1") {
      const countSnap = await applyScope(db.collection('students')).count().get();
      return json({ success: true, count: Number(countSnap.data().count || 0) });
    }

    let query: any = applyScope(db.collection('students'));
    let appliedLimit = pageSize;
    let canUseCursorPaging = false;
    let inMemorySearch = false;

    if (q) {
      const firstToken = q.toLowerCase().split(/\s+/).find((part) => part.length >= 2) || "";
      // Fast path: when searching by keyword/admission/phone token with small
      // pageSize, try indexed searchKeywords lookup before falling back to scan.
      if (firstToken && !cursor) {
        try {
          const fastSnap = (await applyScope(db.collection("students"))
            .where("searchKeywords", "array-contains", firstToken)
            .limit(Math.max(pageSize * 4, 80))
            .get()) as FirebaseFirestore.QuerySnapshot;
          if (!fastSnap.empty) {
            logFirestoreRead("StudentsAPI", "students_kw", fastSnap, { schoolId, branchId, academicYearId, classId, sectionId, q, pageSize });
            const normalized = normalizeText(q);
            const digits = normalized.replace(/\D/g, "");
            const matchedDocs = fastSnap.docs.filter((d) => {
              const data = d.data() as Record<string, unknown>;
              const st = data.status;
              if ((!statusFilter || statusFilter === "active") && !(st === undefined || st === "active")) return false;
              const name = String(data.studentNameLower ?? data.studentName ?? "").toLowerCase();
              const admission = String(data.admissionNumber ?? "").toLowerCase();
              const phone = String(data.phone ?? "").replace(/\D/g, "");
              const father = String(data.fatherName ?? "").toLowerCase();
              const mother = String(data.motherName ?? "").toLowerCase();
              const keywords = Array.isArray(data.searchKeywords) ? data.searchKeywords.map((w) => String(w).toLowerCase()) : [];
              return (
                name.includes(normalized) ||
                admission.includes(normalized) ||
                father.includes(normalized) ||
                mother.includes(normalized) ||
                (digits.length > 0 && phone.includes(digits)) ||
                keywords.some((word) => word.includes(normalized))
              );
            });
            if (matchedDocs.length > 0) {
              const fastPage = matchedDocs.slice(0, pageSize).map((doc) => {
                const { photoURL: _photo, documentURLs: _docs, ...rest } = doc.data() as Record<string, unknown>;
                return { id: doc.id, ...rest };
              });
              return json({ success: true, data: fastPage, pageSize, nextCursor: null, hasMore: false });
            }
          }
        } catch {
          // Composite index may not exist for every filter combo; fall back to capped scan below.
        }
      }

      // Fallback substring scan (capped strictly to protect Firebase read quota).
      inMemorySearch = true;
      appliedLimit = pageSize <= 10 ? 400 : 1000;
      query = query.limit(appliedLimit);
    } else {
      canUseCursorPaging = true;
      query = query.orderBy("admissionNumber", "asc");
    }

    if (cursor && canUseCursorPaging) {
      const cursorDoc = await db.collection("students").doc(cursor).get();
      if (cursorDoc.exists) query = query.startAfter(cursorDoc);
    }

    query = query.limit(canUseCursorPaging ? pageSize + 1 : appliedLimit);

    let snapshot: FirebaseFirestore.QuerySnapshot;
    let sortedInMemory = false;
    try {
      snapshot = await query.get();
    } catch (queryError: any) {
      // FAILED_PRECONDITION (code 9) → composite index missing for this
      // filter+orderBy combination. Retry without orderBy and sort in memory
      // so the page keeps working while the index is created.
      if (queryError?.code === 9 || /FAILED_PRECONDITION|requires an index/i.test(String(queryError?.message))) {
        // Keep every scope/filter (school, branch, year, class, section,
        // status) — dropping them would silently show the wrong students.
        const fallback: any = applyScope(db.collection('students'));
        snapshot = await fallback.limit(q ? (pageSize <= 10 ? 400 : 1000) : 500).get();
        sortedInMemory = true;
      } else {
        throw queryError;
      }
    }
    logFirestoreRead("StudentsAPI", "students", snapshot, { schoolId, branchId, academicYearId, classId, sectionId, status, q: q || "none", pageSize });
    let docs = snapshot.docs;
    // "active" is the default view: legacy docs may predate the status field,
    // so missing status counts as active (archived is always set explicitly).
    if (!statusFilter || statusFilter === "active") {
      docs = docs.filter((d) => {
        const s = (d.data() as Record<string, unknown>).status;
        return s === undefined || s === "active";
      });
    }
    if (inMemorySearch || sortedInMemory) {
      const normalized = normalizeText(q);
      const digits = normalized.replace(/\D/g, "");
      if (q) {
        docs = docs.filter((d) => {
          const data = d.data() as Record<string, unknown>;
          const name = String(data.studentNameLower ?? data.studentName ?? "").toLowerCase();
          const admission = String(data.admissionNumber ?? "").toLowerCase();
          const phone = String(data.phone ?? "").replace(/\D/g, "");
          const father = String(data.fatherName ?? "").toLowerCase();
          const mother = String(data.motherName ?? "").toLowerCase();
          const keywords = Array.isArray(data.searchKeywords)
            ? data.searchKeywords.map((word) => String(word).toLowerCase())
            : [];
          return (
            name.includes(normalized) ||
            admission.includes(normalized) ||
            father.includes(normalized) ||
            mother.includes(normalized) ||
            (digits.length > 0 && phone.includes(digits)) ||
            keywords.some((word) => word.includes(normalized))
          );
        });
        docs = [...docs].sort((a, b) => {
          const aData = a.data() as Record<string, unknown>;
          const bData = b.data() as Record<string, unknown>;
          const aName = String(aData.studentNameLower ?? aData.studentName ?? "").toLowerCase();
          const bName = String(bData.studentNameLower ?? bData.studentName ?? "").toLowerCase();
          const aPrefix = aName.startsWith(normalized) ? 0 : 1;
          const bPrefix = bName.startsWith(normalized) ? 0 : 1;
          if (aPrefix !== bPrefix) return aPrefix - bPrefix;
          return aName.localeCompare(bName);
        });
      } else {
        docs = [...docs].sort((a, b) =>
          String(a.data().admissionNumber ?? "").localeCompare(String(b.data().admissionNumber ?? ""))
        );
      }
    }
    const pageDocs = docs.slice(0, pageSize);
    // Latency/quota saver (Spark plan): photo + document data URLs live inside
    // the doc (no Storage on Spark) and can be ~100KB–1MB per student. Strip
    // them from LIST payloads — the edit/detail view fetches the full doc by
    // id when needed. Everything else stays for table/edit prefill.
    const students = pageDocs.map((doc: { id: string; data: () => any }) => {
      const { photoURL: _photo, documentURLs: _docs, aadhaarBlindIndex: _idx, ...rest } = doc.data() as Record<string, unknown>;
      return {
        id: doc.id,
        ...rest,
        aadhaarNumber: decryptField(rest.aadhaarNumber, "student-pii")
      };
    });

    const nextCursor = canUseCursorPaging && !sortedInMemory && snapshot.docs.length > pageSize && pageDocs.length > 0
      ? pageDocs[pageDocs.length - 1].id
      : null;

    return json({ success: true, data: students, pageSize, nextCursor, hasMore: Boolean(nextCursor) });
  } catch (error) {
    console.error('Error fetching students:', error);
    return firestoreErrorResponse(error, 'Failed to fetch students');
  }
}

/**
 * POST /api/admin/students
 * Create a new student
 */
export async function POST(request: NextRequest) {
  try {
    const auth = await requirePermission(request, "students.create");
    if (!auth) return json({ success: false, error: "Unauthorized" }, { status: 401 });

    // Photos/documents are base64 data URLs in this body — cap before parse.
    const tooBig = enforceBodyLimit(request, 10 * 1024 * 1024);
    if (tooBig) return tooBig;

    const db = adminDb();
    const body = await request.json();
    const {
      studentName,
      class: classStr,
      section,
      gender,
      fatherName,
      fatherPhone,
      fatherOccupation,
      motherName,
      motherPhone,
      motherOccupation,
      dateOfBirth,
      email,
      phone,
      address,
      villageArea,
      mandal,
      district,
      pincode,
      photoURL,
      aadhaarNumber,
      bloodGroup,
      emisId,
      nationality,
      motherTongue,
      category,
      medium,
      secondLanguage,
      admissionType,
      documentURLs,
      previousSchool,
      siblingAdmissionNumbers,
      emergencyContact,
      transportRouteId,
      transportStopName,
      transportFee
    } = body;

    // Validation — admission number is auto-generated, never client-supplied.
    if (!studentName || !classStr || !section) {
      return json(
        { success: false, error: 'Missing required fields' },
        { status: 400 }
      );
    }

    // Optional external/reference id the school may keep (e.g. govt SATS id).
    const schoolId = String(body.schoolId ?? "").trim() || getSchoolId(auth);

    // Idempotency (B5): a double-click or network retry resubmits the same
    // payload. Key = explicit client idempotencyKey when provided, else a hash
    // of the identity fields (covers double-submit without client changes).
    // Marker is written in the SAME batch as the student doc, so a repeat
    // within 10 minutes returns the original instead of creating a second
    // student (and burning a second admission number).
    const idemSource =
      typeof body.idempotencyKey === "string" && /^[\w-]{8,100}$/.test(body.idempotencyKey)
        ? `k_${body.idempotencyKey}`
        : `h_${createHash("sha256")
            .update(
              [
                normalizeText(studentName),
                String(dateOfBirth ?? ""),
                String(fatherName ?? ""),
                String(body.fatherPhone || phone || ""),
                classStr,
                section,
                schoolId
              ].join("|")
            )
            .digest("hex")
            .slice(0, 40)}`;
    const idemRef = db.collection("student_idempotency").doc(idemSource.replace(/[^a-zA-Z0-9_-]/g, "_"));
    const idemSnap = await idemRef.get();
    if (idemSnap.exists) {
      const createdAtMs = new Date(String(idemSnap.data()?.createdAt ?? 0)).getTime();
      const dupId = String(idemSnap.data()?.studentId ?? "");
      if (Date.now() - createdAtMs < 10 * 60 * 1000 && dupId) {
        const dupSnap = await db.collection("students").doc(dupId).get();
        if (dupSnap.exists) {
          return json(
            { success: true, duplicate: true, data: { id: dupSnap.id, ...(dupSnap.data() as Record<string, unknown>) } },
            { status: 200 }
          );
        }
      }
    }

    // Auto-generate a unique sequential admission number from a counter doc.
    // Prefix avoids collisions with legacy free-typed numbers ("2", "u98"...).
    const counterRef = db.collection("counters").doc("students");
    let admissionNumber = "";
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(counterRef);
      const next = Number(snap.data()?.nextAdmission ?? 1);
      admissionNumber = `SNHS${String(next).padStart(3, "0")}`;
      tx.set(counterRef, { nextAdmission: next + 1, updatedAt: new Date() }, { merge: true });
    });

    // Whether new admissions require admin approval. Controlled by the
    // settings/admissions doc (default true), overridable per-request.
    let requireApproval = true;
    try {
      const cfgSnap = await db.collection("settings").doc("admissions").get();
      const cfg = cfgSnap.exists ? cfgSnap.data() : undefined;
      if (cfg && typeof cfg.requireApproval === "boolean") requireApproval = cfg.requireApproval;
    } catch {
      // settings doc unavailable → keep default (require approval)
    }
    if (typeof body.requireApproval === "boolean") requireApproval = body.requireApproval;

    const heads = feeHeadsTotals(body.feeHeads);
    const originalFee =
      heads?.original ?? body.originalFeeAmount ?? body.annualEnrollmentFee ?? 0;
    const rawCommitted =
      body.committedPayableFee !== undefined && body.committedPayableFee !== "" && body.committedPayableFee !== null
        ? body.committedPayableFee
        : body.commitmentFee !== undefined && body.commitmentFee !== "" && body.commitmentFee !== null
          ? body.commitmentFee
          : body.totalFeeAmount !== undefined && body.totalFeeAmount !== "" && body.totalFeeAmount !== null
            ? body.totalFeeAmount
            : undefined;
    const committedPayableFee =
      heads?.committed ??
      (rawCommitted !== undefined ? rawCommitted : originalFee);
    const feeFields = buildFeeFields({
      originalFee,
      payableFee: committedPayableFee,
      paid: 0
    });

    // Create student document
    const studentData: Record<string, unknown> = {
      admissionNumber,
      admissionNo: admissionNumber,
      schoolId,
      studentName,
      studentNameLower: normalizeText(studentName),
      class: classStr,
      classId: body.classId || classStr,
      section,
      sectionId: body.sectionId || section,
      branchId: body.branchId || "default-branch",
      academicYearId: body.academicYearId || "",
      status: body.status || "active",
      rollNo: Number(body.rollNo || String(admissionNumber).replace(/\D/g, "") || 0),
      gender: gender || '',
      fatherName: fatherName || '',
      fatherPhone: fatherPhone || '',
      fatherOccupation: fatherOccupation || '',
      motherName: motherName || '',
      motherPhone: motherPhone || '',
      motherOccupation: motherOccupation || '',
      dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : null,
      email: email || '',
      phone: phone || '',
      address: address || '',
      villageArea: villageArea || '',
      mandal: mandal || '',
      district: district || '',
      pincode: pincode || '',
      photoURL: photoURL || '',
      aadhaarNumber: encryptFieldIfConfigured(String(aadhaarNumber || ''), "student-pii"),
      aadhaarBlindIndex: blindIndex(String(aadhaarNumber || ''), "aadhaar"),
      bloodGroup: bloodGroup || '',
      emisId: emisId || '',
      nationality: nationality || '',
      motherTongue: motherTongue || '',
      category: category || '',
      medium: medium || '',
      secondLanguage: secondLanguage || '',
      admissionType: admissionType || '',
      documentURLs: documentURLs || [],
      previousSchool: previousSchool || null,
      siblingAdmissionNumbers: siblingAdmissionNumbers || [],
      emergencyContact: emergencyContact || null,
      transportRouteId: transportRouteId || '',
      transportStopName: transportStopName || '',
      transportFee: Number(transportFee || 0),
      feeHeads: body.feeHeads || null,
      ...feeFields,
      attendancePercentage: 0,
      admissionStatus: requireApproval ? "pending" : "approved",
      searchKeywords: searchKeywords(studentName, admissionNumber, body.phone || phone || ""),
      feeLastUpdated: new Date(),
      createdAt: new Date(),
      updatedAt: new Date()
    };

    // Student doc + idempotency marker commit together: a repeat submission
    // can never see the student without the marker (or vice versa).
    const docRef = db.collection("students").doc();
    const createBatch = db.batch();
    createBatch.set(docRef, studentData);
    createBatch.set(idemRef, { studentId: docRef.id, createdAt: new Date().toISOString(), admissionNumber });
    await createBatch.commit();

    // Keep studentFeeSummaries in sync from day one so finance pages
    // (dues, reminders, defaulters, dashboard) see this student before
    // any payment is recorded.
    const academicYearId = String(body.academicYearId || "");
    await db.collection("studentFeeSummaries").doc(`${docRef.id}_${academicYearId || "default"}`).set({
      studentId: docRef.id,
      schoolId,
      branchId: body.branchId || "default-branch",
      academicYearId,
      classId: body.classId || classStr,
      sectionId: body.sectionId || section,
      studentName,
      admissionNumber,
      phone: phone || body.fatherPhone || '',
      className: classStr,
      sectionName: section,
      totalFee: feeFields.totalFeeAmount,
      totalPaid: feeFields.totalFeesPaid,
      totalConcession: feeFields.totalConcessionAmount,
      committedPayableFee: feeFields.committedPayableFee,
      originalFeeAmount: feeFields.originalFeeAmount,
      dueAmount: feeFields.totalFeesDue,
      updatedAt: new Date()
    }, { merge: true });

    // Raise an approval request only when approval is required.
    if (requireApproval) try {
      await createApprovalRequest({
        requestType: "admission",
        entityType: "student",
        entityId: docRef.id,
        title: `Admission: ${studentName} (${admissionNumber})`,
        description: `Class ${classStr}-${section}`,
        requestedBy: auth.uid,
        requestedByName: auth.name ?? auth.uid,
        payload: { admissionNumber, studentName, class: classStr, section }
      });
    } catch (approvalError) {
      console.error("Admission approval request failed (student still created):", approvalError);
    }

    await markSummaryDirty("student:create");
    await notifyManagementUpdate({
      title: "New Student Admission",
      body: `${studentName} · Class ${classStr}-${section} (${admissionNumber})`,
      category: "approval",
      soundType: "update",
      routeSuffix: "/students"
    });

    return json({
      success: true,
      data: { id: docRef.id, ...studentData }
    });
  } catch (error) {
    console.error('Error creating student:', error);
    return firestoreErrorResponse(error, 'Failed to create student');
  }
}

