import { FieldPath } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebaseAdmin";
import { activityLogCutoffIso, pruneExpiredActivityLogs } from "@/lib/activityLogCleanup";
import { json, requireRole } from "@/lib/apiUtils";
import { verifyAuditEntry } from "@/lib/security/auditIntegrity";

export const runtime = "nodejs";

const MAX_SCAN = 800;

type RawEntry = Record<string, unknown> & { id?: string };

export type ActivityDiffItem = {
  field: string;
  from: string;
  to: string;
};

type ActivityEntry = {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  description: string;
  ipAddress: string;
  deviceInfo: string;
  source: string;
  createdAt: string;
  integrityStatus?: "verified" | "tampered" | "unsigned";
  integrityReason?: string;
  diffs?: ActivityDiffItem[];
};

function toIso(value: unknown): string {
  if (!value) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number") return new Date(value).toISOString();
  if (typeof value === "object" && value !== null) {
    const maybe = value as { toDate?: () => Date; seconds?: number; _seconds?: number };
    if (typeof maybe.toDate === "function") return maybe.toDate().toISOString();
    const seconds = typeof maybe.seconds === "number" ? maybe.seconds : maybe._seconds;
    if (typeof seconds === "number") return new Date(seconds * 1000).toISOString();
  }
  return "";
}

function compactValue(value: unknown): string {
  if (value === undefined || value === null || value === "") return "—";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return value.slice(0, 80);
  if (Array.isArray(value)) return `[${value.length} items]`;
  return "{...}";
}

function buildDiffs(oldRaw: unknown, newRaw: unknown): ActivityDiffItem[] | undefined {
  const oldObj = oldRaw && typeof oldRaw === "object" && !Array.isArray(oldRaw) ? (oldRaw as Record<string, unknown>) : {};
  const newObj = newRaw && typeof newRaw === "object" && !Array.isArray(newRaw) ? (newRaw as Record<string, unknown>) : {};
  const keys = Array.from(new Set([...Object.keys(oldObj), ...Object.keys(newObj)])).filter(
    (k) => !/password|secret|token|updatedAt/i.test(k)
  );
  const diffs: ActivityDiffItem[] = [];
  for (const key of keys.slice(0, 6)) {
    const from = compactValue(oldObj[key]);
    const to = compactValue(newObj[key]);
    if (from === to) continue;
    diffs.push({
      field: key.replace(/([A-Z])/g, " $1").replace(/_/g, " ").trim(),
      from,
      to
    });
  }
  return diffs.length > 0 ? diffs : undefined;
}

function categoryOf(action: string): string {
  const value = action.toLowerCase();
  if (/(login|logout|sign_in|sign_out)/.test(value)) return "session";
  if (/(generate|export|download|print)/.test(value)) return "generate";
  if (/(delete|erase|remove)/.test(value)) return "delete";
  if (/(create|upload|import|mark|issue|add)/.test(value)) return "create";
  if (/(update|edit|approve|reject|confirm|cancel|assign|transfer|promote|close|reopen|pay|send|resend|retry|reset_password|verify|restore)/.test(value)) return "update";
  return "other";
}

function normalizeAuditLog(doc: RawEntry): ActivityEntry {
  if (doc.type === "permission_update") {
    const change = String(doc.action ?? "");
    const role = String(doc.role ?? "");
    const permission = String(doc.permission ?? "");
    return {
      id: `api:${String(doc.id ?? "")}`,
      action: `roles.permission_${change}`,
      entityType: "roles",
      entityId: role,
      actorId: String(doc.changedBy ?? ""),
      actorName: String(doc.changedByName ?? ""),
      actorRole: "",
      description: `${permission} ${change} for ${role}`.trim(),
      ipAddress: "",
      deviceInfo: "",
      source: "rbac",
      createdAt: toIso(doc.createdAt)
    };
  }
  const action = String(doc.action ?? "");
  const entityType = String(doc.entityType ?? "");
  const entityId = String(doc.entityId ?? "");
  const hasSig = typeof doc.integrityHash === "string" && doc.integrityHash.length > 0;
  const sigCheck = hasSig ? verifyAuditEntry(doc) : null;
  return {
    id: `api:${String(doc.id ?? "")}`,
    action,
    entityType,
    entityId,
    actorId: String(doc.actorId ?? ""),
    actorName: "",
    actorRole: String(doc.actorRole ?? ""),
    description: String(doc.reason ?? ""),
    ipAddress: String(doc.ipAddress ?? ""),
    deviceInfo: String(doc.deviceInfo ?? ""),
    source: String(doc.source ?? ""),
    createdAt: toIso(doc.createdAt),
    integrityStatus: !hasSig ? "unsigned" : sigCheck?.valid ? "verified" : "tampered",
    ...(sigCheck && !sigCheck.valid ? { integrityReason: sigCheck.reason } : {}),
    diffs: buildDiffs(doc.oldValues, doc.newValues)
  };
}

