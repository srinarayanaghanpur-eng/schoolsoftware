import {
  encryptFieldIfConfigured,
  hasMasterEncryptionKey,
  isEncryptedField,
  maskSensitiveValue
} from "../crypto/fieldCipher";

const SECRET_CONFIG_COLLECTIONS = new Set([
  "settings",
  "telegram_admin_settings",
  "fee_reminder_settings",
  "communication_settings",
  "aiSettings"
]);

const CONFIG_SECRET_FIELDS = new Set([
  "biometricApiSecret",
  "whatsappApiKey",
  "smsApiKey",
  "whatsappToken",
  "botToken",
  "webhookSecret",
  "encryptedApiKey",
  "apiKey",
  "maskedApiKey",
  "deviceSecret"
]);

function protectValue(
  raw: unknown,
  purpose: "student-pii" | "finance-accounts"
): unknown {
  if (typeof raw !== "string" || !raw) return raw;
  if (isEncryptedField(raw)) return raw;
  if (hasMasterEncryptionKey()) {
    return encryptFieldIfConfigured(raw, purpose);
  }
  return maskSensitiveValue(raw);
}

/**
 * Sanitizes a Firestore document before including it in a downloadable JSON
 * backup. Strips integration/webhook secrets and ensures biometric vectors,
 * Aadhaar numbers, and bank/loan account numbers are encrypted or redacted.
 */
export function sanitizeBackupDocument(
  collectionName: string,
  rawData: Record<string, unknown>
): { data: Record<string, unknown>; strippedFields: string[] } {
  const out: Record<string, unknown> = { ...rawData };
  const strippedFields: string[] = [];

  if (SECRET_CONFIG_COLLECTIONS.has(collectionName)) {
    for (const field of CONFIG_SECRET_FIELDS) {
      if (field in out && out[field] !== "" && out[field] !== undefined && out[field] !== null) {
        strippedFields.push(`${collectionName}.${field}`);
      }
      if (field in out) {
        delete out[field];
      }
    }
    return { data: out, strippedFields };
  }

  if (collectionName === "teacher_faces") {
    if (Array.isArray(out.embedding)) {
      if (hasMasterEncryptionKey() && !isEncryptedField(out.embeddingEncrypted)) {
        out.embeddingEncrypted = encryptFieldIfConfigured(JSON.stringify(out.embedding), "biometrics");
      } else if (!isEncryptedField(out.embeddingEncrypted)) {
        out.embeddingRedacted = true;
      }
      delete out.embedding;
      strippedFields.push("teacher_faces.embedding");
    }
    return { data: out, strippedFields };
  }

  if (collectionName === "students" && "aadhaarNumber" in out) {
    out.aadhaarNumber = protectValue(out.aadhaarNumber, "student-pii");
    return { data: out, strippedFields };
  }

  if (collectionName === "bank_accounts" && "accountNumber" in out) {
    out.accountNumber = protectValue(out.accountNumber, "finance-accounts");
    return { data: out, strippedFields };
  }

  if (collectionName === "bus_finance" && "loanAccountNumber" in out) {
    out.loanAccountNumber = protectValue(out.loanAccountNumber, "finance-accounts");
    return { data: out, strippedFields };
  }

  return { data: out, strippedFields };
}
