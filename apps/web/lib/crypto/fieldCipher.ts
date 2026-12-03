import crypto from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const ENVELOPE_PREFIX = "enc:v1:";
const HKDF_SALT = Buffer.from("narayana-os-erp-hkdf-v1", "utf8");

export type CipherPurpose =
  | "integration-secrets"
  | "student-pii"
  | "finance-accounts"
  | "biometrics"
  | "ai-secrets"
  | "audit-hmac"
  | "blind-index";

const derivedKeyCache = new Map<string, Buffer>();

function getPrimaryRawMasterKey(): string {
  return (
    process.env.DATA_ENCRYPTION_MASTER_KEY?.trim() ||
    process.env.AI_SECRET_ENCRYPTION_KEY?.trim() ||
    ""
  );
}

function getAllRawMasterKeys(): string[] {
  const keys: string[] = [];
  const primary = getPrimaryRawMasterKey();
  if (primary) keys.push(primary);

  const aiFallback = process.env.AI_SECRET_ENCRYPTION_KEY?.trim();
  if (aiFallback && !keys.includes(aiFallback)) {
    keys.push(aiFallback);
  }

  const previous = process.env.DATA_ENCRYPTION_PREVIOUS_KEYS?.trim();
  if (previous) {
    for (const candidate of previous.split(",")) {
      const trimmed = candidate.trim();
      if (trimmed && !keys.includes(trimmed)) {
        keys.push(trimmed);
      }
    }
  }
  return keys;
}

function deriveSubkey(rawMasterKey: string, purpose: CipherPurpose): Buffer {
  const masterDigest = crypto.createHash("sha256").update(rawMasterKey, "utf8").digest("hex");
  const cacheKey = `${masterDigest}:${purpose}`;
  const cached = derivedKeyCache.get(cacheKey);
  if (cached) return cached;

  const derived = Buffer.from(
    crypto.hkdfSync("sha256", Buffer.from(rawMasterKey, "utf8"), HKDF_SALT, Buffer.from(purpose, "utf8"), 32)
  );
  if (derivedKeyCache.size > 128) derivedKeyCache.clear();
  derivedKeyCache.set(cacheKey, derived);
  return derived;
}

export function hasMasterEncryptionKey(): boolean {
  return Boolean(getPrimaryRawMasterKey());
}

export function isStrictEncryptionEnabled(): boolean {
  return process.env.STRICT_FIELD_ENCRYPTION === "true";
}

export function isEncryptedField(value: unknown): boolean {
  return typeof value === "string" && value.startsWith(ENVELOPE_PREFIX);
}

/**
 * Encrypts a string using AES-256-GCM with an HKDF-derived domain key.
 * Output format: `enc:v1:<ivHex>:<tagHex>:<cipherHex>`.
 */
