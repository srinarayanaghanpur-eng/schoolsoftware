import test from "node:test";
import assert from "node:assert/strict";
import { planDocumentEncryptionMigration } from "./migrate-field-encryption.mjs";
import { decryptField, decryptNumberArray, isEncryptedField } from "../apps/web/lib/crypto/fieldCipher.ts";

test("migrate-field-encryption plans idempotent AES-256-GCM upgrades compatible with fieldCipher", () => {
  const masterKey = "migration-test-master-key-32-bytes-123";
  process.env.DATA_ENCRYPTION_MASTER_KEY = masterKey;

  const studentPlan = planDocumentEncryptionMigration(
    "students",
    "stu1",
    { studentName: "Aarav", aadhaarNumber: "123456789012" },
    { masterKey }
  );
  assert.deepEqual(studentPlan.migratedFields.sort(), ["aadhaarBlindIndex", "aadhaarNumber"]);
  assert.ok(isEncryptedField(studentPlan.updates.aadhaarNumber));
  assert.equal(decryptField(studentPlan.updates.aadhaarNumber, "student-pii"), "123456789012");

  // Re-running on the migrated document must be a no-op (idempotent)
  const rerun = planDocumentEncryptionMigration(
    "students",
    "stu1",
    { studentName: "Aarav", ...studentPlan.updates },
    { masterKey }
  );
  assert.equal(rerun.migratedFields.length, 0);

  // Settings only targets settings/school biometricApiSecret
  const otherSettings = planDocumentEncryptionMigration(
    "settings",
    "payment",
    { biometricApiSecret: "ignored" },
    { masterKey }
  );
  assert.equal(otherSettings.migratedFields.length, 0);

  const schoolSettings = planDocumentEncryptionMigration(
    "settings",
    "school",
    { biometricApiSecret: "bio-sec-123" },
    { masterKey }
  );
  assert.deepEqual(schoolSettings.migratedFields, ["biometricApiSecret"]);
  assert.equal(decryptField(schoolSettings.updates.biometricApiSecret, "integration-secrets"), "bio-sec-123");

  // Biometrics embedding migration deletes plaintext and encrypts into embeddingEncrypted
  const facePlan = planDocumentEncryptionMigration(
    "teacher_faces",
    "t1",
    { embedding: [0.25, -0.5, 0.75] },
    { masterKey, deleteFieldMarker: "__DEL__" }
  );
  assert.equal(facePlan.updates.embedding, "__DEL__");
  assert.deepEqual(decryptNumberArray(facePlan.updates.embeddingEncrypted, "biometrics"), [0.25, -0.5, 0.75]);
});