function normalizeAdminAuditLog(doc: RawEntry): ActivityEntry {
  const action = String(doc.action ?? "");
  const entityId = String(doc.teacherId ?? doc.requestId ?? doc.targetUserId ?? "");
  return {
    id: `legacy:${String(doc.id ?? "")}`,
    action,
    entityType: "admin",
    entityId,
    actorId: String(doc.createdBy ?? doc.performedBy ?? doc.adminId ?? ""),
    actorName: "",
    actorRole: "",
    description: String(doc.note ?? action.replace(/_/g, " ")),
    ipAddress: "",
    deviceInfo: "",
    source: "legacy",
    createdAt: toIso(doc.createdAt)
  };
}

function dedupeGenericRequests(entries: ActivityEntry[]): ActivityEntry[] {
  const detailedByActor = new Map<string, string[]>();
  for (const entry of entries) {
    if (entry.source === "api") continue;
    const times = detailedByActor.get(entry.actorId);
    if (times) times.push(entry.createdAt);
    else detailedByActor.set(entry.actorId, [entry.createdAt]);
  }
  const windowMs = 15_000;
  return entries.filter((entry) => {
    if (entry.source !== "api") return true;
    const times = detailedByActor.get(entry.actorId);
    if (!times) return true;
    const at = Date.parse(entry.createdAt);
    return !times.some((iso) => Math.abs(Date.parse(iso) - at) <= windowMs);
  });
}

async function loadActorNames(ids: string[]): Promise<Map<string, { name: string; role: string }>> {
  const map = new Map<string, { name: string; role: string }>();
  const unique = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < unique.length; i += 30) {
    const chunk = unique.slice(i, i + 30);
    try {
      const snap = await adminDb()
        .collection("users")
        .where(FieldPath.documentId(), "in", chunk)
        .get();
      for (const doc of snap.docs) {
        const data = doc.data() as Record<string, unknown>;
        const name =
          String(data.name ?? data.fullName ?? data.displayName ?? "").trim() ||
          String(data.email ?? "").trim() ||
          doc.id;
        map.set(doc.id, { name, role: String(data.role ?? "") });
      }
    } catch {
      // Leave blank on lookup failure.
    }
  }
  return map;
}

