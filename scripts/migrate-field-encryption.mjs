#!/usr/bin/env node
/**
 * NarayanaOS — Idempotent Field-Level Encryption Migration Script
 *
 * Dry-run by default! Inspects Firestore collections containing sensitive
 * secrets, PII, financial account numbers, and biometric embeddings, and
 * reports which documents/fields require AES-256-GCM encryption (`enc:v1:`).
 *
 * Usage:
 *   node scripts/migrate-field-encryption.mjs            # Dry-run (default, read-only)
 *   node scripts/migrate-field-encryption.mjs --apply    # Commit batched writes
 *   node scripts/migrate-field-encryption.mjs --help     # Print usage & rollback guide
 *
 * Required environment variables:
 *   - DATA_ENCRYPTION_MASTER_KEY (or AI_SECRET_ENCRYPTION_KEY)
 *   - FIREBASE_SERVICE_ACCOUNT_KEY (or FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY + NEXT_PUBLIC_FIREBASE_PROJECT_ID)
 *
 * Rollback & recovery considerations:
 *   1. Take a pre-migration Firestore export (`gcloud firestore export ...`) before running `--apply`.
 *   2. Never clear `DATA_ENCRYPTION_PREVIOUS_KEYS` until all records are migrated to the active key.
 *   3. This script is idempotent: values already prefixed with `enc:v1:` are skipped, so an
 *      interrupted run can be safely re-executed.
 *   4. For `teacher_faces`, `--apply` replaces plaintext `embedding` with `embeddingEncrypted`
 *      and deletes the plaintext `embedding` field; restore from the pre-migration snapshot if
 *      rolling back to code that predates `embeddingEncrypted`.
 */

import crypto from "node:crypto";
import { pathToFileURL } from "node:url";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const ENVELOPE_PREFIX = "enc:v1:";
const HKDF_SALT = Buffer.from("narayana-os-erp-hkdf-v1", "utf8");
const BATCH_LIMIT = 400;
const PAGE_SIZE = 250;

function isEncryptedField(value) {
  return typeof value === "string" && value.startsWith(ENVELOPE_PREFIX);
}

function getMasterKey() {
  return (
    process.env.DATA_ENCRYPTION_MASTER_KEY?.trim() ||
    process.env.AI_SECRET_ENCRYPTION_KEY?.trim() ||
    ""
  );
}

function deriveSubkey(masterKey, purpose) {
  return Buffer.from(
    crypto.hkdfSync("sha256", Buffer.from(masterKey, "utf8"), HKDF_SALT, Buffer.from(purpose, "utf8"), 32)
  );
}

