import { adminDb } from "@/lib/firebaseAdmin";
import { json, requireAuthenticated, requireRole, resolveRole } from "@/lib/apiUtils";
import { writeAuditLog } from "@/lib/auditLog";
import { cached, invalidateServerCache } from "@/lib/serverCache";

const COLLECTION = "system_settings";
const DOC_ID = "workflow_banner";
const CACHE_NS = "admin:workflow_banner";
const CACHE_TTL_MS = 60_000;
const DEFAULT_VERSION = "2026-12-02";

export type WorkflowBannerConfig = {
  enabled: boolean;
  version: string;
  updatedAt?: string;
};

async function readBannerConfig(): Promise<WorkflowBannerConfig> {
  return cached(CACHE_NS, DOC_ID, CACHE_TTL_MS, async () => {
    const snap = await adminDb().collection(COLLECTION).doc(DOC_ID).get().catch(() => null);
    const data = snap?.data() as Record<string, unknown> | undefined;
    return {
      enabled: data?.enabled !== false,
      version: typeof data?.version === "string" && data.version.trim() ? data.version.trim() : DEFAULT_VERSION,
      updatedAt: typeof data?.updatedAt === "string" ? data.updatedAt : undefined
    };
  });
}

export async function GET(req: Request) {
  const token = await requireAuthenticated(req);
  if (!token) {
    return json({ ok: false, error: "Authentication required" }, { status: 401 });
  }
  const role = await resolveRole(token);
  if (!role || ["parent", "student"].includes(role)) {
    return json({ ok: false, error: "Staff access required" }, { status: 403 });
  }
  const config = await readBannerConfig();
  return json({ ok: true, ...config });
}

export async function PUT(req: Request) {
  // Restricted to settings_manager (requireRole always admits super_admin).
  const token = await requireRole(req, ["settings_manager"]);
  if (!token) {
    return json({ ok: false, error: "Only Settings Manager or Super Admin can toggle the workflow banner." }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const enabled = body.enabled !== false;
  const now = new Date().toISOString();
  const prev = await readBannerConfig();

  await adminDb()
    .collection(COLLECTION)
    .doc(DOC_ID)
    .set(
      {
        enabled,
        version: DEFAULT_VERSION,
        updatedAt: now,
        updatedBy: token.uid
      },
      { merge: true }
    );

  invalidateServerCache(CACHE_NS);

  await writeAuditLog({
    action: "settings.updated",
    entityType: "workflow_banner",
    entityId: DOC_ID,
    actorId: token.uid,
    actorRole: (await resolveRole(token)) ?? "settings_manager",
    oldValues: { enabled: prev.enabled },
    newValues: { enabled },
    reason: enabled ? "Enabled after-login ERP workflow showcase banner" : "Disabled after-login ERP workflow showcase banner"
  });

  return json({ ok: true, enabled, version: DEFAULT_VERSION, updatedAt: now });
}
