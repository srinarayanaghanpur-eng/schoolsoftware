import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { toDateKey } from "@sri-narayana/shared";
import { adminDb } from "@/lib/firebaseAdmin";
import { enforceBodyLimit, errorMessage, json, requirePermission, resolveRole } from "@/lib/apiUtils";
import { checkRateLimit } from "@/lib/quota/rateLimiter";
import { getSchoolSettings } from "@/lib/firestoreServer";
import { getSchoolId } from "@/lib/schoolScope";
import { logFirestoreRead, readLimit } from "@/lib/firestoreReadLogger";
import { getParentUidsForStudents, sendPushToUsers } from "@/lib/push/sendPush";
import {
  getTeacherAssignedClasses,
  isClassAssignedToTeacher
} from "@/lib/teacherAssignmentsServer";
import {
  STUDENT_ATTENDANCE_STATUSES,
  isStudentAttendanceStatus,
  studentAttendanceDocId,
  summarizeStudentAttendance
} from "@/lib/studentAttendance";

const COLLECTION = "student_attendance";
const STUDENTS = "students";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const markSchema = z.object({
  date: z.string().regex(DATE_RE),
  class: z.string().min(1).max(50),
  section: z.string().min(1).max(20),
  academicYearId: z.string().max(100).optional(),
  records: z
    .array(
      z.object({
        studentId: z.string().min(1).max(150),
        status: z.enum(STUDENT_ATTENDANCE_STATUSES),
        remark: z.string().max(300).optional()
      })
    )
    .min(1)
    .max(400)
});

/**
 * GET /api/admin/student-attendance?date=YYYY-MM-DD&class=6&section=A
 * Returns the class roster merged with any attendance already marked for the
 * date. Reads: 1 per student + 1 per marked record (bounded by `limit`).
 */
