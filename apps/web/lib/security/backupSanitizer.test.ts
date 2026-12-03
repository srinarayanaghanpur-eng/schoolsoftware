import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeBackupDocument } from "./backupSanitizer";
import { isEncryptedField } from "../crypto/fieldCipher";

function withMasterKey(value: string | undefined, fn: () => void) {
  const prev = process.env.DATA_ENCRYPTION_MASTER_KEY;
  const prevAi = process.env.AI_SECRET_ENCRYPTION_KEY;
  if (value === undefined) {
    delete process.env.DATA_ENCRYPTION_MASTER_KEY;
    delete process.env.AI_SECRET_ENCRYPTION_KEY;
  } else {
    process.env.DATA_ENCRYPTION_MASTER_KEY = value;
  }
  try {
    fn();
  } finally {
    if (prev === undefined) delete process.env.DATA_ENCRYPTION_MASTER_KEY;
    else process.env.DATA_ENCRYPTION_MASTER_KEY = prev;
    if (prevAi === undefined) delete process.env.AI_SECRET_ENCRYPTION_KEY;
    else process.env.AI_SECRET_ENCRYPTION_KEY = prevAi;
  }
}

test("sanitizeBackupDocument strips secrets from settings, telegram, reminder, communication, and AI collections", () => {
  const cases: Array<[string, Record<string, unknown>, string[]]> = [
    ["settings", { schoolName: "SNHS", biometricApiSecret: "bio-secret-123" }, ["biometricApiSecret"]],
    ["telegram_admin_settings", { enabled: true, botToken: "123:ABC", webhookSecret: "wh-sec" }, ["botToken", "webhookSecret"]],
    ["fee_reminder_settings", { enabled: true, whatsappApiKey: "wa-key", smsApiKey: "sms-key" }, ["whatsappApiKey", "smsApiKey"]],
    ["communication_settings", { smsEnabled: true, smsApiKey: "comm-sms", whatsappToken: "comm-wa" }, ["smsApiKey", "whatsappToken"]],
    ["aiSettings", { model: "gemini", encryptedApiKey: "iv:tag:cipher", maskedApiKey: "AIza***" }, ["encryptedApiKey", "maskedApiKey"]]
  ];

  for (const [collection, doc, secretKeys] of cases) {
    const { data, strippedFields } = sanitizeBackupDocument(collection, doc);
    for (const key of secretKeys) {
      assert.equal(key in data, false, `${collection}.${key} must be stripped`);
      assert.ok(strippedFields.includes(`${collection}.${key}`));
    }
  }
  // Non-secret fields remain intact for restore
  const { data: restoredSettings } = sanitizeBackupDocument("settings", {
    schoolName: "SNHS",
    geofenceRadiusMeters: 150,
    biometricApiSecret: "bio-secret-123"
  });
  assert.equal(restoredSettings.schoolName, "SNHS");
  assert.equal(restoredSettings.geofenceRadiusMeters, 150);
});

test("sanitizeBackupDocument protects biometric embeddings and PII/account numbers with and without master key", () => {
  withMasterKey(undefined, () => {
    const face = sanitizeBackupDocument("teacher_faces", { teacherId: "t1", embedding: [0.1, 0.2] });
    assert.equal("embedding" in face.data, false);
    assert.equal(face.data.embeddingRedacted, true);

    const stu = sanitizeBackupDocument("students", { studentName: "Aarav", aadhaarNumber: "123456789012" });
    assert.equal(stu.data.aadhaarNumber, "••••••••9012");
  });

  withMasterKey("backup-test-master-key-32-bytes-long", () => {
    const face = sanitizeBackupDocument("teacher_faces", { teacherId: "t1", embedding: [0.1, 0.2] });
    assert.equal("embedding" in face.data, false);
    assert.ok(isEncryptedField(face.data.embeddingEncrypted));

    const stu = sanitizeBackupDocument("students", { studentName: "Aarav", aadhaarNumber: "123456789012" });
    assert.ok(isEncryptedField(stu.data.aadhaarNumber));

    const bank = sanitizeBackupDocument("bank_accounts", { bankName: "SBI", accountNumber: "9876543210" });
    assert.ok(isEncryptedField(bank.data.accountNumber));

    const bus = sanitizeBackupDocument("bus_finance", { vehicleNumber: "TS09", loanAccountNumber: "LN123456" });
    assert.ok(isEncryptedField(bus.data.loanAccountNumber));
  });
});
