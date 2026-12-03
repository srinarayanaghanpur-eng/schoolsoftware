import crypto from "node:crypto";
import { hasMasterEncryptionKey, hmacSha256Hex } from "../crypto/fieldCipher";

const SIGNED_FIELDS = [
  "action",
  "entityType",
  "entityId",
  "actorId",
  "actorRole",
  "oldValues",
  "newValues",
  "reason",
  "branch",
  "deviceInfo",
  "ipAddress",
  "approvalId",
  "academicYearId",
  "source",
  "createdAt"
] as const;

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value && typeof value === "object") {
    if ("toDate" in value && typeof (value as { toDate?: unknown }).toDate === "function") {
      return (value as { toDate: () => Date }).toDate().toISOString();
    }
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const v = (value as Record<string, unknown>)[key];
      if (v !== undefined) sorted[key] = sortValue(v);
    }
    return sorted;
  }
  return value;
}

export function canonicalAuditPayload(entry: Record<string, unknown>): string {
  const subset: Record<string, unknown> = {};
  for (const key of SIGNED_FIELDS) {
    if (entry[key] !== undefined) {
      subset[key] = sortValue(entry[key]);
    }
  }
  return JSON.stringify(subset);
}

export function signAuditEntry(entry: Record<string, unknown>): {
  integrityVersion: number;
  integrityHash: string;
  integrityMac?: string;
} {
  const payload = canonicalAuditPayload(entry);
  const integrityHash = crypto.createHash("sha256").update(payload, "utf8").digest("hex");
  const integrityMac = hasMasterEncryptionKey() ? hmacSha256Hex(payload, "audit-hmac") : undefined;
  return {
    integrityVersion: 1,
    integrityHash,
    ...(integrityMac ? { integrityMac } : {})
  };
}

function constantTimeHexEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
}

export function verifyAuditEntry(entry: Record<string, unknown>): {
  valid: boolean;
  reason?: string;
} {
  const storedHash = typeof entry.integrityHash === "string" ? entry.integrityHash : "";
  if (!storedHash) {
    return { valid: false, reason: "Missing integrityHash" };
  }
  const payload = canonicalAuditPayload(entry);
  const expectedHash = crypto.createHash("sha256").update(payload, "utf8").digest("hex");
  if (!constantTimeHexEqual(storedHash, expectedHash)) {
    return { valid: false, reason: "SHA-256 digest mismatch" };
  }

  const storedMac = typeof entry.integrityMac === "string" ? entry.integrityMac : "";
  if (storedMac) {
    if (!hasMasterEncryptionKey()) {
      return { valid: false, reason: "Master key unavailable to verify HMAC" };
    }
    const expectedMac = hmacSha256Hex(payload, "audit-hmac");
    if (!constantTimeHexEqual(storedMac, expectedMac)) {
      return { valid: false, reason: "HMAC-SHA256 signature mismatch" };
    }
  }

  return { valid: true };
}

/**
 * Builds a permanent, signed security/financial audit document with NO
 * short-lived `expiresAt` field so 3-day activity log pruning never deletes it.
 */
export function buildPermanentAuditDocument(baseEntry: Record<string, unknown>): Record<string, unknown> {
  const clean = { ...baseEntry };
  delete clean.expiresAt;
  return {
    ...clean,
    ...signAuditEntry(clean),
    retentionTier: "permanent"
  };
}

/**
 * Builds an ordinary short-lived activity log document (`activity_logs`)
 * subject to 3-day retention pruning.
 */
export function buildActivityLogDocument(
  baseEntry: Record<string, unknown>,
  expiresAt: unknown
): Record<string, unknown> {
  return {
    ...baseEntry,
    ...signAuditEntry(baseEntry),
    retentionTier: "activity",
    expiresAt
  };
}
