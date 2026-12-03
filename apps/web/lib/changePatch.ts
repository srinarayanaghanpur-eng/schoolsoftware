const BLOCKED_PATCH_FIELDS = new Set([
  "id",
  "uid",
  "schoolId",
  "branchId",
  "createdBy",
  "createdAt",
  "aadhaarNumber",
  "aadhaarBlindIndex",
  "totalFees",
  "paidAmount",
  "dueAmount",
  "feeStatus",
  "discountAmount",
  "concessionAmount",
  "netFee"
]);

function cleanValue(value: unknown, depth: number): string | number | boolean | null | unknown[] | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return value.slice(0, 2000);
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "boolean") return value;
  if (Array.isArray(value) && depth < 1 && value.length <= 100) {
    const items: unknown[] = [];
    for (const item of value) {
      const cleaned = cleanValue(item, depth + 1);
      if (cleaned === undefined) return undefined;
      items.push(cleaned);
    }
    return items;
  }
  return undefined;
}

export function requiresFinanceApproval(entity: string): boolean {
  return entity === "fee_structure" || entity === "expense";
}

export function canDecideChangeEntity(entity: string, hasFeesApprove: boolean): boolean {
  return !requiresFinanceApproval(entity) || hasFeesApprove;
}

export function cleanPatch(input: unknown): Record<string, string | number | boolean | null | unknown[]> {
  const patch: Record<string, string | number | boolean | null | unknown[]> = {};
  if (!input || typeof input !== "object" || Array.isArray(input)) return patch;
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(key)) continue;
    if (BLOCKED_PATCH_FIELDS.has(key)) continue;
    const cleaned = cleanValue(value, 0);
    if (cleaned === undefined) continue;
    patch[key] = cleaned as string | number | boolean | null | unknown[];
  }
  return patch;
}
