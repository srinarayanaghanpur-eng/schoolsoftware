import { adminDb } from "./firebaseAdmin";

const ASSIGNMENTS_COLLECTION = "subject_assignments";

export type TeacherClassAssignment = {
  className?: unknown;
  section?: unknown;
};

/**
 * Loads `subject_assignments` rows belonging to a teacher account.
 * Resolves `teacherId` from token claim or `users/{uid}` document.
 */
export async function getTeacherAssignedClasses(
  uid: string,
  tokenTeacherId?: unknown
): Promise<TeacherClassAssignment[]> {
  const db = adminDb();
  let teacherId = typeof tokenTeacherId === "string" ? tokenTeacherId.trim() : "";
  if (!teacherId) {
    const userSnap = await db.collection("users").doc(uid).get();
    const data = userSnap.exists ? (userSnap.data() as Record<string, unknown>) : undefined;
    if (typeof data?.teacherId === "string") teacherId = data.teacherId.trim();
  }
  if (!teacherId) return [];
  const snap = await db
    .collection(ASSIGNMENTS_COLLECTION)
    .where("teacherId", "==", teacherId)
    .limit(200)
    .get();
  return snap.docs.map((doc) => doc.data() as TeacherClassAssignment);
}

/**
 * Checks whether `(className, section)` matches at least one assigned class for the teacher.
 * When `section` is empty (e.g., class-wide homework), matches any assignment in that class.
 */
export function isClassAssignedToTeacher(
  assignments: TeacherClassAssignment[],
  className: string,
  section = ""
): boolean {
  const targetClass = className.trim();
  const targetSection = section.trim();
  return assignments.some((item) => {
    const cls = String(item.className ?? "").trim();
    const sec = String(item.section ?? "").trim();
    if (cls !== targetClass) return false;
    if (!targetSection) return true;
    return sec === "" || sec === targetSection;
  });
}
