import { createHash } from "crypto";
import { adminDb } from "@/lib/firebaseAdmin";
import { requireStrictAdmin, json } from "@/lib/apiUtils";
import { sanitizeBackupDocument } from "@/lib/security/backupSanitizer";
import { sendSecurityAlert } from "@/lib/security/securityAlerts";
import {
  createBackupManifest,
  isPreservedCollection,
  serializeFirestoreValue
} from "@/lib/backupManifest";

export async function GET(req: Request) {
  try {
    const decodedToken = await requireStrictAdmin(req);
    if (!decodedToken) {
      return json({ ok: false, error: "Admin access required" }, { status: 403 });
    }

    const db = adminDb();
    const generatedAt = new Date().toISOString();
    const collectionNames = (await db.listCollections())
      .map((collection) => collection.id)
      .filter((name) => !isPreservedCollection(name))
      .sort();
    const collections: Record<string, Array<{ id: string; data: unknown }>> = {};
    const strippedSecretFields: string[] = [];

    for (const collectionName of collectionNames) {
      const snapshot = await db.collection(collectionName).get();
      collections[collectionName] = snapshot.docs.map((doc) => {
        const serialized = serializeFirestoreValue(doc.data()) as Record<string, unknown>;
        const sanitized = sanitizeBackupDocument(collectionName, serialized);
        if (sanitized.strippedFields.length > 0) {
          strippedSecretFields.push(...sanitized.strippedFields);
        }
        return {
          id: doc.id,
          data: sanitized.data
        };
      });
    }

    const manifest = createBackupManifest(collections);
    const backup = {
      appName: "SRI NARAYANA HIGH SCHOOL",
      backupType: "firestore-json",
      manifestVersion: manifest.manifestVersion,
      generatedAt,
      generatedBy: decodedToken.uid,
      manifest,
      collections
    };
    const payload = JSON.stringify(backup, null, 2);
    const checksum = createHash("sha256").update(payload).digest("hex");
    const fileName = `sri-narayana-backup-${generatedAt.slice(0, 10)}-${checksum.slice(0, 8)}.json`;
    await sendSecurityAlert({
      event: "backup.created",
      severity: "high",
      actorId: decodedToken.uid,
      actorName: typeof decodedToken.name === "string" ? decodedToken.name : undefined,
      actorRole: String(decodedToken.role || "admin"),
      entityType: "backup",
      entityId: fileName,
      req,
      summary: `Full Firestore backup (${collectionNames.length} collections) downloaded.`
    });

    await db.collection("backup_audit_logs").doc(checksum).set({
      checksum,
      fileName,
      generatedAt,
      generatedBy: decodedToken.uid,
      manifestVersion: manifest.manifestVersion,
      collectionNames: manifest.collectionNames,
      documentCounts: manifest.documentCounts,
      strippedSecretFields: Array.from(new Set(strippedSecretFields)).sort(),
      totalDocuments: Object.values(manifest.documentCounts).reduce(
        (sum, count) => sum + count,
        0
      ),
      usedForErase: false
    });

    return json({ ok: true, backup, checksum, fileName });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to generate backup";
    return json({ ok: false, error: message }, { status: 400 });
  }
}