export function encryptMigrationValue(plaintext, purpose, masterKey = getMasterKey()) {
  if (!plaintext) return "";
  if (isEncryptedField(plaintext)) return plaintext;
  if (!masterKey) {
    throw new Error("Missing DATA_ENCRYPTION_MASTER_KEY (or AI_SECRET_ENCRYPTION_KEY)");
  }
  const key = deriveSubkey(masterKey, purpose);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  cipher.setAAD(Buffer.from(purpose, "utf8"));
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENVELOPE_PREFIX}${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function computeMigrationBlindIndex(value, scope, masterKey = getMasterKey()) {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (!normalized) return "";
  if (!masterKey) {
    throw new Error("Missing DATA_ENCRYPTION_MASTER_KEY (or AI_SECRET_ENCRYPTION_KEY)");
  }
  const key = deriveSubkey(masterKey, "blind-index");
  const mac = crypto.createHmac("sha256", key).update(`${scope}:${normalized}`, "utf8").digest("hex");
  return `bi:v1:${mac}`;
}

const STRING_FIELD_TARGETS = {
  telegram_admin_settings: [
    { field: "botToken", purpose: "integration-secrets" },
    { field: "webhookSecret", purpose: "integration-secrets" }
  ],
  fee_reminder_settings: [
    { field: "whatsappApiKey", purpose: "integration-secrets" },
    { field: "smsApiKey", purpose: "integration-secrets" }
  ],
  communication_settings: [
    { field: "smsApiKey", purpose: "integration-secrets" },
    { field: "whatsappToken", purpose: "integration-secrets" }
  ],
  settings: [{ docId: "school", field: "biometricApiSecret", purpose: "integration-secrets" }],
  students: [{ field: "aadhaarNumber", purpose: "student-pii", blindIndexField: "aadhaarBlindIndex", blindIndexScope: "aadhaar" }],
  bank_accounts: [{ field: "accountNumber", purpose: "finance-accounts" }],
  bus_finance: [{ field: "loanAccountNumber", purpose: "finance-accounts" }]
};

/**
 * Computes idempotent field updates for a single Firestore document without
 * logging or returning plaintext secret values.
 */
export function planDocumentEncryptionMigration(
  collectionName,
  docId,
  data,
  options = {}
) {
  const masterKey = options.masterKey ?? getMasterKey();
  const deleteFieldMarker = options.deleteFieldMarker ?? "__DELETE_FIELD__";
  const updates = {};
  const migratedFields = [];

  const rules = STRING_FIELD_TARGETS[collectionName] || [];
  for (const rule of rules) {
    if (rule.docId && rule.docId !== docId) continue;
    const raw = data?.[rule.field];
    if (typeof raw !== "string" || !raw.trim()) continue;
    if (!isEncryptedField(raw)) {
      updates[rule.field] = encryptMigrationValue(raw, rule.purpose, masterKey);
      migratedFields.push(rule.field);
    }
    if (rule.blindIndexField && !isEncryptedField(raw) && !String(data?.[rule.blindIndexField] || "").startsWith("bi:v1:")) {
      updates[rule.blindIndexField] = computeMigrationBlindIndex(raw, rule.blindIndexScope, masterKey);
      migratedFields.push(rule.blindIndexField);
    }
  }

  if (collectionName === "teacher_faces") {
    const hasPlainArray = Array.isArray(data?.embedding) && data.embedding.length > 0;
    const alreadyEncrypted = isEncryptedField(data?.embeddingEncrypted);
    if (hasPlainArray) {
      if (!alreadyEncrypted) {
        updates.embeddingEncrypted = encryptMigrationValue(JSON.stringify(data.embedding), "biometrics", masterKey);
        migratedFields.push("embeddingEncrypted");
      }
      updates.embedding = deleteFieldMarker;
      migratedFields.push("embedding(delete)");
    }
  }

  return { updates, migratedFields };
}

function printHelp() {
  console.log(`
NarayanaOS Encryption Migration Script (dry-run by default)

Usage:
  node scripts/migrate-field-encryption.mjs           # Dry-run: scan and report only
  node scripts/migrate-field-encryption.mjs --apply   # Apply batched Firestore updates

Rollback / Recovery:
  - Export Firestore before running --apply.
  - Keep old keys in DATA_ENCRYPTION_PREVIOUS_KEYS during key rotation.
  - Safe to re-run: values already starting with "${ENVELOPE_PREFIX}" are skipped.
`);
}

async function initAdmin() {
  const { cert, getApps, initializeApp } = await import("firebase-admin/app");
  const { FieldValue, getFirestore } = await import("firebase-admin/firestore");

  if (!getApps().length) {
    let serviceAccount = null;
    if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
      serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_KEY);
    } else if (
      process.env.FIREBASE_CLIENT_EMAIL &&
      process.env.FIREBASE_PRIVATE_KEY &&
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
    ) {
      serviceAccount = {
        projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n")
      };
    }
    if (!serviceAccount) {
      throw new Error("Firebase Admin credentials are missing.");
    }
    initializeApp({ credential: cert(serviceAccount) });
  }
  return { db: getFirestore(), FieldValue };
}

async function runCli() {
  const args = new Set(process.argv.slice(2));
  if (args.has("--help") || args.has("-h")) {
    printHelp();
    return;
  }

  const apply = args.has("--apply");
  const masterKey = getMasterKey();
  if (!masterKey) {
    console.error("Error: Set DATA_ENCRYPTION_MASTER_KEY (or AI_SECRET_ENCRYPTION_KEY) before running.");
    process.exit(1);
  }

  console.log(apply ? "[APPLY] Running batched field encryption migration..." : "[DRY-RUN] Scanning Firestore for unencrypted sensitive fields (no writes will be made)...");

  const { db, FieldValue } = await initAdmin();
  const collections = [
    "telegram_admin_settings",
    "fee_reminder_settings",
    "communication_settings",
    "settings",
    "students",
    "bank_accounts",
    "bus_finance",
    "teacher_faces"
  ];

  const report = {};
  let batch = db.batch();
  let batchOps = 0;

  async function flushBatch() {
    if (!apply || batchOps === 0) return;
    await batch.commit();
    batch = db.batch();
    batchOps = 0;
  }

  for (const collectionName of collections) {
    let scanned = 0;
    let needingMigration = 0;
    const fieldCounts = {};
    let lastDoc = null;

    for (;;) {
      let q = db.collection(collectionName).limit(PAGE_SIZE);
      if (lastDoc) q = q.startAfter(lastDoc);
      const snap = await q.get();
      if (snap.empty) break;

      for (const doc of snap.docs) {
        scanned += 1;
        const { updates, migratedFields } = planDocumentEncryptionMigration(
          collectionName,
          doc.id,
          doc.data(),
          { masterKey, deleteFieldMarker: FieldValue.delete() }
        );
        if (migratedFields.length > 0) {
          needingMigration += 1;
          for (const f of migratedFields) {
            fieldCounts[f] = (fieldCounts[f] || 0) + 1;
          }
          if (apply) {
            batch.update(doc.ref, updates);
            batchOps += 1;
            if (batchOps >= BATCH_LIMIT) {
              await flushBatch();
            }
          }
        }
      }

      if (snap.size < PAGE_SIZE) break;
      lastDoc = snap.docs[snap.docs.length - 1];
    }

    report[collectionName] = { scanned, needingMigration, fieldCounts };
  }

  await flushBatch();
  console.log(JSON.stringify({ mode: apply ? "apply" : "dry-run", report }, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli().catch((err) => {
    console.error("Migration failed:", err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
