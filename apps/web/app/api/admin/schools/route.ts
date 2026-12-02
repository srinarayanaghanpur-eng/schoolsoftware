import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { adminDb } from "@/lib/firebaseAdmin";
import { errorMessage, json, requireRole, serializeDoc } from "@/lib/apiUtils";
import { writeAuditLog } from "@/lib/auditLog";
import { logFirestoreRead } from "@/lib/firestoreReadLogger";
import { requirePortalFeature } from "@/lib/portalConfigServer";

export const dynamic = "force-dynamic";

const COLLECTION = "schools";

const createSchoolSchema = z.object({
  name: z.string().trim().min(2).max(140),
  code: z.string().trim().min(2).max(32),
  mode: z.enum(["day_school", "boarding", "hybrid"]).default("day_school"),
  board: z.string().trim().max(40).optional(),
  phone: z.string().trim().max(32).optional(),
  email: z.string().trim().max(120).optional(),
  address: z.string().trim().max(260).optional(),
  plan: z.enum(["spark_free", "standard", "enterprise"]).default("spark_free"),
  studentLimit: z.coerce.number().int().min(10).max(50000).default(1000)
});

const patchSchoolSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(2).max(140).optional(),
  board: z.string().trim().max(40).optional(),
  phone: z.string().trim().max(32).optional(),
  email: z.string().trim().max(120).optional(),
  address: z.string().trim().max(260).optional(),
  status: z.enum(["active", "suspended"]).optional(),
  mode: z.enum(["day_school", "boarding", "hybrid"]).optional(),
  plan: z.enum(["spark_free", "standard", "enterprise"]).optional(),
  studentLimit: z.coerce.number().int().min(10).max(50000).optional()
});

export async function GET(req: Request) {
  const gate = await requirePortalFeature((c) => c.modules.multiSchool);
  if (gate) return gate;

  const auth = await requireRole(req, ["super_admin", "settings_manager"]);
  if (!auth) return json({ ok: false, error: "Access denied" }, { status: 403 });

  try {
    const db = adminDb();
    const snap = await db.collection(COLLECTION).orderBy("createdAt", "desc").limit(100).get();
    logFirestoreRead("SchoolsAPI", COLLECTION, snap);
    const schools = snap.docs.map((doc) => serializeDoc<Record<string, unknown>>(doc));
    return json({ ok: true, schools });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Unable to load schools") }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const gate = await requirePortalFeature((c) => c.modules.multiSchool);
  if (gate) return gate;

  const auth = await requireRole(req, ["super_admin", "settings_manager"]);
  if (!auth) return json({ ok: false, error: "Access denied" }, { status: 403 });

  let parsed: z.infer<typeof createSchoolSchema>;
  try {
    parsed = createSchoolSchema.parse(await req.json());
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Invalid school payload") }, { status: 400 });
  }

  try {
    const db = adminDb();
    const existing = await db.collection(COLLECTION).where("code", "==", parsed.code.toUpperCase()).limit(1).get();
    if (!existing.empty) {
      return json({ ok: false, error: "A school with this code already exists" }, { status: 409 });
    }

    const ref = db.collection(COLLECTION).doc();
    await ref.set({
      name: parsed.name,
      code: parsed.code.toUpperCase(),
      mode: parsed.mode,
      board: parsed.board ?? "CBSE",
      phone: parsed.phone ?? "",
      email: parsed.email ?? "",
      address: parsed.address ?? "",
      plan: parsed.plan,
      studentLimit: parsed.studentLimit,
      status: "active",
      createdBy: auth.uid,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    });

    await writeAuditLog({
      action: "school.created",
      entityType: "school",
      entityId: ref.id,
      actorId: auth.uid,
      actorRole: String(auth.role || ""),
      newValues: { name: parsed.name, code: parsed.code.toUpperCase(), mode: parsed.mode, plan: parsed.plan }
    });

    return json({ ok: true, id: ref.id });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Failed to create school") }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const gate = await requirePortalFeature((c) => c.modules.multiSchool);
  if (gate) return gate;

  const auth = await requireRole(req, ["super_admin", "settings_manager"]);
  if (!auth) return json({ ok: false, error: "Access denied" }, { status: 403 });

  let parsed: z.infer<typeof patchSchoolSchema>;
  try {
    parsed = patchSchoolSchema.parse(await req.json());
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Invalid school update") }, { status: 400 });
  }

  try {
    const db = adminDb();
    const ref = db.collection(COLLECTION).doc(parsed.id);
    const snap = await ref.get();
    if (!snap.exists) return json({ ok: false, error: "School not found" }, { status: 404 });

    const updates: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp() };
    if (parsed.name !== undefined) updates.name = parsed.name;
    if (parsed.board !== undefined) updates.board = parsed.board;
    if (parsed.phone !== undefined) updates.phone = parsed.phone;
    if (parsed.email !== undefined) updates.email = parsed.email;
    if (parsed.address !== undefined) updates.address = parsed.address;
    if (parsed.status !== undefined) updates.status = parsed.status;
    if (parsed.mode !== undefined) updates.mode = parsed.mode;
    if (parsed.plan !== undefined) updates.plan = parsed.plan;
    if (parsed.studentLimit !== undefined) updates.studentLimit = parsed.studentLimit;

    await ref.update(updates);
    await writeAuditLog({
      action: "school.updated",
      entityType: "school",
      entityId: parsed.id,
      actorId: auth.uid,
      actorRole: String(auth.role || ""),
      newValues: updates
    });

    return json({ ok: true });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Failed to update school") }, { status: 500 });
  }
}
