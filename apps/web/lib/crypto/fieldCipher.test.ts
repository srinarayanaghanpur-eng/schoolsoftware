import test from "node:test";
import assert from "node:assert/strict";
import {
  blindIndex,
  decryptField,
  decryptNumberArray,
  encryptField,
  encryptFieldIfConfigured,
  encryptNumberArray,
  hmacSha256Hex,
  isEncryptedField,
  maskSensitiveValue,
  prepareBiometricEmbeddingStorage
} from "./fieldCipher";

function withEnv(vars: Record<string, string | undefined>, fn: () => void) {
  const backup: Record<string, string | undefined> = {};
  for (const key of Object.keys(vars)) {
    backup[key] = process.env[key];
    if (vars[key] === undefined) delete process.env[key];
    else process.env[key] = vars[key];
  }
  try {
    fn();
  } finally {
    for (const key of Object.keys(vars)) {
      if (backup[key] === undefined) delete process.env[key];
      else process.env[key] = backup[key];
    }
  }
}

test("encryptField and decryptField round-trip with domain separation", () => {
  withEnv({ DATA_ENCRYPTION_MASTER_KEY: "test-master-key-32-bytes-minimum-1234", DATA_ENCRYPTION_PREVIOUS_KEYS: undefined }, () => {
    const secret = "123456789012";
    const enc = encryptField(secret, "student-pii");
    assert.ok(isEncryptedField(enc));
    assert.notEqual(enc, secret);
    assert.equal(decryptField(enc, "student-pii"), secret);
    // Idempotent if called again on already-encrypted envelope
    assert.equal(encryptField(enc, "student-pii"), enc);
    // Different domain/AAD must reject decryption
    assert.throws(() => decryptField(enc, "finance-accounts"));
  });
});

test("decryptField detects ciphertext tampering via GCM auth tag", () => {
  withEnv({ DATA_ENCRYPTION_MASTER_KEY: "test-master-key-32-bytes-minimum-1234" }, () => {
    const enc = encryptField("bot123:secret", "integration-secrets");
    const lastChar = enc.slice(-1) === "a" ? "b" : "a";
    const tampered = enc.slice(0, -1) + lastChar;
    assert.throws(() => decryptField(tampered, "integration-secrets"));
  });
});

test("decryptField supports zero-downtime key rotation via DATA_ENCRYPTION_PREVIOUS_KEYS", () => {
  let oldCipher = "";
  withEnv({ DATA_ENCRYPTION_MASTER_KEY: "old-master-key-v1" }, () => {
    oldCipher = encryptField("9988776655", "finance-accounts");
  });
  withEnv({
    DATA_ENCRYPTION_MASTER_KEY: "new-master-key-v2",
    DATA_ENCRYPTION_PREVIOUS_KEYS: "old-master-key-v1"
  }, () => {
    assert.equal(decryptField(oldCipher, "finance-accounts"), "9988776655");
  });
});

test("decryptField passes legacy plaintext through unchanged", () => {
  withEnv({ DATA_ENCRYPTION_MASTER_KEY: "test-master-key-32-bytes-minimum-1234" }, () => {
    assert.equal(decryptField("legacy-plain-secret", "integration-secrets"), "legacy-plain-secret");
    assert.equal(decryptField("", "integration-secrets"), "");
  });
});

test("encryptFieldIfConfigured respects STRICT_FIELD_ENCRYPTION", () => {
  withEnv({
    DATA_ENCRYPTION_MASTER_KEY: undefined,
    AI_SECRET_ENCRYPTION_KEY: undefined,
    STRICT_FIELD_ENCRYPTION: undefined
  }, () => {
    assert.equal(encryptFieldIfConfigured("plain-dev", "student-pii"), "plain-dev");
  });

  withEnv({
    DATA_ENCRYPTION_MASTER_KEY: undefined,
    AI_SECRET_ENCRYPTION_KEY: undefined,
    STRICT_FIELD_ENCRYPTION: "true"
  }, () => {
    assert.throws(() => encryptFieldIfConfigured("plain-dev", "student-pii"));
    assert.throws(() => prepareBiometricEmbeddingStorage([0.1, 0.2]), /STRICT_FIELD_ENCRYPTION/);
  });

  withEnv({
    DATA_ENCRYPTION_MASTER_KEY: "test-master-key-32-bytes-minimum-1234",
    STRICT_FIELD_ENCRYPTION: "true"
  }, () => {
    const stored = prepareBiometricEmbeddingStorage([0.1, 0.2]);
    assert.equal(stored.encrypted, true);
    if (stored.encrypted) {
      assert.ok(isEncryptedField(stored.embeddingEncrypted));
      assert.deepEqual(decryptNumberArray(stored.embeddingEncrypted, "biometrics"), [0.1, 0.2]);
    }
  });
});

test("blindIndex, number arrays, HMAC, and masking work as expected", () => {
  withEnv({ DATA_ENCRYPTION_MASTER_KEY: "test-master-key-32-bytes-minimum-1234" }, () => {
    const idx1 = blindIndex(" 123456789012 ", "aadhaar");
    const idx2 = blindIndex("123456789012", "aadhaar");
    const idxOther = blindIndex("123456789012", "loan");
    assert.equal(idx1, idx2);
    assert.notEqual(idx1, idxOther);
    assert.ok(idx1.startsWith("bi:v1:"));

    const vec = [0.125, -0.5, 0.875];
    const encVec = encryptNumberArray(vec, "biometrics");
    assert.ok(isEncryptedField(encVec));
    assert.deepEqual(decryptNumberArray(encVec, "biometrics"), vec);
    assert.deepEqual(decryptNumberArray(vec, "biometrics"), vec);

    assert.equal(hmacSha256Hex("hello").length, 64);
    assert.equal(maskSensitiveValue("123456789012"), "••••••••9012");
  });
});
