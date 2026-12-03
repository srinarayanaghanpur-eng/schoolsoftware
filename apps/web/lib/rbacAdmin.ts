import { FieldValue } from "firebase-admin/firestore";
import {
  ALL,
  ALL_KNOWN_PERMISSIONS,
  ROLE_LABELS,
  ROLES,
  SELF_LOCK_PERMISSIONS,
  SUPER_ADMIN_CRITICAL_PERMISSIONS,
  defaultPermissionsForRole,
  hasPermission,
  isValidRole,
  type Permission,
  type Role
} from "@sri-narayana/shared";
import { adminDb } from "@/lib/firebaseAdmin";
import { writeAuditLog } from "@/lib/auditLog";

export type RoleDocument = {
  slug: Role;
  label: string;
  permissions: Permission[];
  updatedAt?: unknown;
  updatedBy?: string;
};

export const ROLE_COLLECTION = "roles";

function uniqueSorted(values: readonly string[]) {
  return Array.from(new Set(values.filter(Boolean))).sort();
}

function normalizePermissionList(value: unknown): Permission[] {
  if (!Array.isArray(value)) return [];
  return uniqueSorted(value.filter((item): item is string => typeof item === "string"));
}

export function isKnownPermission(permission: string): permission is Permission {
  return ALL_KNOWN_PERMISSIONS.includes(permission);
}

export function isSuperAdminCriticalPermission(permission: string) {
  return SUPER_ADMIN_CRITICAL_PERMISSIONS.includes(permission);
}

export function isSelfLockPermission(permission: string) {
  return SELF_LOCK_PERMISSIONS.includes(permission);
}

export function fallbackPermissionsForRole(role: Role): Permission[] {
  return defaultPermissionsForRole(role);
}

export async function getRoleDocument(role: Role): Promise<RoleDocument | null> {
  const cached = readCachedRoleDocument(role);
  if (cached !== null) return cached;
  const snap = await adminDb().collection(ROLE_COLLECTION).doc(role).get();
  if (!snap.exists) {
    cacheRoleDocument(role, null);
    return null;
  }
  const data = snap.data() ?? {};
  const permissions = normalizePermissionList(data.permissions);
  const doc: RoleDocument = {
    slug: role,
    label: String(data.label || ROLE_LABELS[role]),
    permissions: role === "super_admin" ? uniqueSorted([...permissions, ...SUPER_ADMIN_CRITICAL_PERMISSIONS]) : permissions,
    updatedAt: data.updatedAt,
    updatedBy: typeof data.updatedBy === "string" ? data.updatedBy : undefined
  };
  cacheRoleDocument(role, doc);
  return doc;
}

// Role docs change only when an admin edits roles — 60s TTL removes the
// per-request roles/{role} read from every permission check.
const ROLE_DOC_CACHE_TTL_MS = 60_000;
const roleDocCache = new Map<Role, { doc: RoleDocument | null; expiresAt: number }>();

function readCachedRoleDocument(role: Role): RoleDocument | null | null {
  const entry = roleDocCache.get(role);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    roleDocCache.delete(role);
    return null;
  }
  return entry.doc;
}

function cacheRoleDocument(role: Role, doc: RoleDocument | null): void {
  roleDocCache.set(role, { doc, expiresAt: Date.now() + ROLE_DOC_CACHE_TTL_MS });
}

/** Clears the role-document cache (call after an admin edits role permissions). */
export function invalidateRoleDocumentCache(role?: Role): void {
  if (role) roleDocCache.delete(role);
  else roleDocCache.clear();
}

export async function getEffectiveRolePermissions(role: Role): Promise<Permission[]> {
  const doc = await getRoleDocument(role);
  return doc?.permissions ?? fallbackPermissionsForRole(role);
}

export async function roleHasPermission(role: Role | undefined, permission: Permission): Promise<boolean> {
  if (!role) return false;
  if (role === "super_admin") return true;
  const doc = await getRoleDocument(role);
  if (!doc) return hasPermission(role, permission);
  if (doc.permissions.includes(ALL)) return true;
  return doc.permissions.includes(permission);
}

export async function roleHasAllPermissions(role: Role | undefined, permissions: readonly Permission[]): Promise<boolean> {
  if (!role) return false;
  if (role === "super_admin") return true;
  const effective = await getEffectiveRolePermissions(role);
  return permissions.every((p) => effective.includes(ALL) || effective.includes(p));
}

