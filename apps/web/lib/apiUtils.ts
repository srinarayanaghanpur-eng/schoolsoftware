import type { DecodedIdToken } from "firebase-admin/auth";
import type { DocumentSnapshot } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { isValidRole, type Permission, type Role } from "@sri-narayana/shared";
import { adminDb, verifyBearerToken, verifyStrictBearerToken } from "./firebaseAdmin";
import { roleHasAllPermissions, roleHasAnyPermission, roleHasPermission } from "./rbacAdmin";
import { recordRequestActivity } from "./activityLog";
import { satisfiesMfaPolicy } from "./security/appCheckAndMfa";

/**
 * Effective role for a request. Prefers the Firestore `users/{uid}` assignment
 * and falls back to the token's custom claim when the document role is missing
 * or temporarily unavailable. This keeps API access in sync with the role the
 * admin manages in the database, even if a user's custom claim is stale. The
 * resolved role is patched back onto the token so existing `decodedToken.role`
 * reads keep working.
 */
export async function resolveRole(decodedToken: DecodedIdToken): Promise<Role | undefined> {
  const claimRole = decodedToken.role;
  const fallbackRole = isValidRole(claimRole) ? claimRole : undefined;
  // Short TTL cache: every authenticated API call otherwise costs a users/{uid}
  // doc read. 60s keeps admin role edits effective within a minute.
  const cached = readCachedRole(decodedToken.uid);
  if (cached) {
    if (!cached.active) return undefined;
    if (cached.role !== undefined) {
      (decodedToken as { role?: string }).role = cached.role;
      return cached.role;
    }
  }
  try {
    const snapshot = await adminDb().collection("users").doc(decodedToken.uid).get();
    const data = snapshot.exists ? (snapshot.data() as { role?: unknown; status?: unknown }) : undefined;
    // Deactivated accounts lose API access immediately (the client login gate
    // also blocks them). Cache the inactive state so each request is not a read.
    if (data && typeof data.status === "string" && data.status !== "active") {
      cacheRole(decodedToken.uid, undefined, false);
      return undefined;
    }
    const docRole = data?.role;
    if (isValidRole(docRole)) {
      (decodedToken as { role?: string }).role = docRole;
      cacheRole(decodedToken.uid, docRole, true);
      return docRole;
    }
    cacheRole(decodedToken.uid, undefined, true);
  } catch {
    // Firestore unavailable — fall back to the refreshed token claim.
  }
  if (fallbackRole) {
    (decodedToken as { role?: string }).role = fallbackRole;
  }
  return fallbackRole;
}

// uid → cached role + active flag. Module-level memory only: each server
// instance holds its own small map; entries die in 60s.
const ROLE_CACHE_TTL_MS = 60_000;
const roleCache = new Map<string, { role: Role | undefined; active: boolean; expiresAt: number }>();

function readCachedRole(uid: string): { role: Role | undefined; active: boolean } | null {
  const entry = roleCache.get(uid);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    roleCache.delete(uid);
    return null;
  }
  return entry;
}

function cacheRole(uid: string, role: Role | undefined, active: boolean): void {
  if (roleCache.size > 2000) roleCache.clear();
  roleCache.set(uid, { role, active, expiresAt: Date.now() + ROLE_CACHE_TTL_MS });
}

/** Clears the in-memory role cache (tests, or after an admin edits roles). */
export function invalidateRoleCache(uid?: string): void {
  if (uid) roleCache.delete(uid);
  else roleCache.clear();
}

export async function requireAdmin(req: Request): Promise<DecodedIdToken | null> {
  const decodedToken = await verifyBearerToken(req);
  if (!decodedToken) return null;
  const role = await resolveRole(decodedToken);
  if (role !== "super_admin" && role !== "admin" && role !== "settings_manager") return null;
  await recordRequestActivity(req, decodedToken, role);
  return decodedToken;
}

/** Like requireAdmin, but also admits the principal — for endpoints where the
 * principal legitimately reviews staff records (attendance lists, leave
 * request review) yet has no admin role. */
export async function requireAdminOrPrincipal(req: Request): Promise<DecodedIdToken | null> {
  const decodedToken = await verifyBearerToken(req);
  if (!decodedToken) return null;
  const role = await resolveRole(decodedToken);
  if (role !== "super_admin" && role !== "admin" && role !== "settings_manager" && role !== "principal") return null;
  await recordRequestActivity(req, decodedToken, role);
  return decodedToken;
}

/** Allow the request only for super_admin (used for hard deletes of records). */
export async function requireSuperAdmin(req: Request): Promise<DecodedIdToken | null> {
  const decodedToken = await verifyBearerToken(req);
  if (!decodedToken) return null;
  const role = await resolveRole(decodedToken);
  if (role !== "super_admin") return null;
  await recordRequestActivity(req, decodedToken, role);
  return decodedToken;
}

/** Returns decoded token or null if auth is missing/expired. Caller should return 401. */
export async function requireAuthenticated(req: Request): Promise<DecodedIdToken | null> {
  return verifyBearerToken(req);
}

