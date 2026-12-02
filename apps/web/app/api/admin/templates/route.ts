import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { adminDb } from "@/lib/firebaseAdmin";
import { enforceBodyLimit, errorMessage, json, requirePermission } from "@/lib/apiUtils";
import { writeAuditLog } from "@/lib/auditLog";
import { logFirestoreRead } from "@/lib/firestoreReadLogger";
import { requirePortalFeature } from "@/lib/portalConfigServer";
import { getSchoolId } from "@/lib/schoolScope";

export const dynamic = "force-dynamic";

const COLLECTION = "document_templates";
const CACHE_TTL_MS = 5 * 60 * 1000;

export const TEMPLATE_CATEGORIES = [
  "certificate",
  "id_card",
  "report_card",
  "fee_receipt",
  "admission_form"
] as const;

const createTemplateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  category: z.enum(TEMPLATE_CATEGORIES),
  format: z.enum(["html", "docx", "image"]),
  fileName: z.string().trim().max(180).optional(),
  mimeType: z.string().trim().max(120).optional(),
  content: z.string().min(1).max(620 * 1024),
  isDefault: z.boolean().optional(),
  notes: z.string().trim().max(400).optional()
});

export function sanitizeTemplateHtml(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(['"]).*?\1/gi, "")
    .replace(/\son[a-z]+\s*=\s*[^\s>]+/gi, "");
}

let templatesCache: { schoolId: string; items: Record<string, unknown>[]; at: number } | null = null;

export function clearTemplatesCache(): void {
  templatesCache = null;
}

export async function GET(req: Request) {
  const gate = await requirePortalFeature((c) => c.modules.templatesStudio);
  if (gate) return gate;

  const auth =
    (await requirePermission(req, "settings.view")) ??
    (await requirePermission(req, "certificates.view"));
  if (!auth) return json({ ok: false, error: "Access denied" }, { status: 403 });

  const schoolId = getSchoolId(auth);
  if (templatesCache && templatesCache.schoolId === schoolId && Date.now() - templatesCache.at < CACHE_TTL_MS) {
    return json({ ok: true, templates: templatesCache.items, cached: true });
  }

  try {
    const db = adminDb();
    const snap = await db.collection(COLLECTION).orderBy("updatedAt", "desc").limit(100).get();
    logFirestoreRead("TemplatesAPI", COLLECTION, snap, { schoolId });

    const items: Array<Record<string, unknown> & { id: string }> = snap.docs
      .map((doc) => ({ id: doc.id, ...(doc.data() as Record<string, unknown>) }) as Record<string, unknown> & { id: string })
      .filter((row) => !row.schoolId || row.schoolId === schoolId);

    templatesCache = { schoolId, items, at: Date.now() };
    return json({ ok: true, templates: items });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Unable to load templates") }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const gate = await requirePortalFeature((c) => c.modules.templatesStudio);
  if (gate) return gate;

  const auth = await requirePermission(req, "settings.edit");
  if (!auth) return json({ ok: false, error: "Access denied" }, { status: 403 });

  const bodyLimit = enforceBodyLimit(req, 700 * 1024);
  if (bodyLimit) return bodyLimit;

  let parsed: z.infer<typeof createTemplateSchema>;
  try {
    parsed = createTemplateSchema.parse(await req.json());
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Invalid template payload") }, { status: 400 });
  }

  const schoolId = getSchoolId(auth);
  const content = parsed.format === "html" ? sanitizeTemplateHtml(parsed.content) : parsed.content;

  try {
    const db = adminDb();
    const batch = db.batch();

    if (parsed.isDefault) {
      const existing = await db
        .collection(COLLECTION)
        .where("category", "==", parsed.category)
        .where("isDefault", "==", true)
        .limit(20)
        .get();
      for (const doc of existing.docs) {
        const data = doc.data() as Record<string, unknown>;
        if (!data.schoolId || data.schoolId === schoolId) {
          batch.update(doc.ref, { isDefault: false, updatedAt: FieldValue.serverTimestamp() });
        }
      }
    }

    const ref = db.collection(COLLECTION).doc();
    const record = {
      name: parsed.name,
      category: parsed.category,
      format: parsed.format,
      fileName: parsed.fileName ?? "",
      mimeType: parsed.mimeType ?? (parsed.format === "html" ? "text/html" : ""),
      content,
      sizeBytes: Buffer.byteLength(content, "utf8"),
      isDefault: Boolean(parsed.isDefault),
      notes: parsed.notes ?? "",
      schoolId,
      createdBy: auth.uid,
      createdByName: String(auth.name || auth.email || ""),
      updatedBy: auth.uid,
      updatedByName: String(auth.name || auth.email || ""),
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    };
    batch.set(ref, record);
    await batch.commit();

    clearTemplatesCache();
    await writeAuditLog({
      action: "template.created",
      entityType: "document_template",
      entityId: ref.id,
      actorId: auth.uid,
      actorRole: String(auth.role || ""),
      newValues: { name: parsed.name, category: parsed.category, format: parsed.format, isDefault: Boolean(parsed.isDefault) }
    });

    return json({ ok: true, id: ref.id });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Failed to save template") }, { status: 500 });
  }
}