export async function GET(req: Request) {
  const auth = await requirePermission(req, "students.view");
  if (!auth) return json({ ok: false, error: "Access denied" }, { status: 403 });

  const role = await resolveRole(auth);
  const { searchParams } = new URL(req.url);
  const studentId = String(searchParams.get("studentId") || "").trim();
  const academicYearId = String(searchParams.get("academicYearId") || "").trim();

  const teacherAssignments =
    role === "teacher" ? await getTeacherAssignedClasses(auth.uid, auth.teacherId) : null;

  if (studentId) {
    try {
      const db = adminDb();
      if (role === "teacher") {
        const studentDoc = await db.collection(STUDENTS).doc(studentId).get();
        const studentData = studentDoc.exists ? (studentDoc.data() as Record<string, unknown>) : null;
        if (
          !studentData ||
          !teacherAssignments ||
          !isClassAssignedToTeacher(
            teacherAssignments,
            String(studentData.class || ""),
            String(studentData.section || "")
          )
        ) {
          return json({ ok: false, error: "You can only view students in your assigned classes." }, { status: 403 });
        }
      }
      const limit = readLimit(searchParams.get("limit"), 90, 200);
      const snap = await db.collection(COLLECTION).where("studentId", "==", studentId).limit(limit).get();
      logFirestoreRead("StudentAttendanceAPI", COLLECTION, snap, { studentId, academicYearId });

      const records = snap.docs
        .map((doc) => {
          const d = doc.data() as Record<string, unknown>;
          return {
            id: doc.id,
            date: String(d.date || ""),
            status: isStudentAttendanceStatus(d.status) ? d.status : "present",
            remark: String(d.remark || ""),
            academicYearId: String(d.academicYearId || ""),
            markedByName: String(d.markedByName || "")
          };
        })
        .filter((r) => !academicYearId || !r.academicYearId || r.academicYearId === academicYearId)
        .sort((a, b) => b.date.localeCompare(a.date));

      const summary = summarizeStudentAttendance(records.map((r) => r.status));
      return json({ ok: true, records, summary });
    } catch (error) {
      return json({ ok: false, error: errorMessage(error, "Failed to load student attendance") }, { status: 500 });
    }
  }

  const date = String(searchParams.get("date") || "");
  const className = String(searchParams.get("class") || "").trim();
  const section = String(searchParams.get("section") || "").trim();
  const limit = readLimit(searchParams.get("limit"), 300, 400);

  if (!DATE_RE.test(date)) return json({ ok: false, error: "date must be YYYY-MM-DD" }, { status: 400 });
  if (!className || !section) return json({ ok: false, error: "class and section are required" }, { status: 400 });

  if (role === "teacher") {
    if (!teacherAssignments || teacherAssignments.length === 0) {
      return json(
        {
          ok: false,
          error: "No class is assigned to your profile. Only teachers with assigned classes can view or mark student attendance."
        },
        { status: 403 }
      );
    }
    if (!isClassAssignedToTeacher(teacherAssignments, className, section)) {
      return json(
        { ok: false, error: `Class ${className}-${section} is not assigned to you.` },
        { status: 403 }
      );
    }
  }

  try {
    const db = adminDb();

    let rosterQuery: FirebaseFirestore.Query = db
      .collection(STUDENTS)
      .where("class", "==", className)
      .where("section", "==", section);
    if (academicYearId) rosterQuery = rosterQuery.where("academicYearId", "==", academicYearId);

    const markedQuery = db
      .collection(COLLECTION)
      .where("date", "==", date)
      .where("class", "==", className)
      .where("section", "==", section);

    const [rosterSnap, markedSnap] = await Promise.all([
      rosterQuery.limit(limit).get(),
      markedQuery.limit(limit).get()
    ]);

    logFirestoreRead("StudentAttendanceAPI", STUDENTS, rosterSnap, { className, section, academicYearId });
    logFirestoreRead("StudentAttendanceAPI", COLLECTION, markedSnap, { date, className, section });

    const marked = new Map<string, Record<string, unknown>>();
    let submittedByName = "";
    let submittedAt = "";
    for (const doc of markedSnap.docs) {
      const data = doc.data() as Record<string, unknown>;
      marked.set(String(data.studentId || doc.id.replace(`${date}_`, "")), data);
      if (!submittedByName && typeof data.markedByName === "string") submittedByName = data.markedByName;
      if (!submittedAt) submittedAt = toIsoString(data.updatedAt);
    }

    const students = rosterSnap.docs
      .map((doc) => {
        const data = doc.data() as Record<string, unknown>;
        const record = marked.get(doc.id);
        const rawStatus = record?.status;
        return {
          studentId: doc.id,
          studentName: String(data.studentName || data.name || ""),
          admissionNumber: String(data.admissionNumber || ""),
          rollNumber: String(data.rollNumber || ""),
          archived: data.status === "archived",
          status: isStudentAttendanceStatus(rawStatus) ? rawStatus : "",
          remark: String(record?.remark || ""),
          markedBy: String(record?.markedBy || ""),
          markedByName: String(record?.markedByName || ""),
          updatedAt: toIsoString(record?.updatedAt)
        };
      })
      .filter((student) => !student.archived)
      .sort((a, b) => a.studentName.localeCompare(b.studentName));

    const locked = students.some((student) => student.status !== "") || markedSnap.size > 0;

    return json({
      ok: true,
      date,
      class: className,
      section,
      academicYearId,
      locked,
      submittedByName,
      submittedAt,
      truncated: rosterSnap.size >= limit,
      summary: summarizeStudentAttendance(students.map((student) => student.status)),
      students
    });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Failed to load student attendance") }, { status: 500 });
  }
}

/**
 * POST /api/admin/student-attendance
 * Upserts only the records the client sends. Teachers can only mark attendance
 * for their assigned class(es), only for today, and only once per day; admins
 * retain full edit access for corrections.
 */
