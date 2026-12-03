import type { DecodedIdToken } from "firebase-admin/auth";
import { getAppCheck } from "firebase-admin/app-check";
import { getAdminApp } from "../firebaseAdmin";

const DEFAULT_MFA_ROLES = new Set(["super_admin", "admin", "accountant", "principal"]);

export function getMfaRequiredRoles(): Set<string> {
  const configured = process.env.MFA_REQUIRED_ROLES?.trim();
  if (!configured) return DEFAULT_MFA_ROLES;
  return new Set(
    configured
      .split(",")
      .map((r) => r.trim())
      .filter(Boolean)
  );
}

export function isMfaEnforcementEnabled(): boolean {
  return process.env.ENFORCE_ADMIN_MFA === "true";
}

export function hasSecondFactorAuth(decodedToken: Pick<DecodedIdToken, "firebase">): boolean {
  const factor = decodedToken.firebase?.sign_in_second_factor;
  return typeof factor === "string" && factor.trim().length > 0;
}

export function satisfiesMfaPolicy(
  decodedToken: Pick<DecodedIdToken, "firebase">,
  role: string | undefined
): boolean {
  if (!isMfaEnforcementEnabled()) return true;
  if (!role || !getMfaRequiredRoles().has(role)) return true;
  return hasSecondFactorAuth(decodedToken);
}

export async function verifyAppCheckRequest(
  req: Request,
  options: { enforce?: boolean } = {}
): Promise<{ ok: true; appId?: string } | { ok: false; status: 401; error: string }> {
  const enforce = options.enforce ?? process.env.ENFORCE_APP_CHECK === "true";
  const token = req.headers.get("x-firebase-appcheck")?.trim() || "";

  if (!token) {
    if (enforce) {
      return { ok: false, status: 401, error: "App Check verification required" };
    }
    return { ok: true };
  }

  try {
    const verified = await getAppCheck(getAdminApp()).verifyToken(token);
    return { ok: true, appId: verified.appId };
  } catch {
    if (enforce) {
      return { ok: false, status: 401, error: "Invalid App Check token" };
    }
    return { ok: true };
  }
}
