import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { adminDb } from "@/lib/firebaseAdmin";
import { enforceBodyLimit, errorMessage, json, requirePermission } from "@/lib/apiUtils";
import { checkRateLimit } from "@/lib/quota/rateLimiter";
import { getSchoolId } from "@/lib/schoolScope";
import { maskPhone, normalizePhone, renderCommunicationTemplate } from "@/lib/communications";
import { loadOpenWaConfig, sendOpenWaDocumentMessage, sendOpenWaTextMessage } from "@/lib/openwaClient";

export const dynamic = "force-dynamic";

const payloadSchema = z.object({
  message: z.string().trim().min(1).max(2000),
  document: z
    .object({
      url: z.string().trim().url().optional(),
      base64: z.string().trim().optional(),
      mimetype: z.string().trim().max(80).optional(),
      filename: z.string().trim().max(120).optional()
    })
    .optional(),
  recipients: z
    .array(
      z.object({
        name: z.string().trim().max(160).optional().default(""),
        parentName: z.string().trim().max(160).optional().default(""),
        admissionNumber: z.string().trim().max(80).optional().default(""),
        className: z.string().trim().max(40).optional().default(""),
        section: z.string().trim().max(20).optional().default(""),
        dueAmount: z.union([z.number(), z.string()]).optional(),
        phone: z.string().trim().min(6).max(24),
        studentId: z.string().trim().max(150).optional().default("")
      })
    )
    .min(1)
    .max(100)
});

export async function POST(req: Request) {
  const auth = await requirePermission(req, "communication.create");
  if (!auth) return json({ ok: false, error: "Access denied" }, { status: 403 });

  const limit = await checkRateLimit({ key: `openwa-send:${auth.uid}`, maxRequests: 15, windowMinutes: 1 });
  if (!limit.allowed) return json({ ok: false, error: "Rate limit exceeded. Try again in a minute." }, { status: 429 });

  const bodyLimit = enforceBodyLimit(req, 256 * 1024);
  if (bodyLimit) return bodyLimit;

  try {
    const parsed = payloadSchema.parse(await req.json());
    const cfg = await loadOpenWaConfig();
    if (!cfg.enabled) {
      return json(
        { ok: false, error: "OpenWA Gateway is not enabled yet. Configure it under Communications → OpenWA Gateway." },
        { status: 400 }
      );
    }

    const results: Array<{ phone: string; name: string; ok: boolean; error?: string }> = [];
    for (const recipient of parsed.recipients) {
      const rendered = renderCommunicationTemplate(parsed.message, {
        studentName: recipient.name,
        parentName: recipient.parentName,
        admissionNumber: recipient.admissionNumber,
        className: recipient.className,
        section: recipient.section,
        dueAmount: recipient.dueAmount
      });

      const sendRes = parsed.document && (parsed.document.url || parsed.document.base64)
        ? await sendOpenWaDocumentMessage(cfg, {
            phone: recipient.phone,
            url: parsed.document.url,
            base64: parsed.document.base64,
            mimetype: parsed.document.mimetype,
            filename: parsed.document.filename,
            caption: rendered
          })
        : await sendOpenWaTextMessage(cfg, recipient.phone, rendered);

      results.push({
        phone: maskPhone(normalizePhone(recipient.phone)),
        name: recipient.name,
        ok: sendRes.ok,
        error: sendRes.ok
          ? undefined
          : sendRes.status === 429
            ? "Warm-up pacing limit reached (HTTP 429). Wait before retrying."
            : sendRes.error
      });
    }

    const sent = results.filter((r) => r.ok).length;
    const failed = results.length - sent;

    await adminDb()
      .collection("communication_logs")
      .add({
        channel: "whatsapp_openwa",
        message: parsed.message.slice(0, 500),
        hasDocument: Boolean(parsed.document),
        total: results.length,
        sent,
        failed,
        results: results.slice(0, 100),
        schoolId: getSchoolId(auth),
        sentBy: auth.uid,
        sentByName: String(auth.name || auth.email || auth.uid),
        createdAt: FieldValue.serverTimestamp()
      })
      .catch(() => undefined);

    return json({ ok: true, sent, failed, results });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Unable to send via OpenWA") }, { status: 400 });
  }
}
