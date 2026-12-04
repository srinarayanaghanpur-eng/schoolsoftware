import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { adminDb } from "@/lib/firebaseAdmin";
import { enforceBodyLimit, errorMessage, json, requirePermission, serializeDoc } from "@/lib/apiUtils";
import { checkRateLimit } from "@/lib/quota/rateLimiter";
import { getSchoolId } from "@/lib/schoolScope";

export const dynamic = "force-dynamic";

const COLLECTION = "gate_passes";

const createPassSchema = z.object({
  passType: z.enum(["student_early_exit", "visitor_entry"]).default("student_early_exit"),
  studentId: z.string().trim().max(120).optional().default(""),
  studentName: z.string().trim().min(1).max(160),
  className: z.string().trim().max(40).optional().default(""),
  guardianName: z.string().trim().min(1).max(160),
  phone: z.string().trim().min(6).max(24),
  reason: z.string().trim().min(2).max(400),
  idProof: z.string().trim().max(120).optional().default("")
});

const patchPassSchema = z.object({
  id: z.string().trim().min(1),
  status: z.enum(["active", "returned", "checked_out"])
});

export async function GET(req: Request) {
  const auth = await requirePermission(req, "students.view");
  if (!auth) return json({ ok: false, error: "Access denied" }, { status: 403 });

  try {
    const snap = await adminDb().collection(COLLECTION).orderBy("createdAt", "desc").limit(200).get();
    const passes = snap.docs.map((doc) => serializeDoc(doc));
    return json({ ok: true, passes });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Failed to load gate passes") }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requirePermission(req, "students.create");
  if (!auth) return json({ ok: false, error: "Access denied" }, { status: 403 });

  const limit = await checkRateLimit({ key: `gate-pass:${auth.uid}`, maxRequests: 30, windowMinutes: 1 });
  if (!limit.allowed) return json({ ok: false, error: "Too many requests" }, { status: 429 });

  const bodyLimit = enforceBodyLimit(req, 12 * 1024);
  if (bodyLimit) return bodyLimit;

  try {
    const parsed = createPassSchema.parse(await req.json());
    const now = new Date();
    const passNumber = `GP-${String(now.getFullYear()).slice(-2)}${String(now.getMonth() + 1).padStart(2, "0")}-${Math.floor(1000 + Math.random() * 9000)}`;
    const ref = await adminDb().collection(COLLECTION).add({
      ...parsed,
      passNumber,
      status: "active",
      issuedBy: auth.email || auth.uid,
      schoolId: getSchoolId(auth),
      issuedAt: FieldValue.serverTimestamp(),
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    });
    return json({ ok: true, id: ref.id, passNumber });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Failed to issue gate pass") }, { status: 400 });
  }
}

export async function PATCH(req: Request) {
  const auth = await requirePermission(req, "students.edit");
  if (!auth) return json({ ok: false, error: "Access denied" }, { status: 403 });

  try {
    const parsed = patchPassSchema.parse(await req.json());
    await adminDb()
      .collection(COLLECTION)
      .doc(parsed.id)
      .set(
        {
          status: parsed.status,
          closedAt: parsed.status === "active" ? null : FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp()
        },
        { merge: true }
      );
    return json({ ok: true });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Failed to update pass") }, { status: 400 });
  }
}
