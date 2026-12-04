import { adminDb } from "@/lib/firebaseAdmin";
import { json, requireStrictAdmin } from "@/lib/apiUtils";
import { verifyAuditEntry } from "@/lib/security/auditIntegrity";
import { sendSecurityAlert } from "@/lib/security/securityAlerts";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/audit-verify?limit=200
 * Verifies SHA-256 and HMAC-SHA256 signatures across recent permanent
 * security & financial audit records in `audit_logs`.
 */
export async function GET(req: Request) {
  const token = await requireStrictAdmin(req);
  if (!token) {
    return json({ ok: false, error: "Strict admin authentication required" }, { status: 403 });
  }

  const rawLimit = Number(new URL(req.url).searchParams.get("limit") || 200);
  const limit = Math.min(Math.max(Number.isFinite(rawLimit) ? rawLimit : 200, 1), 500);

  const snap = await adminDb()
    .collection("audit_logs")
    .orderBy("createdAt", "desc")
    .limit(limit)
    .get();

  let verified = 0;
  let unsigned = 0;
  const tamperedEntries: Array<{ id: string; action: string; reason: string; createdAt: string }> = [];

  for (const doc of snap.docs) {
    const data = doc.data() as Record<string, unknown>;
    if (typeof data.integrityHash !== "string" || !data.integrityHash) {
      unsigned += 1;
      continue;
    }
    const check = verifyAuditEntry(data);
    if (check.valid) {
      verified += 1;
    } else {
      tamperedEntries.push({
        id: doc.id,
        action: String(data.action ?? ""),
        reason: check.reason || "Signature verification failed",
        createdAt: String(data.createdAt ?? "")
      });
    }
  }

  if (tamperedEntries.length > 0) {
    await sendSecurityAlert({
      event: "security.audit_tampering_detected",
      severity: "critical",
      actorId: token.uid,
      actorName: typeof token.name === "string" ? token.name : undefined,
      actorRole: String(token.role || "admin"),
      entityType: "audit_logs",
      entityId: tamperedEntries[0].id,
      req,
      summary: `Audit signature verification detected ${tamperedEntries.length} tampered audit record(s).`,
      details: { tamperedCount: tamperedEntries.length, firstTamperedId: tamperedEntries[0].id }
    });
  }

  return json({
    ok: true,
    checked: snap.size,
    verified,
    tampered: tamperedEntries.length,
    unsigned,
    tamperedEntries
  });
}
