import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebaseAdmin";

/**
 * Firestore-backed fixed-window rate limiter.
 *
 * Two layers:
 *  1. A per-instance in-memory window. It is authoritative for this lambda
 *     instance, so a burst is cut off locally without touching Firestore once
 *     the limit is reached.
 *  2. A Firestore counter in the `rate_limits` collection that all instances
 *     share, advanced with a plain read + merge write (no transaction).
 *
 * The old implementation used `runTransaction`, which turned any burst into a
 * cross-transaction contention storm: tens of thousands of ABORTED commits and
 * Rollbacks per day (the Nov 26 Firestore spike). A non-transactional
 * read/increment is slightly lossy under exact concurrency but is effectively
 * free of contention and is the right trade-off for rate limiting.
 *
 * Each accepted check costs 1 read + 1 write; rejected bursts cost nothing
 * beyond the in-memory lookup. Wire it into low-QPS, high-risk endpoints
 * (auth-ish, device ingest, public submit), not into hot listing routes.
 *
 * Firestore errors fail OPEN (allowed: true) with a warning: a datastore
 * hiccup must not lock staff/devices out of the school system. Set a TTL
 * policy on `rate_limits.expiresAt` in the Firebase console so old windows
 * are auto-deleted.
 */

type LocalWindow = { count: number; resetAt: number };

const localWindows = new Map<string, LocalWindow>();
const MAX_LOCAL_WINDOWS = 5000;

function pruneLocalWindows(now: number): void {
  if (localWindows.size <= MAX_LOCAL_WINDOWS) return;
  for (const [key, window] of localWindows) {
    if (window.resetAt <= now) localWindows.delete(key);
  }
  if (localWindows.size > MAX_LOCAL_WINDOWS) localWindows.clear();
}

function sanitize(key: string): string {
  return key.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 400);
}

/** Absolute start of the fixed window (ms epoch) for a window length. */
function windowStart(windowMs: number): number {
  return Math.floor(Date.now() / windowMs) * windowMs;
}

async function hit(params: {
  key: string;
  windowMs: number;
  maxRequests: number;
}): Promise<{ allowed: boolean; remaining: number; resetAt: Date }> {
  const start = windowStart(params.windowMs);
  const resetAt = new Date(start + params.windowMs);
  const id = `${sanitize(params.key)}__${start}`;
  const now = Date.now();

  const local = localWindows.get(id);
  if (local && local.resetAt > now) {
    if (local.count >= params.maxRequests) {
      return { allowed: false, remaining: 0, resetAt };
    }
    local.count += 1;
  } else {
    localWindows.set(id, { count: 1, resetAt: resetAt.getTime() });
  }
  pruneLocalWindows(now);

  try {
    const db = adminDb();
    const ref = db.collection("rate_limits").doc(id);
    const snap = await ref.get();
    const current = snap.exists ? Number(snap.data()?.count ?? 0) : 0;
    if (current >= params.maxRequests) {
      return { allowed: false, remaining: 0, resetAt };
    }
    const count = current + 1;
    await ref.set(
      {
        count,
        resetAt,
        expiresAt: resetAt,
        updatedAt: FieldValue.serverTimestamp(),
        // One write per hit: stamp creation metadata on the first hit instead
        // of issuing a second write.
        ...(snap.exists ? {} : { createdAt: FieldValue.serverTimestamp() })
      },
      { merge: true }
    );

    return { allowed: true, remaining: Math.max(0, params.maxRequests - count), resetAt };
  } catch (error) {
    console.error("[rateLimiter] Firestore check failed — failing open:", error);
    return { allowed: true, remaining: params.maxRequests, resetAt };
  }
}

export async function checkRateLimit(params: {
  key: string;
  maxRequests: number;
  windowMinutes: number;
}): Promise<{ allowed: boolean; remaining: number; resetAt: Date }> {
  const windowMs = Math.max(1, params.windowMinutes) * 60 * 1000;
  return hit({ key: params.key, windowMs, maxRequests: params.maxRequests });
}

export async function checkDailyRateLimit(params: {
  key: string;
  maxRequests: number;
}): Promise<{ allowed: boolean; remaining: number }> {
  // Daily windows are aligned to UTC midnight regardless of windowMinutes.
  const result = await hit({
    key: params.key,
    windowMs: 24 * 60 * 60 * 1000,
    maxRequests: params.maxRequests
  });
  return { allowed: result.allowed, remaining: result.remaining };
}

/** Deletes active (not-yet-expired) windows so an admin "reset limits" action
 * works across instances. Bounded to 500 docs per call. */
export async function resetRateLimiter(): Promise<void> {
  try {
    const db = adminDb();
    const snap = await db
      .collection("rate_limits")
      .where("expiresAt", ">=", new Date(Date.now() - 60_000))
      .limit(500)
      .get();
    if (snap.empty) return;
    const batch = db.batch();
    snap.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
  } catch (error) {
    console.error("[rateLimiter] reset failed:", error);
  }
}