export async function POST(req: Request) {
  const auth =
    (await requirePermission(req, "students.edit")) ||
    (await requirePermission(req, "attendance.edit"));
  if (!auth) return json({ ok: false, error: "Access denied" }, { status: 403 });

  const role = await resolveRole(auth);

  const limit = await checkRateLimit({ key: `student-attendance:${auth.uid}`, maxRequests: 40, windowMinutes: 1 });
  if (!limit.allowed) return json({ ok: false, error: "Too many requests" }, { status: 429 });

  const bodyLimit = enforceBodyLimit(req, 128 * 1024);
  if (bodyLimit) return bodyLimit;

  let parsed: z.infer<typeof markSchema>;
  try {
    parsed = markSchema.parse(await req.json());
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Invalid attendance payload") }, { status: 400 });
  }

  if (role === "teacher") {
    const [teacherAssignments, schoolSettings] = await Promise.all([
      getTeacherAssignedClasses(auth.uid, auth.teacherId),
      getSchoolSettings()
    ]);
    if (teacherAssignments.length === 0) {
      return json(
        {
          ok: false,
          error: "No class is assigned to your profile. Only teachers with assigned classes can mark student attendance."
        },
        { status: 403 }
      );
    }
    if (!isClassAssignedToTeacher(teacherAssignments, parsed.class, parsed.section)) {
      return json(
        { ok: false, error: `Class ${parsed.class}-${parsed.section} is not assigned to you.` },
        { status: 403 }
      );
    }
    const todayDate = toDateKey(new Date(), schoolSettings.timezone);
    if (parsed.date !== todayDate) {
      return json(
        {
          ok: false,
          error: `Teachers can only submit today's student attendance (${todayDate}). Contact Admin for past/future dates.`
        },
        { status: 403 }
      );
    }
  }

  const schoolId = getSchoolId(auth);
  const month = parsed.date.slice(0, 7);
  const now = FieldValue.serverTimestamp();
  const db = adminDb();

  try {
    const studentIds = Array.from(new Set(parsed.records.map((record) => record.studentId)));
    const studentRefs = studentIds.map((id) => db.collection(STUDENTS).doc(id));
    const attendanceRefs = studentIds.map((id) =>
      db.collection(COLLECTION).doc(studentAttendanceDocId(parsed.date, id))
    );

    const [studentSnaps, existingAttendanceSnaps, existingClassSnap] = await Promise.all([
      Promise.all(studentRefs.map((ref) => ref.get())),
      role === "teacher" ? Promise.all(attendanceRefs.map((ref) => ref.get())) : Promise.resolve([]),
      role === "teacher"
        ? db
            .collection(COLLECTION)
            .where("date", "==", parsed.date)
            .where("class", "==", parsed.class)
            .where("section", "==", parsed.section)
            .limit(1)
            .get()
        : Promise.resolve(null)
    ]);

    if (role === "teacher") {
      const alreadyMarked =
        (existingClassSnap && !existingClassSnap.empty) ||
        existingAttendanceSnaps.some((snap) => snap.exists);
      if (alreadyMarked) {
        return json(
          {
            ok: false,
            locked: true,
            error: `Student attendance for Class ${parsed.class}-${parsed.section} on ${parsed.date} has already been submitted and locked for today. Contact Admin for corrections.`
          },
          { status: 409 }
        );
      }
    }

    const studentById = new Map<string, Record<string, unknown>>();
    for (const snap of studentSnaps) {
      if (snap.exists) studentById.set(snap.id, snap.data() as Record<string, unknown>);
    }

    const batch = db.batch();
    let written = 0;

    for (const record of parsed.records) {
      const student = studentById.get(record.studentId);
      if (!student) continue;
      if (student.status === "archived") continue;
      if (String(student.class || "").trim() !== parsed.class || String(student.section || "").trim() !== parsed.section) {
        continue;
      }

      const ref = db.collection(COLLECTION).doc(studentAttendanceDocId(parsed.date, record.studentId));
      batch.set(
        ref,
        {
          studentId: record.studentId,
          studentName: String(student.studentName || student.name || ""),
          admissionNumber: String(student.admissionNumber || ""),
          class: parsed.class,
          section: parsed.section,
          date: parsed.date,
          month,
          status: record.status,
          remark: record.remark?.trim() || "",
          schoolId: String(student.schoolId || schoolId),
          branchId: String(student.branchId || "default-branch"),
          academicYearId: String(parsed.academicYearId || student.academicYearId || ""),
          markedBy: auth.uid,
          markedByName: String(auth.name || auth.email || ""),
          updatedAt: now
        },
        { merge: true }
      );
      written += 1;
    }

    if (written > 0) await batch.commit();

    const absentStudentIds = parsed.records
      .filter((record) => record.status === "absent" && studentById.has(record.studentId))
      .map((record) => record.studentId);
    if (absentStudentIds.length > 0) {
      const parentUids = await getParentUidsForStudents(absentStudentIds);
      await sendPushToUsers(parentUids, {
        title: "Absence Alert",
        body: `Your child (${parsed.class}-${parsed.section}) was marked absent on ${parsed.date}.`,
        category: "attendance",
        soundType: "alert",
        route: "/parent/attendance",
        data: { date: parsed.date }
      });
    }

    return json({ ok: true, written, skipped: parsed.records.length - written, date: parsed.date });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Failed to save student attendance") }, { status: 500 });
  }
}

function toIsoString(value: unknown): string {
  if (!value) return "";
  if (value instanceof Date) return value.toISOString();
  const maybe = value as { toDate?: () => Date };
  if (typeof maybe.toDate === "function") {
    try {
      return maybe.toDate().toISOString();
    } catch {
      return "";
    }
  }
  return typeof value === "string" ? value : "";
}

export const dynamic = "force-dynamic";
