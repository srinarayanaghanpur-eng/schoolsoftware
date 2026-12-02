import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebaseAdmin";

export type AiLogEntry = {
  schoolId: string;
  userId: string;
  userName: string;
  role: string;
  feature: string;
  promptType: string;
  inputPreview: string;
  outputPreview: string;
  status: "success" | "failed";
  errorMessage?: string;
  createdAt: FirebaseFirestore.FieldValue;
};

export async function aiLog(entry: Omit<AiLogEntry, "createdAt">): Promise<void> {
  try {
    const db = adminDb();
    await db.collection("aiLogs").add({
      ...entry,
      createdAt: FieldValue.serverTimestamp(),
    });
  } catch (error) {
    console.error("[aiLogger] Failed to write log:", error);
  }
}

export async function getAiLogs(params: {
  schoolId: string;
  limit?: number;
  cursor?: string;
  feature?: string;
  status?: string;
}): Promise<{ logs: Array<Record<string, unknown>>; nextCursor: string | null }> {
  const db = adminDb();
  const pageSize = Math.min(Math.max(params.limit || 25, 1), 100);

  // Query by createdAt desc only and filter schoolId/feature/status in memory
  // so Firestore never fails with HTTP 400 (FAILED_PRECONDITION) on missing composite indexes.
  let query: FirebaseFirestore.Query = db.collection("aiLogs").orderBy("createdAt", "desc");

  if (params.cursor) {
    const cursorDoc = await db.collection("aiLogs").doc(params.cursor).get();
    if (cursorDoc.exists) {
      query = query.startAfter(cursorDoc);
    }
  }

  const batchLimit = Math.min(pageSize * 6, 300);
  const snapshot = await query.limit(batchLimit).get();
  const filtered: Array<Record<string, unknown> & { id: string }> = [];
  let lastScannedId: string | null = null;

  for (const doc of snapshot.docs) {
    lastScannedId = doc.id;
    const row = doc.data() as Record<string, unknown>;
    if (params.schoolId && row.schoolId && String(row.schoolId) !== params.schoolId) continue;
    if (params.feature && String(row.feature || "") !== params.feature) continue;
    if (params.status && String(row.status || "") !== params.status) continue;
    filtered.push({ id: doc.id, ...row });
    if (filtered.length >= pageSize + 1) break;
  }

  const hasMore = filtered.length > pageSize || (snapshot.docs.length >= batchLimit && Boolean(lastScannedId));
  const logs = filtered.slice(0, pageSize);
  const nextCursor = hasMore && logs.length > 0 ? logs[logs.length - 1].id : null;

  return { logs, nextCursor };
}
