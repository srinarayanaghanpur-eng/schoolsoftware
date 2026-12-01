import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { adminDb } from "@/lib/firebaseAdmin";
import { enforceBodyLimit, errorMessage, json, requirePermission, serializeDoc } from "@/lib/apiUtils";
import { desktopOnly } from "@/lib/desktopGate";
import { maskPhone } from "@/lib/communications";
import { getSchoolId } from "@/lib/schoolScope";

export const dynamic = "force-dynamic";

const syncLogSchema = z.object({
  campaignId: z.string().trim().min(1).max(120),
  campaignName: z.string().trim().max(160).optional().default(""),
  channel: z.enum(["sms", "whatsapp"]),
  message: z.string().trim().min(1).max(1000),
  total: z.number().int().min(0).max(1000),
  sent: z.number().int().min(0).max(1000),
  failed: z.number().int().min(0).max(1000),
  results: z
    .array(
      z.object({
        phone: z.string().trim().max(40),
        name: z.string().trim().max(160).optional().default(""),
        ok: z.boolean(),
        error: z.string().trim().max(300).optional().default("")
      })
    )
    .max(500)
    .optional()
    .default([])
});

export async function GET(req: Request) {
  const auth = await requirePermission(req, "communication.view");
  if (!auth) return json({ ok: false, error: "Access denied" }, { status: 403 });

  try {
    const snap = await adminDb().collection("communication_logs").orderBy("createdAt", "desc").limit(100).get();
    const logs = snap.docs.map((doc) => serializeDoc(doc));
    return json({ ok: true, logs });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Unable to load communication logs") }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requirePermission(req, "communication.create");
  if (!auth) return json({ ok: false, error: "Access denied" }, { status: 403 });

  const desktopError = desktopOnly(req);
  if (desktopError) return desktopError;

  const bodyLimit = enforceBodyLimit(req, 96 * 1024);
  if (bodyLimit) return bodyLimit;

  try {
    const parsed = syncLogSchema.parse(await req.json());
    const docId = `desktop_${parsed.campaignId.replace(/[^a-zA-Z0-9_-]/g, "_")}`;
    await adminDb()
      .collection("communication_logs")
      .doc(docId)
      .set(
        {
          source: "desktop_agent",
          campaignId: parsed.campaignId,
          campaignName: parsed.campaignName,
          channel: parsed.channel,
          message: parsed.message,
          total: parsed.total,
          sent: parsed.sent,
          failed: parsed.failed,
          results: parsed.results.map((item) => ({
            phone: maskPhone(item.phone),
            name: item.name,
            ok: item.ok,
            ...(item.error ? { error: item.error } : {})
          })),
          schoolId: getSchoolId(auth),
          sentBy: auth.uid,
          sentByName: String(auth.name || auth.email || ""),
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp()
        },
        { merge: true }
      );
    return json({ ok: true, id: docId });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Unable to sync communication log") }, { status: 400 });
  }
}
