import { errorMessage, json, requirePermission } from "@/lib/apiUtils";
import { ensureAndStartOpenWaSession, getOpenWaStatus, loadOpenWaConfig } from "@/lib/openwaClient";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await requirePermission(req, "communication.view");
  if (!auth) return json({ ok: false, error: "Access denied" }, { status: 403 });

  try {
    const cfg = await loadOpenWaConfig();
    const status = await getOpenWaStatus(cfg);
    return json({ ok: true, config: { enabled: cfg.enabled, baseUrl: cfg.baseUrl, sessionId: cfg.sessionId }, status });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Failed to query OpenWA status") }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requirePermission(req, "communication.edit");
  if (!auth) return json({ ok: false, error: "Access denied" }, { status: 403 });

  try {
    const cfg = await loadOpenWaConfig();
    const started = await ensureAndStartOpenWaSession(cfg);
    if (!started.ok) {
      return json({ ok: false, error: started.error || "Could not start OpenWA session" }, { status: 502 });
    }
    return json({ ok: true, status: started.status });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Failed to start OpenWA session") }, { status: 500 });
  }
}
