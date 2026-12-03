export type RecycleBinItemType =
  | "cancelled_payment"
  | "rejected_expense"
  | "rejected_concession"
  | "decided_approval"
  | "deleted_audit";

export type RecycleBinItem = {
  id: string;
  itemType: RecycleBinItemType;
  restorable: boolean;
  title: string;
  subtitle: string;
  amount?: number;
  actorName: string;
  timestamp: string;
  schoolId: string;
  originalReason: string;
};

export type RecycleBinSummary = {
  total: number;
  restorable: number;
  permanent: number;
  totalAmount: number;
  byType: Record<RecycleBinItemType, number>;
};

export const RESTORABLE_TYPES: readonly RecycleBinItemType[] = [
  "cancelled_payment",
  "rejected_expense",
  "rejected_concession",
  "decided_approval",
];

const SENSITIVE_RECYCLE_KEYS = new Set([
  "password",
  "passwordhash",
  "internalemail",
  "token",
  "secret",
  "biometricapisecret",
  "aadhaarnumber",
]);

const ID_KEYS: Record<RecycleBinItemType, readonly string[]> = {
  cancelled_payment: ["id", "docId", "_id", "paymentId", "receiptId"],
  rejected_expense: ["id", "docId", "_id", "expenseId"],
  rejected_concession: ["id", "docId", "_id", "concessionId"],
  decided_approval: ["id", "docId", "_id", "approvalId"],
  deleted_audit: ["id", "docId", "_id", "auditId", "logId"],
};

const TITLE_KEYS: Record<RecycleBinItemType, readonly string[]> = {
  cancelled_payment: [
    "title",
    "displayTitle",
    "paymentType",
    "feeType",
    "receiptNumber",
    "studentName",
    "name",
  ],
  rejected_expense: [
    "title",
    "displayTitle",
    "description",
    "expenseDescription",
    "category",
    "vendorName",
  ],
  rejected_concession: [
    "title",
    "displayTitle",
    "concessionType",
    "studentName",
    "name",
  ],
  decided_approval: [
    "title",
    "displayTitle",
    "entityType",
    "targetLabel",
    "entity",
    "action",
  ],
  deleted_audit: ["title", "displayTitle", "action", "entityType", "description"],
};

const DEFAULT_TITLES: Record<RecycleBinItemType, string> = {
  cancelled_payment: "Cancelled payment",
  rejected_expense: "Rejected expense",
  rejected_concession: "Rejected concession",
  decided_approval: "Decided approval",
  deleted_audit: "Deletion audit",
};

const SUBTITLE_KEYS: Record<RecycleBinItemType, readonly string[]> = {
  cancelled_payment: [
    "subtitle",
    "displaySubtitle",
    "receiptNumber",
    "studentName",
    "admissionNumber",
    "paymentMethod",
    "paymentType",
    "className",
  ],
  rejected_expense: [
    "subtitle",
    "displaySubtitle",
    "category",
    "vendorName",
    "submittedBy",
    "description",
  ],
  rejected_concession: [
    "subtitle",
    "displaySubtitle",
    "studentName",
    "className",
    "concessionType",
    "requestedByName",
  ],
  decided_approval: [
    "subtitle",
    "displaySubtitle",
    "entityId",
    "targetLabel",
    "action",
    "requestedByName",
  ],
  deleted_audit: [
    "subtitle",
    "displaySubtitle",
    "entityType",
    "entityId",
    "description",
    "reason",
  ],
};

const ACTOR_KEYS: Record<RecycleBinItemType, readonly string[]> = {
  cancelled_payment: [
    "actorName",
    "cancelledByName",
    "cancelledBy",
    "deletedBy",
    "updatedBy",
    "requestedBy",
  ],
  rejected_expense: [
    "actorName",
    "reviewedByName",
    "reviewedBy",
    "rejectedBy",
    "approvedBy",
    "actorId",
    "deletedBy",
  ],
  rejected_concession: [
    "actorName",
    "reviewedByName",
    "reviewedBy",
    "rejectedBy",
    "requestedByName",
    "requestedBy",
    "actorId",
  ],
  decided_approval: [
    "actorName",
    "decidedByName",
    "decidedBy",
    "reviewedByName",
    "reviewedBy",
    "actorId",
  ],
  deleted_audit: ["actorName", "actorId", "deletedBy", "performedBy", "requestedBy"],
};

const TIMESTAMP_KEYS: Record<RecycleBinItemType, readonly string[]> = {
  cancelled_payment: [
    "timestamp",
    "cancelledAt",
    "canceledAt",
    "updatedAt",
    "createdAt",
    "deletedAt",
    "date",
  ],
  rejected_expense: [
    "timestamp",
    "rejectedAt",
    "reviewedAt",
    "updatedAt",
    "createdAt",
    "deletedAt",
    "date",
  ],
  rejected_concession: [
    "timestamp",
    "rejectedAt",
    "reviewedAt",
    "decisionAt",
    "updatedAt",
    "createdAt",
    "date",
  ],
  decided_approval: [
    "timestamp",
    "decidedAt",
    "decisionAt",
    "reviewedAt",
    "updatedAt",
    "createdAt",
    "date",
  ],
  deleted_audit: ["timestamp", "deletedAt", "createdAt", "updatedAt", "date"],
};

