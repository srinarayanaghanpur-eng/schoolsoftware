"use client";

import { auth } from "@sri-narayana/shared/firebase/client";
import { isDesktopApp } from "@/lib/desktopBridge";

export class AdminApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "AdminApiError";
    this.status = status;
  }
}

// ---------------------------------------------------------------------------
// Client-side request layer with:
//  - in-flight dedupe (two components asking for the same GET share one call)
//  - short-TTL memory cache (SWR-style; avoids refetch on every navigation)
//  - localStorage stale fallback (quota/network failure shows last good data
//    instead of a blank screen) — GET only, never for mutations
//  - automatic cache invalidation after any mutation (POST/PUT/PATCH/DELETE)
//
// Safety rules:
//  - Cache keys are scoped to the signed-in user's uid → no cross-account
//    data leaks on shared devices.
//  - Stale fallback is used ONLY for network failure (status 0), 429 quota,
//    and 5xx. 401/403 always propagate so auth problems are never masked by
//    old private data.
//  - Signing out (uid change) makes previous keys unreachable, and
//    clearAdminApiCacheForSignOut() wipes persisted copies.
// ---------------------------------------------------------------------------

const FRESH_TTL_MS = 120_000; // 2 min — serve from memory without hitting the network
const STALE_TTL_MS = 24 * 60 * 60 * 1000; // localStorage fallback lifetime
const LS_PREFIX = "snapi:"; // localStorage key prefix
const MAX_LS_ENTRY_BYTES = 200_000; // don't persist huge payloads

type CacheEntry = { data: unknown; at: number };

const memoryCache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<unknown>>();

/**
 * Network status events for the app-wide banner (see OfflineBanner in
 * AppShell). Detail types:
 *  - "stale-served": a GET failed but cached data was shown
 *  - "request-failed": a GET failed with nothing cached to fall back on
 *  - "ok": a request succeeded (clears failure banners)
 */
export const API_STATUS_EVENT = "snapi:status";

function emitStatus(type: "stale-served" | "request-failed" | "ok", path?: string, status?: number) {
  try {
    if (type !== "ok" && path) {
      // Leave a trail so the failing endpoint is easy to identify from the
      // browser console when the banner appears.
      console.warn(`[adminApi] ${type}: ${path}${status !== undefined ? ` (HTTP ${status})` : ""}`);
    }
    window.dispatchEvent(new CustomEvent(API_STATUS_EVENT, { detail: { type, path, status } }));
  } catch {
    // SSR or very old browser — banner just won't update
  }
}

function now() {
  return Date.now();
}

function getActiveTenantScope(): { schoolId: string; branchId: string } {
  if (typeof window === "undefined") return { schoolId: "", branchId: "" };
  try {
    return {
      schoolId: window.localStorage.getItem("narayanaos.activeSchoolId") || "",
      branchId: window.localStorage.getItem("narayanaos.activeBranchId") || ""
    };
  } catch {
    return { schoolId: "", branchId: "" };
  }
}

function tenantHeaders(): Record<string, string> {
  const { schoolId, branchId } = getActiveTenantScope();
  const headers: Record<string, string> = {};
  if (schoolId) headers["x-erp-school-id"] = schoolId;
  if (branchId) headers["x-erp-branch-id"] = branchId;
  return headers;
}

/** Cache key scoped to the current user and active campus/branch so accounts/branches never bleed. */
function cacheKey(path: string): string {
  const uid = auth.currentUser?.uid ?? "anon";
  const { schoolId, branchId } = getActiveTenantScope();
  return `${uid}|${schoolId}|${branchId}|${path}`;
}

function readStale(key: string): unknown | null {
  try {
    const raw = window.localStorage.getItem(LS_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry;
    if (!parsed || now() - parsed.at > STALE_TTL_MS) {
      window.localStorage.removeItem(LS_PREFIX + key);
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

function writeStale(key: string, data: unknown) {
  try {
    const raw = JSON.stringify({ data, at: now() } satisfies CacheEntry);
    if (raw.length <= MAX_LS_ENTRY_BYTES) {
      window.localStorage.setItem(LS_PREFIX + key, raw);
    }
  } catch {
    // storage full/blocked — fallback simply unavailable
  }
}

/**
 * Drop cached GET responses (memory + localStorage) for the current user.
 * Called automatically after every mutation. `pathPrefix` narrows the wipe.
 */
export function invalidateAdminApiCache(pathPrefix?: string) {
  const uid = auth.currentUser?.uid ?? "anon";
  const keyPrefix = pathPrefix ? `${uid}|${pathPrefix}` : `${uid}|`;
  for (const key of Array.from(memoryCache.keys())) {
    if (key.startsWith(keyPrefix)) memoryCache.delete(key);
  }
  try {
    for (let i = window.localStorage.length - 1; i >= 0; i--) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(LS_PREFIX + keyPrefix)) window.localStorage.removeItem(k);
    }
  } catch {
    // ignore storage errors
  }
}

/** Wipe ALL cached API data for every user. Call on sign-out. */
export function clearAdminApiCacheForSignOut() {
  memoryCache.clear();
  inflight.clear();
  try {
    for (let i = window.localStorage.length - 1; i >= 0; i--) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(LS_PREFIX)) window.localStorage.removeItem(k);
    }
  } catch {
    // ignore storage errors
  }
}

