import "server-only";

type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

type CacheStore = Map<string, CacheEntry<unknown>>;

const MAX_ENTRIES_PER_NAMESPACE = 250;
const stores = new Map<string, CacheStore>();
const inFlight = new Map<string, Promise<unknown>>();

function storeFor(namespace: string): CacheStore {
  let store = stores.get(namespace);
  if (!store) {
    store = new Map();
    stores.set(namespace, store);
  }
  return store;
}

function evictIfNeeded(store: CacheStore): void {
  if (store.size <= MAX_ENTRIES_PER_NAMESPACE) return;
  const now = Date.now();
  for (const [key, entry] of store) {
    if (entry.expiresAt <= now) store.delete(key);
  }
  while (store.size > MAX_ENTRIES_PER_NAMESPACE) {
    const oldest = store.keys().next().value;
    if (oldest === undefined) break;
    store.delete(oldest);
  }
}

/** Read a value from the per-instance TTL cache. Expired entries are removed. */
export function getCached<T>(namespace: string, key: string): T | null {
  const store = stores.get(namespace);
  if (!store) return null;
  const entry = store.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    store.delete(key);
    return null;
  }
  return entry.value as T;
}

/** Write a value to the per-instance TTL cache. */
export function setCached<T>(namespace: string, key: string, value: T, ttlMs: number): void {
  const store = storeFor(namespace);
  store.set(key, { value, expiresAt: Date.now() + Math.max(1_000, ttlMs) });
  evictIfNeeded(store);
}

/**
 * Return a cached value or run the loader once. Concurrent misses for the same
 * key share one loader promise so a burst of requests cannot fan out into
 * duplicate Firestore reads.
 */
export async function cached<T>(
  namespace: string,
  key: string,
  ttlMs: number,
  loader: () => Promise<T>
): Promise<T> {
  const hit = getCached<T>(namespace, key);
  if (hit !== null) return hit;

  const flightKey = `${namespace}:${key}`;
  const existing = inFlight.get(flightKey);
  if (existing) return existing as Promise<T>;

  const promise = loader()
    .then((value) => {
      setCached(namespace, key, value, ttlMs);
      return value;
    })
    .finally(() => {
      inFlight.delete(flightKey);
    });

  inFlight.set(flightKey, promise);
  return promise;
}

/** Drop one key (`key` provided) or every entry in a namespace. */
export function invalidateServerCache(namespace: string, key?: string): void {
  if (key !== undefined) {
    stores.get(namespace)?.delete(key);
    inFlight.delete(`${namespace}:${key}`);
    return;
  }
  stores.delete(namespace);
  for (const flightKey of inFlight.keys()) {
    if (flightKey.startsWith(`${namespace}:`)) inFlight.delete(flightKey);
  }
}
