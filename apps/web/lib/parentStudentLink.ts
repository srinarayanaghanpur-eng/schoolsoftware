import { adminDb } from "@/lib/firebaseAdmin";
import type { ParentStudentLink } from "@sri-narayana/shared";
import { cached, invalidateServerCache } from "@/lib/serverCache";
import { PARENT_DIRECTORY_CACHE } from "@/lib/parentDirectoryIndex";

const PARENT_LINKS_CACHE = "parent-student-links";
const LINK_CACHE_TTL_MS = 60_000;

export async function linkParentToStudent(
  parentUid: string,
  studentId: string,
  relationship: "father" | "mother" | "guardian" | "other",
  isPrimary: boolean
): Promise<string> {
  const docRef = adminDb().collection("parent_student_links").doc();
  const link: ParentStudentLink = {
    parentUid,
    studentId,
    relationship,
    isPrimary,
    createdAt: new Date().toISOString()
  };
  await docRef.set(link);
  invalidateServerCache(PARENT_LINKS_CACHE, `parent:${parentUid}`);
  invalidateServerCache(PARENT_LINKS_CACHE, `student:${studentId}`);
  invalidateServerCache(PARENT_DIRECTORY_CACHE);
  return docRef.id;
}

export async function unlinkParentFromStudent(linkId: string): Promise<void> {
  const docRef = adminDb().collection("parent_student_links").doc(linkId);
  const snap = await docRef.get();
  const data = snap.data() as ParentStudentLink | undefined;
  await docRef.delete();
  if (data?.parentUid) invalidateServerCache(PARENT_LINKS_CACHE, `parent:${data.parentUid}`);
  if (data?.studentId) invalidateServerCache(PARENT_LINKS_CACHE, `student:${data.studentId}`);
  invalidateServerCache(PARENT_DIRECTORY_CACHE);
}

export async function getStudentsForParent(parentUid: string): Promise<ParentStudentLink[]> {
  return cached(PARENT_LINKS_CACHE, `parent:${parentUid}`, LINK_CACHE_TTL_MS, async () => {
    const snapshot = await adminDb()
      .collection("parent_student_links")
      .where("parentUid", "==", parentUid)
      .get();

    return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() } as ParentStudentLink));
  });
}

export async function getParentsForStudent(studentId: string): Promise<ParentStudentLink[]> {
  return cached(PARENT_LINKS_CACHE, `student:${studentId}`, LINK_CACHE_TTL_MS, async () => {
    const snapshot = await adminDb()
      .collection("parent_student_links")
      .where("studentId", "==", studentId)
      .get();

    return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() } as ParentStudentLink));
  });
}