export async function requireTeacher(req: Request): Promise<DecodedIdToken | null> {
  const decodedToken = await verifyBearerToken(req);
  if (!decodedToken) return null;
  const role = await resolveRole(decodedToken);
  if (role !== "teacher") {
    return null;
  }
  await recordRequestActivity(req, decodedToken, role);
  return decodedToken;
}

/** Allow the request only for an active account whose role resolves to driver. */
export async function requireDriver(
  req: Request,
  options: { recordActivity?: boolean } = {}
): Promise<DecodedIdToken | null> {
  const decodedToken = await verifyBearerToken(req);
  if (!decodedToken) return null;
  const role = await resolveRole(decodedToken);
  if (role !== "driver") return null;
  if (options.recordActivity !== false) {
    await recordRequestActivity(req, decodedToken, role);
  }
  return decodedToken;
}

/** Allow the request only if the signed-in user's role is in `roles`. */
export async function requireRole(req: Request, roles: Role[]): Promise<DecodedIdToken | null> {
  const decodedToken = await verifyBearerToken(req);
  if (!decodedToken) return null;
  const role = await resolveRole(decodedToken);
  // super_admin has all permissions, so it is always allowed regardless of `roles`.
  if (!role || (role !== "super_admin" && !roles.includes(role))) {
    return null;
  }
  await recordRequestActivity(req, decodedToken, role);
  return decodedToken;
}

/** Allow the request only if the signed-in user's role grants `permission`. */
export async function requirePermission(req: Request, permission: Permission): Promise<DecodedIdToken | null> {
  const decodedToken = await verifyBearerToken(req);
  if (!decodedToken) return null;
  const role = await resolveRole(decodedToken);
  if (!await roleHasPermission(role, permission)) {
    return null;
  }
  await recordRequestActivity(req, decodedToken, role);
  return decodedToken;
}

/**
 * Strict permission gate: always checks token revocation (`checkRevoked: true`)
 * even for GET requests (e.g. backups/exports) and optionally enforces recent
 * step-up re-authentication via `maxAuthAgeSeconds` or `STEP_UP_AUTH_MAX_AGE_SECONDS`.
 */
export async function requireStrictPermission(
  req: Request,
  permission: Permission,
  options: { maxAuthAgeSeconds?: number } = {}
): Promise<DecodedIdToken | null> {
  const decodedToken = await verifyStrictBearerToken(req, options.maxAuthAgeSeconds);
  if (!decodedToken) return null;
  const role = await resolveRole(decodedToken);
  if (!satisfiesMfaPolicy(decodedToken, role)) {
    return null;
  }
  if (!await roleHasPermission(role, permission)) {
    return null;
  }
  await recordRequestActivity(req, decodedToken, role);
  return decodedToken;
}

export async function requireStrictAdmin(
  req: Request,
  options: { maxAuthAgeSeconds?: number } = {}
): Promise<DecodedIdToken | null> {
  const decodedToken = await verifyStrictBearerToken(req, options.maxAuthAgeSeconds);
  if (!decodedToken) return null;
  const role = await resolveRole(decodedToken);
  if (!satisfiesMfaPolicy(decodedToken, role)) {
    return null;
  }
  if (role !== "super_admin" && role !== "admin" && role !== "settings_manager") return null;
  await recordRequestActivity(req, decodedToken, role);
  return decodedToken;
}

export async function requireStrictSuperAdmin(
  req: Request,
  options: { maxAuthAgeSeconds?: number } = {}
): Promise<DecodedIdToken | null> {
  const decodedToken = await verifyStrictBearerToken(req, options.maxAuthAgeSeconds);
  if (!decodedToken) return null;
  const role = await resolveRole(decodedToken);
  if (!satisfiesMfaPolicy(decodedToken, role)) {
    return null;
  }
  if (role !== "super_admin") return null;
  await recordRequestActivity(req, decodedToken, role);
  return decodedToken;
}

/**
 * Same as requirePermission but returns a descriptive error message instead of null.
 * Makes it easier to show the missing permission in the API response.
 */
export async function checkPermissionWithMessage(req: Request, permission: Permission, decodedToken?: DecodedIdToken | null): Promise<{ ok: true; token: DecodedIdToken } | { ok: false; error: string; status: 401 | 403 }> {
  if (!decodedToken) {
    decodedToken = await verifyBearerToken(req);
  }
  if (!decodedToken) {
    return { ok: false, error: "Authentication required. Please sign in.", status: 401 };
  }
  const role = await resolveRole(decodedToken);
  if (!role || !await roleHasPermission(role, permission)) {
    return { ok: false, error: `Access denied. Missing permission: ${permission}. Ask super admin to enable this permission for your role.`, status: 403 };
  }
  await recordRequestActivity(req, decodedToken, role);
  return { ok: true, token: decodedToken };
}