const AMOUNT_KEYS: Record<RecycleBinItemType, readonly string[]> = {
  cancelled_payment: ["amount", "amountPaid", "paidAmount", "totalAmount"],
  rejected_expense: [
    "amount",
    "totalAmount",
    "expenseAmount",
    "newValues.amount",
    "oldValues.amount",
  ],
  rejected_concession: [
    "amount",
    "concessionAmount",
    "discountAmount",
    "approvedAmount",
    "requestedAmount",
  ],
  decided_approval: [
    "amount",
    "newValues.amount",
    "oldValues.amount",
    "patch.amount",
    "requestedAmount",
  ],
  deleted_audit: [
    "amount",
    "newValues.amount",
    "oldValues.amount",
    "oldValues.total",
    "newValues.total",
  ],
};

const REASON_KEYS: Record<RecycleBinItemType, readonly string[]> = {
  cancelled_payment: [
    "originalReason",
    "cancelReason",
    "cancellationReason",
    "reason",
    "note",
    "remarks",
  ],
  rejected_expense: [
    "originalReason",
    "rejectionReason",
    "reviewNote",
    "decisionReason",
    "reason",
    "note",
    "remarks",
  ],
  rejected_concession: [
    "originalReason",
    "rejectionReason",
    "reviewNote",
    "decisionReason",
    "reason",
    "note",
    "remarks",
  ],
  decided_approval: [
    "originalReason",
    "decisionReason",
    "reviewNote",
    "reason",
    "note",
    "remarks",
  ],
  deleted_audit: [
    "originalReason",
    "reason",
    "deletionReason",
    "note",
    "remarks",
    "description",
  ],
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function toText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

function toNumber(value: unknown): number | undefined {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : undefined;
  }
  if (typeof value === "string") {
    const normalized = value.trim().replace(/[,\s₹$]/g, "");
    if (!normalized) return undefined;
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function getPath(source: Record<string, unknown>, path: string): unknown {
  let current: unknown = source;
  for (const part of path.split(".")) {
    if (!isRecord(current)) return undefined;
    current = current[part];
  }
  return current;
}

function firstValue(
  source: Record<string, unknown>,
  keys: readonly string[]
): unknown {
  for (const key of keys) {
    const value = key.includes(".") ? getPath(source, key) : source[key];
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return undefined;
}

function firstText(source: Record<string, unknown>, keys: readonly string[]): string {
  return toText(firstValue(source, keys));
}

function firstNumber(
  source: Record<string, unknown>,
  keys: readonly string[]
): number | undefined {
  for (const key of keys) {
    const value = key.includes(".") ? getPath(source, key) : source[key];
    const parsed = toNumber(value);
    if (parsed !== undefined) return parsed;
  }
  return undefined;
}

function toIsoTimestamp(value: unknown): string {
  if (value == null || value === "") return "";

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return "";
    if (
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(
        trimmed
      )
    ) {
      const parsed = new Date(trimmed);
      return Number.isNaN(parsed.getTime()) ? "" : trimmed;
    }
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString();
  }

  if (typeof value === "number") {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString();
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "" : value.toISOString();
  }

  if (isRecord(value)) {
    if (typeof value.toDate === "function") {
      try {
        const parsed = (value as { toDate: () => Date }).toDate();
        if (parsed instanceof Date && !Number.isNaN(parsed.getTime())) {
          return parsed.toISOString();
        }
      } catch {
        return "";
      }
    }
    const seconds = value.seconds ?? value._seconds;
    if (typeof seconds === "number") {
      const parsed = new Date(seconds * 1000);
      return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString();
    }
    if (typeof value.timestamp === "string") {
      return toIsoTimestamp(value.timestamp);
    }
  }

  return "";
}

function firstTimestamp(
  source: Record<string, unknown>,
  keys: readonly string[]
): string {
  for (const key of keys) {
    const value = key.includes(".") ? getPath(source, key) : source[key];
    const parsed = toIsoTimestamp(value);
    if (parsed) return parsed;
  }
  return "";
}

function sanitizeNestedValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitizeNestedValue);
  if (isRecord(value)) {
    const prototype = Object.getPrototypeOf(value);
    const plain = prototype === Object.prototype || prototype === null;
    if (!plain) return value;
    const safe: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value)) {
      if (SENSITIVE_RECYCLE_KEYS.has(key.trim().toLowerCase())) continue;
      safe[key] = sanitizeNestedValue(nested);
    }
    return safe;
  }
  return value;
}

export function stripSensitiveRecycleFields(
  raw: Record<string, unknown>
): Record<string, unknown> {
  const source = isRecord(raw) ? raw : {};
  const safe: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(source)) {
    if (SENSITIVE_RECYCLE_KEYS.has(key.trim().toLowerCase())) continue;
    safe[key] = sanitizeNestedValue(value);
  }
  return safe;
}