export async function GET(req: Request) {
  const token = await requireRole(req, ["settings_manager"]);
  if (!token) {
    return json({ ok: false, error: "Access denied." }, { status: 403 });
  }

  // Automatic throttled 3-day cleanup sweep (runs at most once every 4 hours).
  await pruneExpiredActivityLogs().catch(() => undefined);

  const cutoffIso = activityLogCutoffIso();
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
  const actorId = url.searchParams.get("actorId") ?? "";
  const role = url.searchParams.get("role") ?? "";
  const moduleFilter = url.searchParams.get("module") ?? "";
  const type = url.searchParams.get("type") ?? "";
  const requestedFrom = url.searchParams.get("from") ?? "";
  const from = requestedFrom && requestedFrom > cutoffIso ? requestedFrom : cutoffIso;
  const auditFrom = requestedFrom || cutoffIso;
  const to = url.searchParams.get("to") ?? "";
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 100, 1), 500);
  const offset = Math.max(Number(url.searchParams.get("offset")) || 0, 0);

  const entries: ActivityEntry[] = [];
  let truncated = false;

  try {
    let query: FirebaseFirestore.Query = adminDb().collection("audit_logs").where("createdAt", ">=", auditFrom);
    if (to) query = query.where("createdAt", "<=", to);
    const snap = await query.orderBy("createdAt", "desc").limit(MAX_SCAN).get();
    truncated = snap.size >= MAX_SCAN;
    for (const doc of snap.docs) {
      entries.push(normalizeAuditLog({ id: doc.id, ...doc.data() }));
    }
  } catch {
    return json({ ok: false, error: "Unable to load activity logs." }, { status: 500 });
  }

  try {
    let activityQuery: FirebaseFirestore.Query = adminDb().collection("activity_logs").where("createdAt", ">=", from);
    if (to) activityQuery = activityQuery.where("createdAt", "<=", to);
    const activitySnap = await activityQuery.orderBy("createdAt", "desc").limit(MAX_SCAN).get();
    truncated = truncated || activitySnap.size >= MAX_SCAN;
    for (const doc of activitySnap.docs) {
      entries.push(normalizeAuditLog({ id: doc.id, ...doc.data() }));
    }
  } catch {
    // activity_logs starts empty on first deploy.
  }

  try {
    let legacyQuery: FirebaseFirestore.Query = adminDb().collection("admin_audit_logs").where("createdAt", ">=", auditFrom);
    if (to) legacyQuery = legacyQuery.where("createdAt", "<=", to);
    const legacySnap = await legacyQuery.orderBy("createdAt", "desc").limit(MAX_SCAN).get();
    truncated = truncated || legacySnap.size >= MAX_SCAN;
    for (const doc of legacySnap.docs) {
      entries.push(normalizeAdminAuditLog({ id: doc.id, ...doc.data() }));
    }
  } catch {
    // Legacy logs are optional.
  }

  const modules = [...new Set(entries.map((entry) => entry.entityType).filter(Boolean))].sort();

  const filtered = dedupeGenericRequests(entries)
    .filter((entry) => {
      if (!entry.createdAt) return false;
      if (entry.source === "api" || entry.source === "auth") {
        if (entry.createdAt < cutoffIso || (from && entry.createdAt < from)) return false;
      } else if (auditFrom && entry.createdAt < auditFrom) {
        return false;
      }
      if (to && entry.createdAt > to) return false;
      if (actorId && entry.actorId !== actorId) return false;
      if (role && entry.actorRole !== role) return false;
      if (moduleFilter && entry.entityType !== moduleFilter) return false;
      if (type && categoryOf(entry.action) !== type) return false;
      return true;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const actors = await loadActorNames(filtered.map((entry) => entry.actorId));
  for (const entry of filtered) {
    const actor = actors.get(entry.actorId);
    entry.actorName = actor?.name || entry.actorId;
    if (!entry.actorRole && actor?.role) entry.actorRole = actor.role;
  }

  const searched = q
    ? filtered.filter((entry) =>
        [entry.action, entry.entityType, entry.entityId, entry.description, entry.actorName, entry.actorId, entry.ipAddress]
          .join(" ")
          .toLowerCase()
          .includes(q)
      )
    : filtered;

  const page = searched.slice(offset, offset + limit);
  const integritySummary = {
    verified: searched.filter((e) => e.integrityStatus === "verified").length,
    tampered: searched.filter((e) => e.integrityStatus === "tampered").length,
    unsigned: searched.filter((e) => e.integrityStatus === "unsigned").length
  };

  return json({
    ok: true,
    entries: page,
    total: searched.length,
    offset,
    limit,
    hasMore: offset + page.length < searched.length,
    truncated,
    modules,
    retentionDays: 3,
    cutoffIso,
    integritySummary
  });
}

export async function DELETE(req: Request) {
  const token = await requireRole(req, ["settings_manager"]);
  if (!token) {
    return json({ ok: false, error: "Access denied." }, { status: 403 });
  }

  const result = await pruneExpiredActivityLogs({ force: true });
  return json({
    ok: true,
    deleted: result.deleted,
    cutoffIso: result.cutoffIso,
    message:
      result.deleted > 0
        ? `Purged ${result.deleted} expired log record(s) older than 3 days.`
        : "No logs older than 3 days found."
  });
}
