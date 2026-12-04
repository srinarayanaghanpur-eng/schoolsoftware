import { FieldValue } from "firebase-admin/firestore";
import { isValidRole } from "@sri-narayana/shared";
import { adminAuth, adminDb } from "@/lib/firebaseAdmin";
import { requireStrictPermission, resolveRole, invalidateRoleCache, json } from "@/lib/apiUtils";
import { writeAuditLog } from "@/lib/auditLog";
import { sendSecurityAlert } from "@/lib/security/securityAlerts";
import { formatRoleLabel } from "@/lib/telegram/telegramFormatting";

// PATCH /api/admin/users/[uid]/role — assign a role (requires users.edit).
// Sets the Firebase custom claim AND the users/{uid} doc so login resolves it.
//
// SECURITY (privilege-escalation guard): only a super_admin may grant the
// super_admin or settings_manager roles. Without this check any account with
// users.edit could promote itself (or a sock-puppet account) to super_admin.
// Every actual role change is written to the audit log.
const PRIVILEGED_ROLES = new Set(["super_admin", "settings_manager"]);

export async function PATCH(req: Request, { params }: { params: { uid: string } }) {
  const token = await requireStrictPermission(req, "users.edit");
  if (!token) return json({ ok: false, error: "Admin access required" }, { status: 403 });

  try {
    const body = await req.json();
    const role = body?.role;
    if (!isValidRole(role)) {
      return json({ ok: false, error: "Invalid role" }, { status: 400 });
    }

    const actorRole = await resolveRole(token);
    if (PRIVILEGED_ROLES.has(role) && actorRole !== "super_admin") {
      return json(
        { ok: false, error: "Only a super admin can grant this role" },
        { status: 403 }
      );
    }

    const auth = adminAuth();
    const user = await auth.getUser(params.uid); // 404s if the uid doesn't exist
    const existingClaims = user.customClaims ?? {};
    const previousRole = typeof existingClaims.role === "string" ? existingClaims.role : "";

    // Role changes must never reactivate a deactivated account.
    const userRef = adminDb().collection("users").doc(params.uid);
    const userSnap = await userRef.get();
    const existingStatus = userSnap.exists
      ? (userSnap.data() as { status?: unknown })?.status
      : undefined;
    const status = existingStatus === "active" || existingStatus === "inactive" ? existingStatus : "active";

    await auth.setCustomUserClaims(params.uid, { ...existingClaims, role, status });

    await userRef.set({ uid: params.uid, role, status, updatedAt: FieldValue.serverTimestamp() }, { merge: true });

    await auth.revokeRefreshTokens(params.uid);
    invalidateRoleCache(params.uid);

    if (previousRole !== role) {
      await writeAuditLog({
        action: "user.role_changed",
        entityType: "user",
        entityId: params.uid,
        actorId: token.uid,
        actorRole: actorRole ?? "unknown",
        oldValues: previousRole ? { role: previousRole } : undefined,
        newValues: { role }
      });
      const targetData = (userSnap.exists ? userSnap.data() : {}) as Record<string, unknown>;
      const targetLabel =
        String(targetData.displayName || user.displayName || targetData.employeeId || "").trim() ||
        "Staff account";
      await sendSecurityAlert({
        event: "security.role_changed",
        severity: PRIVILEGED_ROLES.has(role) || role === "admin" ? "critical" : "high",
        actorId: token.uid,
        actorName: typeof token.name === "string" ? token.name : undefined,
        actorRole: actorRole ?? "unknown",
        entityType: "user",
        entityId: params.uid,
        req,
        summary: `Changed ${targetLabel}'s role from ${formatRoleLabel(previousRole) || "None"} to ${formatRoleLabel(role)}.`
      });
    }

    return json({ ok: true, uid: params.uid, role });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to assign role";
    const status = message.includes("no user record") ? 404 : 400;
    return json({ ok: false, error: message }, { status });
  }
}