export function classifyRecycleItemType(type: RecycleBinItemType): boolean {
  return (RESTORABLE_TYPES as readonly string[]).includes(type);
}

function buildRecycleBinItem(
  raw: Record<string, unknown>,
  itemType: RecycleBinItemType
): RecycleBinItem {
  const safe = stripSensitiveRecycleFields(raw);
  const amount = firstNumber(safe, AMOUNT_KEYS[itemType]);

  const item: RecycleBinItem = {
    id: firstText(safe, ID_KEYS[itemType]),
    itemType,
    restorable: classifyRecycleItemType(itemType),
    title: firstText(safe, TITLE_KEYS[itemType]) || DEFAULT_TITLES[itemType],
    subtitle: firstText(safe, SUBTITLE_KEYS[itemType]),
    actorName: firstText(safe, ACTOR_KEYS[itemType]),
    timestamp: firstTimestamp(safe, TIMESTAMP_KEYS[itemType]),
    schoolId: firstText(safe, ["schoolId", "school_id", "school"]),
    originalReason: firstText(safe, REASON_KEYS[itemType]),
  };

  if (amount !== undefined) {
    item.amount = amount;
  }

  return item;
}

function sortByTimestampDescending(items: RecycleBinItem[]): RecycleBinItem[] {
  return items.sort((left, right) => {
    const leftTime = Date.parse(left.timestamp);
    const rightTime = Date.parse(right.timestamp);
    const leftValue = Number.isNaN(leftTime) ? 0 : leftTime;
    const rightValue = Number.isNaN(rightTime) ? 0 : rightTime;
    if (leftValue !== rightValue) return rightValue - leftValue;
    return right.timestamp.localeCompare(left.timestamp);
  });
}

export function normalizeRecycleItems(input: {
  cancelledPayments: Array<Record<string, unknown>>;
  rejectedExpenses: Array<Record<string, unknown>>;
  rejectedConcessions: Array<Record<string, unknown>>;
  decidedApprovals: Array<Record<string, unknown>>;
  deletionAudits: Array<Record<string, unknown>>;
}): RecycleBinItem[] {
  const items: RecycleBinItem[] = [];

  for (const raw of input.cancelledPayments) {
    items.push(buildRecycleBinItem(raw, "cancelled_payment"));
  }
  for (const raw of input.rejectedExpenses) {
    items.push(buildRecycleBinItem(raw, "rejected_expense"));
  }
  for (const raw of input.rejectedConcessions) {
    items.push(buildRecycleBinItem(raw, "rejected_concession"));
  }
  for (const raw of input.decidedApprovals) {
    items.push(buildRecycleBinItem(raw, "decided_approval"));
  }
  for (const raw of input.deletionAudits) {
    items.push(buildRecycleBinItem(raw, "deleted_audit"));
  }

  return sortByTimestampDescending(items);
}

export function summarizeRecycleBin(items: RecycleBinItem[]): RecycleBinSummary {
  const byType: Record<RecycleBinItemType, number> = {
    cancelled_payment: 0,
    rejected_expense: 0,
    rejected_concession: 0,
    decided_approval: 0,
    deleted_audit: 0,
  };

  let restorable = 0;
  let permanent = 0;
  let totalAmount = 0;

  for (const item of items) {
    byType[item.itemType] += 1;
    if (item.restorable) restorable += 1;
    else permanent += 1;
    if (typeof item.amount === "number" && Number.isFinite(item.amount)) {
      totalAmount += item.amount;
    }
  }

  return {
    total: items.length,
    restorable,
    permanent,
    totalAmount,
    byType,
  };
}

export function validateRestoreInput(body: unknown):
  | {
      ok: true;
      itemType:
        | "cancelled_payment"
        | "rejected_expense"
        | "rejected_concession"
        | "decided_approval";
      itemId: string;
      reason: string;
    }
  | { ok: false; error: string } {
  if (!isRecord(body)) {
    return { ok: false, error: "Invalid restore request." };
  }

  const itemType = typeof body.itemType === "string" ? body.itemType.trim() : "";

  if (itemType === "deleted_audit") {
    return {
      ok: false,
      error: "Deletion audit entries are permanent and cannot be restored.",
    };
  }

  if (!(RESTORABLE_TYPES as readonly string[]).includes(itemType)) {
    return { ok: false, error: "Unknown or unsupported item type." };
  }

  const itemId = typeof body.itemId === "string" ? body.itemId.trim() : "";
  if (!itemId) {
    return { ok: false, error: "Item id is required." };
  }

  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (reason.length < 5) {
    return { ok: false, error: "A reason of at least 5 characters is required." };
  }

  return {
    ok: true,
    itemType: itemType as
      | "cancelled_payment"
      | "rejected_expense"
      | "rejected_concession"
      | "decided_approval",
    itemId,
    reason,
  };
}
