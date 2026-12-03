const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { SecureStore } = require("./secureStore");

test("SecureStore fails closed when requireEncryption is true and safeStorage is unavailable", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "secure-store-test-"));
  const store = new SecureStore(path.join(dir, "secrets.json"), null, { requireEncryption: true });
  store.init();
  assert.throws(() => store.set("smsToken", "secret-123"), /safeStorage/i);
});

test("SecureStore encrypts and decrypts via safeStorage when available", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "secure-store-test-"));
  const fakeSafeStorage = {
    isEncryptionAvailable: () => true,
    encryptString: (s) => Buffer.from(`enc:${s}`, "utf8"),
    decryptString: (b) => b.toString("utf8").replace(/^enc:/, "")
  };
  const store = new SecureStore(path.join(dir, "secrets.json"), fakeSafeStorage, { requireEncryption: true });
  store.init();
  store.set("smsToken", "secret-123");
  assert.equal(store.get("smsToken"), "secret-123");
});
