import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { adminDb } from "@/lib/firebaseAdmin";
import { enforceBodyLimit, errorMessage, json, requirePermission } from "@/lib/apiUtils";
import { writeAuditLog } from "@/lib/auditLog";
import { requirePortalFeature } from "@/lib/portalConfigServer";
import { getSchoolId } from "@/lib/schoolScope";
import { clearTemplatesCache, isSafeTemplateImageDataUrl, sanitizeTemplateHtml, sanitizeVisualConfig, TEMPLATE_CATEGORIES, type TemplateCategory } from "@/lib/templateUtils";

export const dynamic = "force-dynamic";

const COLLECTION = "document_templates";

const patchTemplateSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  content: z.string().max(620 * 1024).optional(),
  visualConfig: z.record(z.unknown()).optional(),
  isDefault: z.boolean().optional(),
  notes: z.string().trim().max(400).optional()
});

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const gate = await requirePortalFeature((c) => c.modules.templatesStudio);
  if (gate) return gate;

  const auth = await requirePermission(req, "settings.edit");
  if (!auth) return json({ ok: false, error: "Access denied" }, { status: 403 });

  const bodyLimit = enforceBodyLimit(req, 700 * 1024);
  if (bodyLimit) return bodyLimit;

  let parsed: z.infer<typeof patchTemplateSchema>;
  try {
    parsed = patchTemplateSchema.parse(await req.json());
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Invalid update payload") }, { status: 400 });
  }

  try {
    const db = adminDb();
    const schoolId = getSchoolId(auth);

    // Built-in templates live in code (`builtin:<category>`). Setting one as default
    // clears any custom `isDefault` in that category and refreshes cache.
    if (params.id.startsWith("builtin:")) {
      const cat = params.id.slice("builtin:".length);
      if (!TEMPLATE_CATEGORIES.includes(cat as (typeof TEMPLATE_CATEGORIES)[number])) {
        return json({ ok: false, error: "Template not found" }, { status: 404 });
      }
      if (parsed.isDefault) {
        const existing = await db
          .collection(COLLECTION)
          .where("category", "==", cat)
          .where("isDefault", "==", true)
          .limit(20)
          .get();
        const batch = db.batch();
        for (const doc of existing.docs) {
          const d = doc.data() as Record<string, unknown>;
          if (!d.schoolId || d.schoolId === schoolId) {
            batch.update(doc.ref, { isDefault: false, updatedAt: FieldValue.serverTimestamp() });
          }
        }
        await batch.commit();
        clearTemplatesCache();
      }
      return json({ ok: true, restoredBuiltIn: true });
    }

    const ref = db.collection(COLLECTION).doc(params.id);
    const snap = await ref.get();
    if (!snap.exists) return json({ ok: false, error: "Template not found" }, { status: 404 });

    const current = snap.data() as Record<string, unknown>;
    if (current.schoolId && String(current.schoolId) !== schoolId) {
      return json({ ok: false, error: "Access denied" }, { status: 403 });
    }
    const batch = db.batch();

    if (parsed.isDefault) {
      const existing = await db
        .collection(COLLECTION)
        .where("category", "==", current.category)
        .where("isDefault", "==", true)
        .limit(20)
        .get();
      for (const doc of existing.docs) {
        if (doc.id !== params.id) {
          const d = doc.data() as Record<string, unknown>;
          if (!d.schoolId || d.schoolId === schoolId) {
            batch.update(doc.ref, { isDefault: false, updatedAt: FieldValue.serverTimestamp() });
          }
        }
      }
    }

    const updates: Record<string, unknown> = {
      updatedBy: auth.uid,
      updatedByName: String(auth.name || auth.email || ""),
      updatedAt: FieldValue.serverTimestamp()
    };
    if (parsed.name !== undefined) updates.name = parsed.name;
    if (parsed.notes !== undefined) updates.notes = parsed.notes;
    if (parsed.isDefault !== undefined) updates.isDefault = parsed.isDefault;
    if (parsed.visualConfig !== undefined) {
      const cat = (TEMPLATE_CATEGORIES.includes(current.category as TemplateCategory)
        ? current.category
        : "certificate") as TemplateCategory;
      updates.visualConfig = sanitizeVisualConfig(parsed.visualConfig, cat);
    }
    if (parsed.content !== undefined) {
      if (current.format === "image" && !isSafeTemplateImageDataUrl(parsed.content)) {
        return json({ ok: false, error: "Image templates must be PNG, JPG, or WEBP images." }, { status: 400 });
      }
      const safe = current.format === "html" ? sanitizeTemplateHtml(parsed.content) : parsed.content;
      updates.content = safe;
      updates.sizeBytes = Buffer.byteLength(safe, "utf8");
    }

    batch.update(ref, updates);
    await batch.commit();

    clearTemplatesCache();
    await writeAuditLog({
      action: "template.updated",
      entityType: "document_template",
      entityId: params.id,
      actorId: auth.uid,
      actorRole: String(auth.role || ""),
      newValues: { name: updates.name ?? current.name, isDefault: updates.isDefault ?? current.isDefault }
    });

    return json({ ok: true });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Unable to update template") }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: { id: string } }) {
  const gate = await requirePortalFeature((c) => c.modules.templatesStudio);
  if (gate) return gate;

  const auth = await requirePermission(req, "settings.edit");
  if (!auth) return json({ ok: false, error: "Access denied" }, { status: 403 });

  if (params.id.startsWith("builtin:")) {
    return json({ ok: false, error: "Built-in system templates cannot be deleted." }, { status: 400 });
  }

  try {
    const db = adminDb();
    const ref = db.collection(COLLECTION).doc(params.id);
    const snap = await ref.get();
    if (!snap.exists) return json({ ok: false, error: "Template not found" }, { status: 404 });

    const data = snap.data() as Record<string, unknown>;
    const schoolId = getSchoolId(auth);
    if (data.schoolId && String(data.schoolId) !== schoolId) {
      return json({ ok: false, error: "Access denied" }, { status: 403 });
    }
    await ref.delete();
    clearTemplatesCache();

    await writeAuditLog({
      action: "template.deleted",
      entityType: "document_template",
      entityId: params.id,
      actorId: auth.uid,
      actorRole: String(auth.role || ""),
      oldValues: { name: data.name, category: data.category }
    });

    return json({ ok: true });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Unable to delete template") }, { status: 500 });
  }
}
