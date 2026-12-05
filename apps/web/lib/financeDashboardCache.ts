// Shared in-memory response cache for /api/admin/finance/dashboard so writes
// (fee payments, bank transactions, expenses, incomes, receipt cancellations)
// immediately invalidate cached KPI totals without waiting 60s.
const CACHE_TTL_MS = 60_000;
const responseCache = new Map<string, { at: number; payload: unknown }>();

export function getCachedFinanceDashboard(key: string): unknown | null {
  const cached = responseCache.get(key);
  if (!cached) return null;
  if (Date.now() - cached.at >= CACHE_TTL_MS) {
    responseCache.delete(key);
    return null;
  }
  return cached.payload;
}

export function setCachedFinanceDashboard(key: string, payload: unknown): void {
  responseCache.set(key, { at: Date.now(), payload });
}

export function invalidateFinanceDashboardCache(): void {
  responseCache.clear();
}
