import { ROLE_LABELS, SELF_LOCK_PERMISSIONS, SUPER_ADMIN_CRITICAL_PERMISSIONS, type Permission } from "@sri-narayana/shared";
import { requireAllPermissions, resolveRole, json } from "@/lib/apiUtils";
import {
  ensureRoleDocuments,
  invalidateRoleDocumentCache,
  isKnownPermission,
  isSelfLockPermission,
  isSuperAdminCriticalPermission,
  parseRole,
  roleHasAllPermissions,
  updateRolePermissionsBulk
} from "@/lib/rbacAdmin";
import { verifyStrictBearerToken } from "@/lib/firebaseAdmin";

const VIEW_PERMISSIONS: Permission[] = ["users.view", "roles.view", "permissions.view"];
const EDIT_PERMISSIONS: Permission[] = ["roles.edit", "permissions.edit"];

// GET /api/admin/roles — editable RBAC role documents for the Users & Roles matrix.
export async function GET(req: Request) {
  const token = await requireAllPermissions(req, VIEW_PERMISSIONS);
  if (!token) return json({ ok: false, error: "Missing or insufficient permissions." }, { status: 403 });

  const roles = await ensureRoleDocuments(token.uid);
  return json({ ok: true, roles });
}

// PATCH /api/admin/roles — toggle one permission (or a batch for one role).
// SECURITY: Requires roles.edit + permissions.edit (or super_admin).
// Non-super_admin actors cannot modify super_admin or settings_manager, nor
// can any non-super_admin modify their own role to escalate or lock out.
export async function PATCH(req: Request) {
  const decoded = await verifyStrictBearerToken(req);
  if (!decoded) return json({ ok: false, error: "Missing or insufficient permissions." }, { status: 403 });

  const actorRole = await resolveRole(decoded);
  const canEdit = actorRole === "super_admin" || await roleHasAllPermissions(actorRole, EDIT_PERMISSIONS);
  if (!canEdit) {
    return json({ ok: false, error: "You do not have permission to modify the permission matrix." }, { status: 403 });
  }

  try {
    const body = await req.json();
    const role = parseRole(body?.role);
    if (!role) return json({ ok: false, error: "Invalid role." }, { status: 400 });

    if (actorRole !== "super_admin" && (role === "super_admin" || role === "settings_manager" || role === actorRole)) {
      return json({ ok: false, error: "Only Super Admin can edit Super Admin, Settings Manager, or your own role." }, { status: 403 });
    }

    const rawUpdates: Array<{ permission: string; allowed: boolean }> = Array.isArray(body?.updates)
      ? body.updates.map((u: { permission?: unknown; allowed?: unknown }) => ({
          permission: String(u?.permission ?? "").trim(),
          allowed: Boolean(u?.allowed)
        }))
      : [{
          permission: String(body?.permission ?? "").trim(),
          allowed: Boolean(body?.allowed)
        }];

    if (rawUpdates.length === 0) {
      return json({ ok: false, error: "At least one permission update is required." }, { status: 400 });
    }

    for (const item of rawUpdates) {
      if (!isKnownPermission(item.permission)) {
        return json({ ok: false, error: `Invalid permission: ${item.permission}` }, { status: 400 });
      }
      if (role === "super_admin" && !item.allowed && isSuperAdminCriticalPermission(item.permission)) {
        return json({ ok: false, error: "Super Admin critical permissions cannot be removed." }, { status: 400 });
      }
      if (actorRole === role && !item.allowed && isSelfLockPermission(item.permission)) {
        return json({ ok: false, error: "You cannot remove your own permission to manage roles." }, { status: 400 });
      }
    }

    const result = await updateRolePermissionsBulk({
      role,
      updates: rawUpdates,
      changedBy: decoded.uid,
      changedByName: String(decoded.name || decoded.email || decoded.uid)
    });
    invalidateRoleDocumentCache(role);

    return json({
      ok: true,
      role: {
        slug: result.role,
        label: ROLE_LABELS[result.role],
        permissions: result.permissions
      },
      protectedPermissions: {
        superAdmin: SUPER_ADMIN_CRITICAL_PERMISSIONS,
        selfLock: SELF_LOCK_PERMISSIONS
      }
    });
  } catch (error) {
    return json({ ok: false, error: error instanceof Error ? error.message : "Unable to update permission." }, { status: 400 });
  }
}