export function encryptField(plaintext: string, purpose: CipherPurpose): string {
  if (!plaintext) return "";
  if (isEncryptedField(plaintext)) return plaintext;

  const master = getPrimaryRawMasterKey();
  if (!master) {
    throw new Error("Missing DATA_ENCRYPTION_MASTER_KEY (or AI_SECRET_ENCRYPTION_KEY) environment variable");
  }

  const key = deriveSubkey(master, purpose);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  cipher.setAAD(Buffer.from(purpose, "utf8"));
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENVELOPE_PREFIX}${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

/**
 * Encrypts when a master key is configured; otherwise returns plaintext in
 * non-strict dev environments (or throws when STRICT_FIELD_ENCRYPTION=true).
 */
export function encryptFieldIfConfigured(plaintext: string, purpose: CipherPurpose): string {
  if (!plaintext) return "";
  if (isEncryptedField(plaintext)) return plaintext;
  if (!hasMasterEncryptionKey()) {
    if (process.env.STRICT_FIELD_ENCRYPTION === "true") {
      throw new Error("STRICT_FIELD_ENCRYPTION is enabled but no encryption master key is set");
    }
    return plaintext;
  }
  return encryptField(plaintext, purpose);
}

/**
 * Decrypts `enc:v1:...` values across the current and rotated previous keys.
 * Legacy plaintext strings (without `enc:v1:`) pass through unchanged so
 * existing Firestore records continue working until re-saved.
 */
export function decryptField(value: unknown, purpose: CipherPurpose): string {
  if (typeof value !== "string" || !value) return "";
  if (!isEncryptedField(value)) return value;

  const payload = value.slice(ENVELOPE_PREFIX.length);
  const parts = payload.split(":");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted field envelope");
  }
  const [ivHex, tagHex, dataHex] = parts;
  const iv = Buffer.from(ivHex, "hex");
  const tag = Buffer.from(tagHex, "hex");
  const data = Buffer.from(dataHex, "hex");

  const keys = getAllRawMasterKeys();
  if (keys.length === 0) {
    throw new Error("Cannot decrypt encrypted field without DATA_ENCRYPTION_MASTER_KEY");
  }

  let lastError: unknown;
  for (const rawKey of keys) {
    try {
      const key = deriveSubkey(rawKey, purpose);
      const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
      decipher.setAAD(Buffer.from(purpose, "utf8"));
      decipher.setAuthTag(tag);
      const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
      return decrypted.toString("utf8");
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Failed to decrypt field");
}

/**
 * Computes a deterministic HMAC-SHA256 blind index for exact-match queries
 * on encrypted fields (e.g., Aadhaar lookups) without storing plaintext.
 */
export function blindIndex(value: string, scope = "default"): string {
  const normalized = value.trim().toLowerCase();
  if (!normalized) return "";
  const master = getPrimaryRawMasterKey();
  if (!master) {
    return `sha256:${crypto.createHash("sha256").update(`${scope}:${normalized}`, "utf8").digest("hex")}`;
  }
  const key = deriveSubkey(master, "blind-index");
  const mac = crypto.createHmac("sha256", key).update(`${scope}:${normalized}`, "utf8").digest("hex");
  return `bi:v1:${mac}`;
}

export function hmacSha256Hex(payload: string, purpose: CipherPurpose = "audit-hmac"): string {
  const master = getPrimaryRawMasterKey();
  if (!master) return "";
  const key = deriveSubkey(master, purpose);
  return crypto.createHmac("sha256", key).update(payload, "utf8").digest("hex");
}

export function encryptNumberArray(values: number[], purpose: CipherPurpose = "biometrics"): string {
  return encryptFieldIfConfigured(JSON.stringify(values), purpose);
}

/**
 * Prepares a biometric embedding for Firestore persistence. Never falls back
 * to plaintext when `STRICT_FIELD_ENCRYPTION=true` and no master key is set.
 */
export function prepareBiometricEmbeddingStorage(values: number[]):
  | { encrypted: true; embeddingEncrypted: string }
  | { encrypted: false; embedding: number[] } {
  if (hasMasterEncryptionKey()) {
    return {
      encrypted: true,
      embeddingEncrypted: encryptField(JSON.stringify(values), "biometrics")
    };
  }
  if (isStrictEncryptionEnabled()) {
    throw new Error("STRICT_FIELD_ENCRYPTION is enabled but no encryption master key is set");
  }
  return { encrypted: false, embedding: values };
}

export function decryptNumberArray(raw: unknown, purpose: CipherPurpose = "biometrics"): number[] {
  if (Array.isArray(raw)) {
    return raw.map((n) => Number(n)).filter((n) => Number.isFinite(n));
  }
  if (typeof raw === "string" && raw) {
    const jsonText = decryptField(raw, purpose);
    const parsed = JSON.parse(jsonText);
    if (Array.isArray(parsed)) {
      return parsed.map((n) => Number(n)).filter((n) => Number.isFinite(n));
    }
  }
  return [];
}

export function maskSensitiveValue(value: unknown, visibleEnd = 4): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) return "";
  if (text.length <= visibleEnd) return "*".repeat(text.length);
  return `${"•".repeat(Math.max(4, text.length - visibleEnd))}${text.slice(-visibleEnd)}`;
}