/** Allow the request only if the signed-in user's role grants every permission. */
export async function requireAllPermissions(req: Request, permissions: readonly Permission[]): Promise<DecodedIdToken | null> {
  const decodedToken = await verifyBearerToken(req);
  if (!decodedToken) return null;
  const role = await resolveRole(decodedToken);
  if (!await roleHasAllPermissions(role, permissions)) return null;
  await recordRequestActivity(req, decodedToken, role);
  return decodedToken;
}

/** Allow the request if the signed-in user's role grants at least one permission. */
export async function requireAnyPermission(req: Request, permissions: readonly Permission[]): Promise<DecodedIdToken | null> {
  const decodedToken = await verifyBearerToken(req);
  if (!decodedToken) return null;
  const role = await resolveRole(decodedToken);
  if (!await roleHasAnyPermission(role, permissions)) return null;
  await recordRequestActivity(req, decodedToken, role);
  return decodedToken;
}

/**
 * Turn any thrown value into a human-readable message.
 *
 * Zod validation errors are `Error`s whose `.message` is a raw JSON array of
 * issues (e.g. `[{"code":"too_small",...}]`). Surfacing that to users dumps
 * unreadable JSON on screen, so we detect Zod errors (duck-typed via `issues`,
 * to survive multiple zod copies across the monorepo) and return the first
 * issue's friendly message instead — "Password must be at least 8 characters".
 */
export function errorMessage(error: unknown, fallback = "Something went wrong"): string {
  if (error && typeof error === "object" && "issues" in error) {
    const issues = (error as { issues?: Array<{ message?: string }> }).issues;
    if (Array.isArray(issues) && issues.length > 0 && issues[0]?.message) {
      return issues[0].message;
    }
  }
  return error instanceof Error && error.message ? error.message : fallback;
}

function normalizeFirestoreValue(value: unknown): unknown {
  if (!value || typeof value !== "object") return value;
  if ("toDate" in value && typeof value.toDate === "function") {
    return (value.toDate() as Date).toISOString();
  }
  if (Array.isArray(value)) return value.map(normalizeFirestoreValue);
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, normalizeFirestoreValue(item)])
  );
}

export function serializeDoc<T extends Record<string, unknown>>(doc: DocumentSnapshot): T & { id: string } {
  return {
    id: doc.id,
    ...(normalizeFirestoreValue(doc.data()) as T)
  };
}

/**
 * Performance monitoring utility for API endpoints
 * Logs timing information for database operations, API calls, and overall request time
 * Usage: const timer = startTimer(); ... const elapsed = timer(); console.log(`Operation took ${elapsed}ms`);
 */
export function startTimer(): () => number {
  const start = process.hrtime.bigint();
  return () => {
    const end = process.hrtime.bigint();
    return Number((end - start) / BigInt(1_000_000)); // Convert to milliseconds
  };
}

/**
 * Wrap a NextResponse with Cache-Control: no-store so Vercel/CDN/browser
 * never caches admin API responses. Usage:
 *
 *   return json({ ok: true, data });   // instead of NextResponse.json
 *
 * Applies no-store across all existing cache directives.
 */
export function json<T>(body: T, init?: ResponseInit): NextResponse {
  return new NextResponse(JSON.stringify(body), {
    status: init?.status ?? 200,
    headers: {
      ...init?.headers,
      "content-type": "application/json",
      "cache-control": "no-store, max-age=0, must-revalidate"
    }
  }) as NextResponse;
}

/**
 * Reject oversized request bodies with 413 BEFORE parsing. App Router route
 * handlers have no built-in body-size limit, and several endpoints accept
 * base64 data URLs (student photos/documents) — without a cap a single
 * request can balloon server memory (and later the Firestore doc).
 *
 * Usage:
 *   const tooBig = enforceBodyLimit(req, 10 * 1024 * 1024);
 *   if (tooBig) return tooBig;
 *
 * Checks Content-Length (present on all JSON fetch bodies). Requests without
 * the header pass through — the app does not stream uploads.
 */
export function enforceBodyLimit(req: Request, maxBytes: number): NextResponse | null {
  const raw = req.headers.get("content-length");
  if (!raw) return null;
  const length = Number(raw);
  if (!Number.isFinite(length) || length <= maxBytes) return null;
  return json(
    { success: false, error: `Payload too large (max ${Math.floor(maxBytes / (1024 * 1024))} MB)` },
    { status: 413 }
  );
}

/**
 * Wrap an API response with performance metrics
 * Automatically measures total request time and logs slow endpoints
 */
export async function withPerformanceTracking<T extends Record<string, any>>(
  operationName: string,
  handler: () => Promise<T>
): Promise<T & { _metrics?: { operationMs: number; totalMs: number } }> {
  const totalTimer = startTimer();
  const timer = startTimer();
  const result = await handler();
  const operationMs = timer();
  const totalMs = totalTimer();
  
  // Log to console if slow (> 500ms)
  if (totalMs > 500) {
    console.warn(`[PERF] ${operationName} took ${totalMs}ms (operation: ${operationMs}ms)`);
  } else if (totalMs > 100) {
    console.log(`[PERF] ${operationName} took ${totalMs}ms`);
  }
  
  return result;
}
