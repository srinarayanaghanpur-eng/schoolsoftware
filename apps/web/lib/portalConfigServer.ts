import { adminDb } from "@/lib/firebaseAdmin";
import { json } from "@/lib/apiUtils";
import { DEFAULT_PORTAL_CONFIG, normalizePortalConfig, type PortalConfig } from "@/lib/portalConfig";

const COLLECTION = "settings";
const DOC_ID = "portals";
const CACHE_TTL_MS = 30_000;

let cached: { config: PortalConfig; expiresAt: number } | null = null;

export async function getPortalConfigServer(): Promise<PortalConfig> {
  if (cached && cached.expiresAt > Date.now()) {
    return cached.config;
  }
  try {
    const snap = await adminDb().collection(COLLECTION).doc(DOC_ID).get();
    const config = snap.exists ? normalizePortalConfig(snap.data()) : DEFAULT_PORTAL_CONFIG;
    cached = { config, expiresAt: Date.now() + CACHE_TTL_MS };
    return config;
  } catch {
    return DEFAULT_PORTAL_CONFIG;
  }
}

export function setPortalConfigServerCache(config: PortalConfig) {
  cached = { config, expiresAt: Date.now() + CACHE_TTL_MS };
}

export function invalidatePortalConfigServerCache() {
  cached = null;
}

export async function requirePortalFeature(
  check: (config: PortalConfig) => boolean,
  message = "This portal feature has been turned off by the school administration."
) {
  const config = await getPortalConfigServer();
  if (check(config)) return null;
  return json({ ok: false, error: message, code: "FEATURE_DISABLED" }, { status: 403 });
}
