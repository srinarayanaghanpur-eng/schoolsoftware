import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { adminDb } from "@/lib/firebaseAdmin";
import { enforceBodyLimit, errorMessage, json, requirePermission, serializeDoc } from "@/lib/apiUtils";
import { checkRateLimit } from "@/lib/quota/rateLimiter";
import { getSchoolId } from "@/lib/schoolScope";

export const dynamic = "force-dynamic";

const COLLECTION = "admission_leads";
const STAGES = ["enquiry", "visit_scheduled", "applied", "admitted", "lost"] as const;

const createLeadSchema = z.object({
  studentName: z.string().trim().min(1).max(140),
  parentName: z.string().trim().max(140).optional().default(""),
  phone: z.string().trim().min(6).max(24),
  applyingClass: z.string().trim().min(1).max(40),
  source: z.string().trim().max(80).optional().default("Walk-in"),
  stage: z.enum(STAGES).optional().default("enquiry"),
  followUpDate: z.string().trim().max(32).optional().default(""),
  notes: z.string().trim().max(1000).optional().default("")
});

const patchLeadSchema = z.object({
  id: z.string().trim().min(1),
  stage: z.enum(STAGES).optional(),
  followUpDate: z.string().trim().max(32).optional(),
  notes: z.string().trim().max(1000).optional()
});

export async function GET(req: Request) {
  const auth = await requirePermission(req, "students.view");
  if (!auth) return json({ ok: false, error: "Access denied" }, { status: 403 });

  try {
    const snap = await adminDb().collection(COLLECTION).orderBy("createdAt", "desc").limit(300).get();
    const leads = snap.docs.map((doc) => serializeDoc(doc));
    return json({ ok: true, leads });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Failed to load leads") }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requirePermission(req, "students.create");
  if (!auth) return json({ ok: false, error: "Access denied" }, { status: 403 });

  const limit = await checkRateLimit({ key: `lead-create:${auth.uid}`, maxRequests: 30, windowMinutes: 1 });
  if (!limit.allowed) return json({ ok: false, error: "Too many requests" }, { status: 429 });

  const bodyLimit = enforceBodyLimit(req, 16 * 1024);
  if (bodyLimit) return bodyLimit;

  try {
    const parsed = createLeadSchema.parse(await req.json());
    const now = FieldValue.serverTimestamp();
    const ref = await adminDb().collection(COLLECTION).add({
      ...parsed,
      schoolId: getSchoolId(auth),
      createdBy: auth.uid,
      createdAt: now,
      updatedAt: now
    });
    return json({ ok: true, id: ref.id });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Failed to create lead") }, { status: 400 });
  }
}

export async function PATCH(req: Request) {
  const auth = await requirePermission(req, "students.edit");
  if (!auth) return json({ ok: false, error: "Access denied" }, { status: 403 });

  try {
    const parsed = patchLeadSchema.parse(await req.json());
    const updates: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp(), updatedBy: auth.uid };
    if (parsed.stage !== undefined) updates.stage = parsed.stage;
    if (parsed.followUpDate !== undefined) updates.followUpDate = parsed.followUpDate;
    if (parsed.notes !== undefined) updates.notes = parsed.notes;

    await adminDb().collection(COLLECTION).doc(parsed.id).set(updates, { merge: true });
    return json({ ok: true });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Failed to update lead") }, { status: 400 });
  }
}
