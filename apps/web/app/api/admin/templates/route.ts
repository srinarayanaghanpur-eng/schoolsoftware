import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { adminDb } from "@/lib/firebaseAdmin";
import { enforceBodyLimit, errorMessage, json, requirePermission, serializeDoc } from "@/lib/apiUtils";
import { writeAuditLog } from "@/lib/auditLog";
import { logFirestoreRead } from "@/lib/firestoreReadLogger";
import { requirePortalFeature } from "@/lib/portalConfigServer";
import { getSchoolId } from "@/lib/schoolScope";
import {
  clearTemplatesCache,
  getTemplatesCache,
  isSafeTemplateImageDataUrl,
  mergeBuiltInTemplates,
  sanitizeTemplateHtml,
  sanitizeVisualConfig,
  setTemplatesCache,
  TEMPLATE_CATEGORIES
} from "@/lib/templateUtils";

export const dynamic = "force-dynamic";

const COLLECTION = "document_templates";

const createTemplateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  category: z.enum(TEMPLATE_CATEGORIES),
  format: z.enum(["visual", "html", "docx", "image"]),
  fileName: z.string().trim().max(180).optional(),
  mimeType: z.string().trim().max(120).optional(),
  content: z.string().max(620 * 1024).optional().default(""),
  visualConfig: z.record(z.unknown()).optional(),
  isDefault: z.boolean().optional(),
  notes: z.string().trim().max(400).optional()
});

export async function GET(req: Request) {
  const gate = await requirePortalFeature((c) => c.modules.templatesStudio);
  if (gate) return gate;

  const auth =
    (await requirePermission(req, "settings.view")) ??
    (await requirePermission(req, "certificates.view")) ??
    (await requirePermission(req, "students.view")) ??
    (await requirePermission(req, "fees.view")) ??
    (await requirePermission(req, "exams.view"));
  if (!auth) return json({ ok: false, error: "Access denied" }, { status: 403 });

  const categoryFilter = new URL(req.url).searchParams.get("category") || "";
  const schoolId = getSchoolId(auth);
  const cached = getTemplatesCache(schoolId);
  if (cached) {
    const merged = mergeBuiltInTemplates(cached);
    const filtered = categoryFilter ? merged.filter((item) => item.category === categoryFilter) : merged;
    return json({ ok: true, templates: filtered, cached: true });
  }

  try {
    const db = adminDb();
    const snap = await db.collection(COLLECTION).orderBy("updatedAt", "desc").limit(100).get();
    logFirestoreRead("TemplatesAPI", COLLECTION, snap, { schoolId });

    const items: Array<Record<string, unknown> & { id: string }> = snap.docs
      .map((doc) => serializeDoc<Record<string, unknown>>(doc))
      .filter((row) => !row.schoolId || row.schoolId === schoolId);

    setTemplatesCache(schoolId, items);
    const merged = mergeBuiltInTemplates(items);
    const filtered = categoryFilter ? merged.filter((item) => item.category === categoryFilter) : merged;
    return json({ ok: true, templates: filtered });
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
  if (parsed.format === "image" && !isSafeTemplateImageDataUrl(parsed.content)) {
    return json({ ok: false, error: "Image templates must be PNG, JPG, or WEBP images." }, { status: 400 });
  }
  if ((parsed.format === "html" || parsed.format === "docx") && !parsed.content.trim()) {
    return json({ ok: false, error: "Template content is required for HTML or DOCX format." }, { status: 400 });
  }

  const content =
    parsed.format === "html"
      ? sanitizeTemplateHtml(parsed.content)
      : parsed.format === "visual"
        ? parsed.content || ""
        : parsed.content;
  const visualConfig =
    parsed.format === "visual" || parsed.format === "image" || parsed.visualConfig
      ? sanitizeVisualConfig(parsed.visualConfig, parsed.category)
      : undefined;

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
    const record: Record<string, unknown> = {
      name: parsed.name,
      category: parsed.category,
      format: parsed.format,
      fileName: parsed.fileName ?? "",
      mimeType:
        parsed.mimeType ??
        (parsed.format === "html" ? "text/html" : parsed.format === "visual" ? "application/json" : ""),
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
    if (visualConfig) record.visualConfig = visualConfig;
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
