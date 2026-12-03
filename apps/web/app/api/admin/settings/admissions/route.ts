import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { adminDb } from "@/lib/firebaseAdmin";
import { enforceBodyLimit, json, requirePermission, resolveRole } from "@/lib/apiUtils";
import { writeAuditLog } from "@/lib/auditLog";

export const dynamic = "force-dynamic";

const admissionsSettingsSchema = z.object({
  requireApproval: z.boolean()
});

export async function GET(req: Request) {
  const auth = await requirePermission(req, "settings.view");
  if (!auth) return json({ ok: false, error: "Access denied" }, { status: 403 });

  try {
    const snap = await adminDb().collection("settings").doc("admissions").get();
    const data = snap.exists ? ((snap.data() as Record<string, unknown>) ?? {}) : {};
    const requireApproval = typeof data.requireApproval === "boolean" ? data.requireApproval : true;
    return json({ ok: true, requireApproval });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load admission settings";
    return json({ ok: false, error: message }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  const auth = await requirePermission(req, "settings.edit");
  if (!auth) return json({ ok: false, error: "Access denied" }, { status: 403 });

  const bodyLimit = enforceBodyLimit(req, 4096);
  if (bodyLimit) return bodyLimit;

  try {
    const parsed = admissionsSettingsSchema.parse(await req.json());
    const ref = adminDb().collection("settings").doc("admissions");
    const existingSnap = await ref.get();
    const prev = existingSnap.exists ? (existingSnap.data() as Record<string, unknown>)?.requireApproval : true;

    await ref.set(
      {
        requireApproval: parsed.requireApproval,
        updatedBy: auth.uid,
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );

    const role = (await resolveRole(auth)) ?? "unknown";
    await writeAuditLog({
      action: "settings.updated",
      entityType: "settings",
      entityId: "admissions",
      actorId: auth.uid,
      actorRole: role,
      oldValues: { requireApproval: typeof prev === "boolean" ? prev : true },
      newValues: { requireApproval: parsed.requireApproval }
    });

    return json({ ok: true, requireApproval: parsed.requireApproval });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to save admission settings";
    return json({ ok: false, error: message }, { status: 400 });
  }
}
