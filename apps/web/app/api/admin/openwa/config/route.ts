import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebaseAdmin";
import { errorMessage, json, requirePermission } from "@/lib/apiUtils";
import { getSchoolId } from "@/lib/schoolScope";
import { decryptField, encryptFieldIfConfigured } from "@/lib/crypto/fieldCipher";
import { cleanOpenWaBaseUrl, loadOpenWaConfig } from "@/lib/openwaClient";
import {
  DEFAULT_COMMUNICATION_SETTINGS,
  keepSecret,
  maskCommunicationSettings,
  normalizeCommunicationSettings
} from "@/lib/communications";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await requirePermission(req, "communication.view");
  if (!auth) return json({ ok: false, error: "Access denied" }, { status: 403 });

  try {
    const snap = await adminDb().collection("communication_settings").doc("default").get();
    const raw = normalizeCommunicationSettings(snap.exists ? snap.data() : DEFAULT_COMMUNICATION_SETTINGS);
    const resolved = await loadOpenWaConfig();
    return json({
      ok: true,
      openwa: {
        enabled: resolved.enabled,
        baseUrl: resolved.baseUrl,
        sessionId: resolved.sessionId,
        hasApiKey: Boolean(resolved.apiKey),
        apiKeyMasked: raw.openwaApiKey ? "********" : "",
        envConfigured: Boolean(process.env.OPENWA_BASE_URL)
      }
    });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Unable to load OpenWA config") }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  const auth = await requirePermission(req, "communication.edit");
  if (!auth) return json({ ok: false, error: "Access denied" }, { status: 403 });

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const cleanUrl = cleanOpenWaBaseUrl(String(body.openwaBaseUrl || "http://127.0.0.1:2785"));
    if (!cleanUrl) {
      return json({ ok: false, error: "Valid http/https OpenWA URL is required." }, { status: 400 });
    }
    const sessionId = String(body.openwaSessionId || "default").trim();
    if (!/^[A-Za-z0-9-]{1,64}$/.test(sessionId)) {
      return json({ ok: false, error: "Session ID must use letters, digits, or hyphens (1-64 chars)." }, { status: 400 });
    }

    const ref = adminDb().collection("communication_settings").doc("default");
    const snap = await ref.get();
    const storedRaw = normalizeCommunicationSettings(snap.exists ? snap.data() : DEFAULT_COMMUNICATION_SETTINGS);
    const storedOpenWaKey = decryptField(storedRaw.openwaApiKey, "integration-secrets");
    const nextKey = keepSecret(body.openwaApiKey, storedOpenWaKey);

    await ref.set(
      {
        openwaEnabled: Boolean(body.openwaEnabled),
        openwaBaseUrl: cleanUrl,
        openwaSessionId: sessionId,
        openwaApiKey: encryptFieldIfConfigured(nextKey, "integration-secrets"),
        schoolId: getSchoolId(auth),
        updatedBy: auth.uid,
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );

    const masked = maskCommunicationSettings({
      ...storedRaw,
      openwaEnabled: Boolean(body.openwaEnabled),
      openwaBaseUrl: cleanUrl,
      openwaSessionId: sessionId,
      openwaApiKey: nextKey
    });

    return json({
      ok: true,
      openwa: {
        enabled: masked.openwaEnabled,
        baseUrl: masked.openwaBaseUrl,
        sessionId: masked.openwaSessionId,
        hasApiKey: Boolean(nextKey),
        apiKeyMasked: masked.openwaApiKey
      }
    });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Unable to save OpenWA config") }, { status: 400 });
  }
}