/**
 * True when the failure is retryable and stale data is an acceptable
 * substitute. Auth errors (401/403) and client errors (4xx) always propagate.
 */
function isFallbackWorthy(status: number) {
  return status === 0 || status === 429 || status >= 500;
}

async function rawRequest<T>(path: string, init?: RequestInit, forceRefresh = false): Promise<T> {
  const token = await auth.currentUser?.getIdToken(forceRefresh);
  if (!token) {
    throw new AdminApiError("Please sign in again.", 401);
  }

  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${token}`,
        ...(isDesktopApp() ? { "x-erp-desktop": "1" } : {}),
        ...tenantHeaders(),
        ...(init?.headers ?? {})
      }
    });
  } catch {
    throw new AdminApiError("You appear to be offline.", 0);
  }

  if (response.status === 401 && !forceRefresh) {
    const refreshed = await auth.currentUser?.getIdToken(true);
    if (!refreshed) {
      throw new AdminApiError("Session expired. Please sign in again.", 401);
    }
    try {
      response = await fetch(path, {
        ...init,
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${refreshed}`,
          ...(isDesktopApp() ? { "x-erp-desktop": "1" } : {}),
          ...tenantHeaders(),
          ...(init?.headers ?? {})
        }
      });
    } catch {
      throw new AdminApiError("You appear to be offline.", 0);
    }
    if (response.status === 401) {
      throw new AdminApiError("Session expired. Please sign in again.", 401);
    }
  }

  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.ok === false) {
    throw new AdminApiError(result.error ?? "Request failed", response.status);
  }

  return result as T;
}

export interface AdminApiOptions {
  /** Bypass the fresh-TTL memory cache (still dedupes concurrent calls). */
  fresh?: boolean;
  /** Override the fresh TTL for this path, in ms. */
  ttlMs?: number;
}

export async function adminApiRequest<T>(path: string, init?: RequestInit, opts?: AdminApiOptions): Promise<T> {
  const method = (init?.method ?? "GET").toUpperCase();

  // Mutations: never cached, never served stale. On success, invalidate
  // cached GETs so lists reflect the change immediately.
  if (method !== "GET") {
    const result = await rawRequest<T>(path, init);
    invalidateAdminApiCache();
    return result;
  }

  const key = cacheKey(path);
  const ttl = opts?.ttlMs ?? FRESH_TTL_MS;

  function tag(data: unknown, source: "memory" | "network" | "localStorage", age: number | null): unknown {
    if (data && typeof data === "object" && !Array.isArray(data)) {
      const obj = data as Record<string, unknown>;
      obj.__fromCache = source !== "network";
      obj.__cacheMeta = { source, ageMs: age, servedAt: now() };
    }
    return data;
  }

  // 1. Fresh memory cache — no network, no Firestore reads.
  if (!opts?.fresh) {
    const hit = memoryCache.get(key);
    if (hit && now() - hit.at < ttl) {
      emitStatus("ok");
      return tag(hit.data, "memory", now() - hit.at) as T;
    }
  }

  // 2. In-flight dedupe — concurrent identical GETs share one request.
  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;

  const promise = (async () => {
    try {
      const result = await rawRequest<T>(path, init);
      memoryCache.set(key, { data: result, at: now() });
      writeStale(key, result);
      emitStatus("ok");
      return tag(result, "network", null) as T;
    } catch (error) {
      // 3. Offline / quota / server error → serve last good copy if we have
      //    one. 401/403/404/etc. always propagate (isFallbackWorthy).
      if (error instanceof AdminApiError && isFallbackWorthy(error.status)) {
        const stale = readStale(key);
        if (stale !== null) {
          emitStatus("stale-served", path, error.status);
          return tag(stale, "localStorage", null) as T;
        }
        emitStatus("request-failed", path, error.status);
      }
      throw error;
    } finally {
      inflight.delete(key);
    }
  })();

  inflight.set(key, promise);
  return promise;
}
