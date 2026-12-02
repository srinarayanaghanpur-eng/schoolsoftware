"use client";

import { doc, getDoc } from "firebase/firestore";
import type { User } from "firebase/auth";
import {
  ALL,
  ALL_KNOWN_PERMISSIONS,
  isValidRole,
  type Permission,
  type Role
} from "@sri-narayana/shared";
import { db, isFirebaseConfigured } from "@sri-narayana/shared/firebase/client";
import { refreshClaims } from "@/lib/authClaims";

export type AuthProfile = {
  uid: string;
  name: string;
  email?: string;
  role: Role;
};

export type ResolvedAuthSession = {
  profile: AuthProfile;
  role: Role;
  permissions?: Permission[];
};

export class AuthSessionError extends Error {
  code: "not-configured" | "profile-missing" | "role-missing" | "inactive" | "profile-check-failed";

  constructor(code: AuthSessionError["code"], message: string) {
    super(message);
    this.name = "AuthSessionError";
    this.code = code;
  }
}

export function destinationForRole(role: Role): string {
  if (role === "teacher") return "/teacher";
  if (role === "parent") return "/portal";
  if (role === "accountant") return "/admin/finance";
  if (role === "settings_manager") return "/admin/settings";
  if (role === "driver") return "/use-mobile-app";
  return "/admin/dashboard";
}

const ROLE_PERMISSIONS_CLIENT_TTL_MS = 60_000;
const clientRolePermsCache = new Map<Role, { permissions: Permission[] | undefined; expiresAt: number }>();

export function invalidateClientRolePermissionsCache(role?: Role): void {
  if (role) clientRolePermsCache.delete(role);
  else clientRolePermsCache.clear();
}

export async function loadPermissionsForRole(role: Role, bypassCache = false): Promise<Permission[] | undefined> {
  const cached = !bypassCache ? clientRolePermsCache.get(role) : undefined;
  if (cached && cached.expiresAt > Date.now()) {
    return cached.permissions;
  }
  try {
    const snapshot = await getDoc(doc(db, "roles", role));
    if (!snapshot.exists()) {
      clientRolePermsCache.set(role, { permissions: undefined, expiresAt: Date.now() + ROLE_PERMISSIONS_CLIENT_TTL_MS });
      return undefined;
    }
    const data = snapshot.data() as { permissions?: unknown };
    const raw = Array.isArray(data.permissions) ? data.permissions.filter((item): item is string => typeof item === "string") : [];
    const resolved = raw.includes(ALL) ? [...ALL_KNOWN_PERMISSIONS] : raw;
    clientRolePermsCache.set(role, { permissions: resolved, expiresAt: Date.now() + ROLE_PERMISSIONS_CLIENT_TTL_MS });
    return resolved;
  } catch {
    return undefined;
  }
}

export async function resolveAuthSessionUser(user: User, options: { forceRefresh?: boolean } = {}): Promise<ResolvedAuthSession> {
  if (!isFirebaseConfigured) {
    throw new AuthSessionError("not-configured", "Firebase is not configured yet. Add Firebase environment values to enable login.");
  }

  let data: { displayName?: unknown; name?: unknown; role?: unknown; status?: unknown } | undefined;
  let claims: Record<string, unknown> | undefined;

  try {
    // Run cached claim read and Firestore user profile lookup in parallel instead of a serial waterfall.
    const [resolvedClaims, snapshot] = await Promise.all([
      refreshClaims(user, Boolean(options.forceRefresh)),
      getDoc(doc(db, "users", user.uid))
    ]);
    claims = resolvedClaims;
    if (!snapshot.exists()) {
      throw new AuthSessionError("profile-missing", "Your login profile is missing. Please contact admin.");
    }
    data = snapshot.data() as { displayName?: unknown; name?: unknown; role?: unknown; status?: unknown };
  } catch (error) {
    if (error instanceof AuthSessionError) throw error;
    throw new AuthSessionError("profile-check-failed", "Unable to verify your login profile. Please try again.");
  }

  const role = isValidRole(data.role) ? data.role : isValidRole(claims?.role) ? claims.role : undefined;
  if (!role) {
    throw new AuthSessionError("role-missing", "Your login role is missing. Please contact admin.");
  }

  if (typeof data.status === "string" && data.status !== "active") {
    throw new AuthSessionError("inactive", "Your login is inactive. Please contact admin.");
  }

  const displayName = typeof data.displayName === "string" && data.displayName.trim()
    ? data.displayName.trim()
    : typeof data.name === "string" && data.name.trim()
      ? data.name.trim()
      : user.displayName?.trim() || user.email || "User";

  const permissions = await loadPermissionsForRole(role, Boolean(options.forceRefresh));

  return {
    profile: {
      uid: user.uid,
      name: displayName,
      email: user.email ?? undefined,
      role
    },
    role,
    permissions
  };
}
