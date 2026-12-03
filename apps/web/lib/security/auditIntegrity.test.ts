import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  buildActivityLogDocument,
  buildPermanentAuditDocument,
  signAuditEntry,
  verifyAuditEntry
} from "./auditIntegrity";

function withMasterKey(value: string | undefined, fn: () => void) {
  const prev = process.env.DATA_ENCRYPTION_MASTER_KEY;
  if (value === undefined) delete process.env.DATA_ENCRYPTION_MASTER_KEY;
  else process.env.DATA_ENCRYPTION_MASTER_KEY = value;
  try {
    fn();
  } finally {
    if (prev === undefined) delete process.env.DATA_ENCRYPTION_MASTER_KEY;
    else process.env.DATA_ENCRYPTION_MASTER_KEY = prev;
  }
}

test("signAuditEntry and verifyAuditEntry detect tampering", () => {
  withMasterKey("audit-test-master-key-32-bytes-long", () => {
    const entry = {
      action: "user.role_changed",
      entityType: "user",
      entityId: "u123",
      actorId: "admin1",
      actorRole: "super_admin",
      oldValues: { role: "teacher" },
      newValues: { role: "admin" },
      createdAt: "2026-12-02T18:00:00.000Z"
    };
    const signed = { ...entry, ...signAuditEntry(entry) };
    assert.ok(signed.integrityHash);
    assert.ok(signed.integrityMac);
    assert.deepEqual(verifyAuditEntry(signed), { valid: true });

    const tampered = { ...signed, newValues: { role: "super_admin" } };
    assert.equal(verifyAuditEntry(tampered).valid, false);

    // Even if attacker recalculates SHA-256 without master key, HMAC rejects it
    const unsignedRecalc = { ...tampered, integrityHash: signAuditEntry(tampered).integrityHash };
    withMasterKey(undefined, () => {
      assert.equal(verifyAuditEntry(unsignedRecalc).valid, false);
    });
  });
});

test("permanent audit records omit expiresAt while activity logs retain 3-day expiration", () => {
  withMasterKey("audit-test-master-key-32-bytes-long", () => {
    const base = {
      action: "data.erased",
      entityType: "database",
      entityId: "chk123",
      actorId: "super1",
      actorRole: "super_admin",
      createdAt: "2026-12-03T00:00:00.000Z"
    };
    const permanent = buildPermanentAuditDocument(base);
    assert.equal("expiresAt" in permanent, false);
    assert.equal(permanent.retentionTier, "permanent");
    assert.equal(verifyAuditEntry(permanent).valid, true);

    const activity = buildActivityLogDocument(base, { seconds: 123 });
    assert.ok("expiresAt" in activity);
    assert.equal(activity.retentionTier, "activity");
    assert.equal(verifyAuditEntry(activity).valid, true);
  });
});

test("3-day cleanup never targets audit_logs or admin_audit_logs", () => {
  const cleanupSrc = readFileSync(path.join(process.cwd(), "apps/web/lib/activityLogCleanup.ts"), "utf8");
  assert.equal(/collection\(["']audit_logs["']\)/.test(cleanupSrc), false);
  assert.equal(/collection\(["']admin_audit_logs["']\)/.test(cleanupSrc), false);
  assert.equal(/collection\(["']activity_logs["']\)/.test(cleanupSrc), true);
});