export async function roleHasAnyPermission(role: Role | undefined, permissions: readonly Permission[]): Promise<boolean> {
  if (!role) return false;
  if (role === "super_admin") return true;
  const effective = await getEffectiveRolePermissions(role);
  return permissions.some((p) => effective.includes(ALL) || effective.includes(p));
}

export async function ensureRoleDocuments(updatedBy = "system"): Promise<RoleDocument[]> {
  const db = adminDb();
  const result: RoleDocument[] = [];
  for (const role of ROLES) {
    const ref = db.collection(ROLE_COLLECTION).doc(role);
    const snap = await ref.get();
    if (!snap.exists) {
      const permissions = fallbackPermissionsForRole(role);
      await ref.set({
        slug: role,
        label: ROLE_LABELS[role],
        permissions,
        updatedAt: FieldValue.serverTimestamp(),
        updatedBy
      });
      result.push({ slug: role, label: ROLE_LABELS[role], permissions, updatedBy });
      continue;
    }
    const data = snap.data() ?? {};
    const permissions = role === "super_admin"
      ? uniqueSorted([...normalizePermissionList(data.permissions), ...SUPER_ADMIN_CRITICAL_PERMISSIONS])
      : normalizePermissionList(data.permissions);
    if (role === "super_admin" && permissions.length !== normalizePermissionList(data.permissions).length) {
      await ref.set({ slug: role, label: ROLE_LABELS[role], permissions, updatedAt: FieldValue.serverTimestamp(), updatedBy }, { merge: true });
    }
    result.push({ slug: role, label: String(data.label || ROLE_LABELS[role]), permissions, updatedAt: data.updatedAt, updatedBy: String(data.updatedBy || "") });
  }
  return result;
}

export async function updateRolePermissionsBulk(params: {
  role: Role;
  updates: Array<{ permission: Permission; allowed: boolean }>;
  changedBy: string;
  changedByName?: string;
}) {
  const db = adminDb();
  const ref = db.collection(ROLE_COLLECTION).doc(params.role);
  const snap = await ref.get();
  const basePermissions = snap.exists ? normalizePermissionList(snap.data()?.permissions) : fallbackPermissionsForRole(params.role);
  const next = new Set(basePermissions);
  const changed: Array<{ permission: Permission; action: "added" | "removed" }> = [];

  for (const item of params.updates) {
    const wasAllowed = next.has(item.permission);
    if (item.allowed) next.add(item.permission);
    else next.delete(item.permission);
    if (wasAllowed !== item.allowed) {
      changed.push({ permission: item.permission, action: item.allowed ? "added" : "removed" });
    }
  }

  if (params.role === "super_admin") {
    SUPER_ADMIN_CRITICAL_PERMISSIONS.forEach((permission) => next.add(permission));
  }

  const permissions = uniqueSorted(Array.from(next));
  await ref.set({
    slug: params.role,
    label: ROLE_LABELS[params.role],
    permissions,
    updatedAt: FieldValue.serverTimestamp(),
    updatedBy: params.changedBy
  }, { merge: true });

  if (changed.length > 0) {
    await writeAuditLog({
      action: changed.length === 1 ? `role.permission_${changed[0].action}` : "role.permissions_updated",
      entityType: "role",
      entityId: params.role,
      actorId: params.changedBy,
      actorRole: params.changedByName || "admin",
      newValues: {
        role: params.role,
        changes: changed.map((c) => `${c.action}:${c.permission}`)
      },
      source: "rbac-admin"
    });
  }

  return { role: params.role, permissions };
}

export async function updateRolePermission(params: {
  role: Role;
  permission: Permission;
  allowed: boolean;
  changedBy: string;
  changedByName?: string;
}) {
  const result = await updateRolePermissionsBulk({
    role: params.role,
    updates: [{ permission: params.permission, allowed: params.allowed }],
    changedBy: params.changedBy,
    changedByName: params.changedByName
  });
  return {
    role: result.role,
    permission: params.permission,
    allowed: params.allowed,
    permissions: result.permissions,
    action: params.allowed ? "added" : "removed"
  };
}

export function parseRole(value: unknown): Role | null {
  return isValidRole(value) ? value : null;
}
