import { adminAuth, adminDb } from "@/lib/firebaseAdmin";
import { errorMessage, invalidateRoleCache, json, requireStrictPermission } from "@/lib/apiUtils";
import { writeAuditLog } from "@/lib/auditLog";
import { sendSecurityAlert } from "@/lib/security/securityAlerts";
import { formatRoleLabel } from "@/lib/telegram/telegramFormatting";

export const dynamic = "force-dynamic";

/**
 * DELETE /api/admin/users/[uid]
 * Permanently deletes a user account from Firebase Auth and Firestore `users/{uid}`.
 * Requires `users.delete` permission; non-super_admin cannot delete super_admin accounts,
 * and callers can never delete their own account.
 */
export async function DELETE(req: Request, { params }: { params: { uid: string } }) {
  const token = await requireStrictPermission(req, "users.delete");
  if (!token) return json({ ok: false, error: "Permission denied: users.delete required" }, { status: 403 });

  const targetUid = params.uid;
  if (!targetUid) {
    return json({ ok: false, error: "User ID is required" }, { status: 400 });
  }
  if (targetUid === token.uid) {
    return json({ ok: false, error: "You cannot delete your own account." }, { status: 400 });
  }

  try {
    const userRef = adminDb().collection("users").doc(targetUid);
    const snapshot = await userRef.get();
    if (!snapshot.exists) {
      return json({ ok: false, error: "User record not found" }, { status: 404 });
    }

    const existing = snapshot.data() as Record<string, unknown>;
    const targetRole = String(existing.role || "");
    const actorRole = String(token.role || "");
    if (targetRole === "super_admin" && actorRole !== "super_admin") {
      return json({ ok: false, error: "Only Super Admin can delete another Super Admin account." }, { status: 403 });
    }

    await userRef.delete();
    invalidateRoleCache(targetUid);

    try {
      await adminAuth().revokeRefreshTokens(targetUid);
      await adminAuth().deleteUser(targetUid);
    } catch (authError) {
      const code = (authError as { code?: string })?.code;
      if (code !== "auth/user-not-found") throw authError;
    }

    await writeAuditLog({
      action: "user.deleted",
      entityType: "user",
      entityId: targetUid,
      actorId: token.uid,
      actorRole: actorRole || "unknown",
      oldValues: {
        displayName: existing.displayName ?? "",
        email: existing.email ?? existing.internalEmail ?? "",
        role: targetRole
      }
    });
    const targetLabel =
      String(existing.displayName || existing.employeeId || existing.email || "").trim() ||
      "User account";
    await sendSecurityAlert({
      event: "security.user_deleted",
      severity: "high",
      actorId: token.uid,
      actorName: typeof token.name === "string" ? token.name : undefined,
      actorRole: actorRole || "unknown",
      entityType: "user",
      entityId: targetUid,
      req,
      summary: `${targetLabel} (${formatRoleLabel(targetRole) || "Staff"}) account was permanently deleted.`
    });

    return json({ ok: true, uid: targetUid });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Unable to delete user account") }, { status: 500 });
  }
}
