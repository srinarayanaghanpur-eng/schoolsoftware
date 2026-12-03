import "server-only";
import { Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebaseAdmin";

export const ACTIVITY_LOG_RETENTION_DAYS = 3;
export const ACTIVITY_LOG_RETENTION_MS = ACTIVITY_LOG_RETENTION_DAYS * 24 * 60 * 60 * 1000;
const AUTO_SWEEP_INTERVAL_MS = 4 * 60 * 60 * 1000;
const BATCH_DELETE_LIMIT = 350;
const METADATA_DOC_PATH = "system_metadata/activity_log_cleanup";

let activeSweepPromise: Promise<{ ran: boolean; deleted: number; cutoffIso: string }> | null = null;
let lastCheckedAtMemory = 0;

export function activityLogCutoffDate(nowMs = Date.now()): Date {
  return new Date(nowMs - ACTIVITY_LOG_RETENTION_MS);
}

export function activityLogCutoffIso(nowMs = Date.now()): string {
  return activityLogCutoffDate(nowMs).toISOString();
}

export function activityLogExpiresAtTimestamp(nowMs = Date.now()): Timestamp {
  return Timestamp.fromMillis(nowMs + ACTIVITY_LOG_RETENTION_MS);
}

async function deleteQueryBatch(query: FirebaseFirestore.Query): Promise<number> {
  const snap = await query.limit(BATCH_DELETE_LIMIT).get().catch(() => null);
  if (!snap || snap.empty) return 0;

  const batch = adminDb().batch();
  for (const doc of snap.docs) {
    batch.delete(doc.ref);
  }
  await batch.commit();
  return snap.size;
}

/**
 * Deletes ordinary activity logs (`activity_logs`) and expired Telegram card
 * refs older than 3 days (72h) in bounded Spark-safe batches. Security and
 * financial audit records in `audit_logs` and `admin_audit_logs` are preserved
 * permanently and never purged by this sweep.
 */
export const PRUNED_EPHEMERAL_COLLECTIONS = [
  "activity_logs",
  "telegram_alert_messages",
  "telegram_callback_refs"
] as const;

export async function pruneExpiredActivityLogs(opts?: {
  force?: boolean;
}): Promise<{ ran: boolean; deleted: number; cutoffIso: string }> {
  const nowMs = Date.now();
  const cutoffIso = activityLogCutoffIso(nowMs);
  const cutoffTs = Timestamp.fromMillis(nowMs - ACTIVITY_LOG_RETENTION_MS);

  if (!opts?.force && nowMs - lastCheckedAtMemory < AUTO_SWEEP_INTERVAL_MS) {
    return { ran: false, deleted: 0, cutoffIso };
  }

  if (activeSweepPromise) {
    return activeSweepPromise;
  }

  activeSweepPromise = (async () => {
    try {
      const db = adminDb();
      const metaRef = db.doc(METADATA_DOC_PATH);

      if (!opts?.force) {
        const metaSnap = await metaRef.get().catch(() => null);
        const lastRunMs = Number(metaSnap?.data()?.lastRunMs ?? 0);
        if (lastRunMs > 0 && nowMs - lastRunMs < AUTO_SWEEP_INTERVAL_MS) {
          lastCheckedAtMemory = nowMs;
          return { ran: false, deleted: 0, cutoffIso };
        }
      }

      const counts = await Promise.all([
        deleteQueryBatch(db.collection("activity_logs").where("createdAt", "<", cutoffIso)),
        deleteQueryBatch(db.collection("activity_logs").where("expiresAt", "<", cutoffTs)),
        deleteQueryBatch(db.collection("telegram_alert_messages").where("updatedAt", "<", cutoffIso)),
        deleteQueryBatch(db.collection("telegram_callback_refs").where("createdAt", "<", cutoffIso))
      ]);

      const deleted = counts.reduce((sum, n) => sum + n, 0);
      lastCheckedAtMemory = nowMs;

      await metaRef
        .set(
          {
            lastRunMs: nowMs,
            lastRunAt: new Date(nowMs).toISOString(),
            cutoffIso,
            retentionDays: ACTIVITY_LOG_RETENTION_DAYS,
            lastDeletedCount: deleted
          },
          { merge: true }
        )
        .catch(() => undefined);

      return { ran: true, deleted, cutoffIso };
    } finally {
      activeSweepPromise = null;
    }
  })();

  return activeSweepPromise;
}
