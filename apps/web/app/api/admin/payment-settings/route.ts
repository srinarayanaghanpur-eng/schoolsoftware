import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { adminDb } from "@/lib/firebaseAdmin";
import { requirePermission, enforceBodyLimit, json, resolveRole } from "@/lib/apiUtils";
import { checkRateLimit } from "@/lib/quota/rateLimiter";
import { writeAuditLog } from "@/lib/auditLog";
import { sendSecurityAlert } from "@/lib/security/securityAlerts";

const paymentSettingsSchema = z.object({
  upiId: z
    .string()
    .trim()
    .regex(/^[\w.\-]+@[\w.\-]+$/, "Enter a valid UPI ID, e.g. name@ybl or 9876543210@okhdfcbank."),
  payeeName: z.string().trim().min(1, "Enter the payee name shown on the QR.").max(120)
});

/**
 * GET /api/admin/payment-settings
 * UPI display configuration for the payments screen. Exposes only the two
 * non-secret display fields (upiId, payeeName) and replaces the page's direct
 * client-SDK read of settings/payment, so every screen fetches through the
 * same authenticated API surface.
 */
export async function GET(req: Request) {
  try {
    const auth = await requirePermission(req, "fees.view");
    if (!auth) return json({ ok: false, error: "Access denied" }, { status: 403 });

    const limit = await checkRateLimit({
      key: `payment_settings:${auth.uid}`,
      maxRequests: 120,
      windowMinutes: 1
    });
    if (!limit.allowed) return json({ ok: false, error: "Too many requests" }, { status: 429 });

    const bodyLimit = enforceBodyLimit(req, 1024);
    if (bodyLimit) return bodyLimit;

    const snap = await adminDb().collection("settings").doc("payment").get();
    if (!snap.exists) return json({ ok: true, settings: null });

    const data = snap.data() as Record<string, unknown>;
    return json({
      ok: true,
      settings: {
        upiId: String(data.upiId || ""),
        payeeName: String(data.payeeName || "")
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load payment settings";
    return json({ ok: false, error: message }, { status: 400 });
  }
}

/**
 * PUT /api/admin/payment-settings
 * Updates UPI QR payment destination settings. Restricted to admin / super_admin
 * with `fees.edit` permission so non-admin roles cannot divert school payments.
 */
export async function PUT(req: Request) {
  try {
    const auth = await requirePermission(req, "fees.edit");
    if (!auth) return json({ ok: false, error: "Access denied" }, { status: 403 });

    const role = await resolveRole(auth);
    if (role !== "super_admin" && role !== "admin") {
      return json({ ok: false, error: "Only admin or super admin can update payment UPI settings." }, { status: 403 });
    }

    const bodyLimit = enforceBodyLimit(req, 4096);
    if (bodyLimit) return bodyLimit;

    const parsed = paymentSettingsSchema.parse(await req.json());
    const ref = adminDb().collection("settings").doc("payment");
    const existingSnap = await ref.get();
    const existing = existingSnap.exists ? (existingSnap.data() as Record<string, unknown>) : {};

    await ref.set(
      {
        upiId: parsed.upiId,
        payeeName: parsed.payeeName,
        updatedBy: auth.uid,
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );

    await writeAuditLog({
      action: "settings.updated",
      entityType: "settings",
      entityId: "payment",
      actorId: auth.uid,
      actorRole: role,
      oldValues: {
        upiId: String(existing.upiId || ""),
        payeeName: String(existing.payeeName || "")
      },
      newValues: {
        upiId: parsed.upiId,
        payeeName: parsed.payeeName
      }
    });

    await sendSecurityAlert({
      event: "security.payment_upi_changed",
      severity: "high",
      actorId: auth.uid,
      actorName: typeof auth.name === "string" ? auth.name : undefined,
      actorRole: role,
      entityType: "settings",
      entityId: "payment",
      req,
      summary: `Payment UPI settings updated (payee: ${parsed.payeeName}).`
    });

    return json({
      ok: true,
      settings: {
        upiId: parsed.upiId,
        payeeName: parsed.payeeName
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to save payment settings";
    return json({ ok: false, error: message }, { status: 400 });
  }
}
