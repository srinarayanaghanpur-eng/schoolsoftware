import assert from "node:assert/strict";
import test from "node:test";
import {
  RESTORABLE_TYPES,
  classifyRecycleItemType,
  normalizeRecycleItems,
  stripSensitiveRecycleFields,
  summarizeRecycleBin,
  validateRestoreInput,
  type RecycleBinItemType,
} from "./recycleBinHelpers";

test("RESTORABLE_TYPES and classifyRecycleItemType split restorable items from audits", () => {
  assert.deepEqual([...RESTORABLE_TYPES], [
    "cancelled_payment",
    "rejected_expense",
    "rejected_concession",
    "decided_approval",
  ]);

  for (const itemType of RESTORABLE_TYPES) {
    assert.equal(classifyRecycleItemType(itemType), true);
  }

  assert.equal(classifyRecycleItemType("deleted_audit"), false);
  assert.equal(
    classifyRecycleItemType("unknown_type" as RecycleBinItemType),
    false
  );
});

test("stripSensitiveRecycleFields removes sensitive keys case-insensitively", () => {
  const stripped = stripSensitiveRecycleFields({
    id: "payment-1",
    keep: "visible",
    password: "password-value",
    PASSWORDHASH: "password-hash-value",
    internalEmail: "internal@example.com",
    INTERNALEMAIL: "internal-two@example.com",
    token: "token-value",
    TOKEN: "token-two-value",
    secret: "secret-value",
    biometricApiSecret: "biometric-secret-value",
    BIOMETRICAPISECRET: "biometric-secret-two-value",
    aadhaarNumber: "1234-5678-9012",
    AADHAARNUMBER: "9876-5432-1098",
    nested: {
      keepNested: true,
      password: "nested-password",
      secret: "nested-secret",
    },
    rows: [{ token: "nested-token", keepRow: 1 }],
  });

  assert.equal(stripped.id, "payment-1");
  assert.equal(stripped.keep, "visible");
  assert.deepEqual(stripped.nested, { keepNested: true });
  assert.deepEqual(stripped.rows, [{ keepRow: 1 }]);

  const serialized = JSON.stringify(stripped);
  for (const secret of [
    "password-value",
    "password-hash-value",
    "internal@example.com",
    "internal-two@example.com",
    "token-value",
    "token-two-value",
    "secret-value",
    "biometric-secret-value",
    "biometric-secret-two-value",
    "1234-5678-9012",
    "9876-5432-1098",
    "nested-password",
    "nested-secret",
    "nested-token",
  ]) {
    assert.equal(serialized.includes(secret), false);
  }
});

test("normalizeRecycleItems normalizes every item type and sorts timestamps descending", () => {
  const items = normalizeRecycleItems({
    cancelledPayments: [
      {
        id: "pay-1",
        title: "Fee payment",
        subtitle: "Aarav · Class 5",
        amountPaid: 500,
        cancelledBy: "Admin",
        cancelledAt: "2026-05-01T10:00:00.000Z",
        schoolId: "school-1",
        cancelReason: "Duplicate payment",
        password: "should-not-leak",
      },
    ],
    rejectedExpenses: [
      {
        id: "exp-1",
        title: "Lab supplies",
        subtitle: "Science",
        amount: 1200,
        reviewedBy: "Principal",
        rejectedAt: "2026-05-03T10:00:00.000Z",
        schoolId: "school-1",
        rejectionReason: "Missing bill",
        token: "should-not-leak",
      },
    ],
    rejectedConcessions: [
      {
        id: "con-1",
        title: "Sibling concession",
        subtitle: "Diya",
        concessionAmount: 300,
        reviewedBy: "Admin",
        rejectedAt: "2026-05-02T10:00:00.000Z",
        schoolId: "school-1",
        reason: "Not eligible",
        aadhaarNumber: "should-not-leak",
      },
    ],
    decidedApprovals: [
      {
        id: "app-1",
        title: "Edit student",
        subtitle: "Aarav",
        newValues: { amount: 75 },
        decidedBy: "Principal",
        decidedAt: "2026-05-05T10:00:00.000Z",
        schoolId: "school-1",
        note: "Approved after review",
        internalEmail: "should-not-leak",
      },
    ],
    deletionAudits: [
      {
        id: "aud-1",
        title: "Expense deleted",
        subtitle: "expense · exp-9",
        oldValues: { amount: 900 },
        actorId: "Admin",
        createdAt: "2026-05-04T10:00:00.000Z",
        schoolId: "school-1",
        reason: "Duplicate entry",
        secret: "should-not-leak",
      },
    ],
  });

  assert.deepEqual(
    items.map((item) => item.id),
    ["app-1", "aud-1", "exp-1", "con-1", "pay-1"]
  );

  const byId = new Map(items.map((item) => [item.id, item]));

  assert.deepEqual(byId.get("pay-1"), {
    id: "pay-1",
    itemType: "cancelled_payment",
    restorable: true,
    title: "Fee payment",
    subtitle: "Aarav · Class 5",
    amount: 500,
    actorName: "Admin",
    timestamp: "2026-05-01T10:00:00.000Z",
    schoolId: "school-1",
    originalReason: "Duplicate payment",
  });

  assert.deepEqual(byId.get("exp-1"), {
    id: "exp-1",
    itemType: "rejected_expense",
    restorable: true,
    title: "Lab supplies",
    subtitle: "Science",
    amount: 1200,
    actorName: "Principal",
    timestamp: "2026-05-03T10:00:00.000Z",
    schoolId: "school-1",
    originalReason: "Missing bill",
  });

  assert.deepEqual(byId.get("con-1"), {
    id: "con-1",
    itemType: "rejected_concession",
    restorable: true,
    title: "Sibling concession",
    subtitle: "Diya",
    amount: 300,
    actorName: "Admin",
    timestamp: "2026-05-02T10:00:00.000Z",
    schoolId: "school-1",
    originalReason: "Not eligible",
  });

  assert.deepEqual(byId.get("app-1"), {
    id: "app-1",
    itemType: "decided_approval",
    restorable: true,
    title: "Edit student",
    subtitle: "Aarav",
    amount: 75,
    actorName: "Principal",
    timestamp: "2026-05-05T10:00:00.000Z",
    schoolId: "school-1",
    originalReason: "Approved after review",
  });

  assert.deepEqual(byId.get("aud-1"), {
    id: "aud-1",
    itemType: "deleted_audit",
    restorable: false,
    title: "Expense deleted",
    subtitle: "expense · exp-9",
    amount: 900,
    actorName: "Admin",
    timestamp: "2026-05-04T10:00:00.000Z",
    schoolId: "school-1",
    originalReason: "Duplicate entry",
  });

  const serialized = JSON.stringify(items);
  for (const secret of [
    "should-not-leak",
    "password",
    "token",
    "internalEmail",
    "aadhaarNumber",
    "secret",
  ]) {
    assert.equal(serialized.includes(secret), false);
  }
});

test("normalizeRecycleItems applies safe fallbacks and omits missing amounts", () => {
  const items = normalizeRecycleItems({
    cancelledPayments: [
      {
        id: "pay-fallback",
        amountPaid: "1,250",
        cancelledAt: "not-a-timestamp",
        schoolId: "school-2",
      },
      { id: "pay-no-amount" },
    ],
    rejectedExpenses: [],
    rejectedConcessions: [],
    decidedApprovals: [],
    deletionAudits: [
      {
        id: "aud-seconds",
        timestamp: { seconds: 1767225600 },
      },
    ],
  });

  const fallback = items.find((item) => item.id === "pay-fallback");
  assert.equal(fallback?.title, "Cancelled payment");
  assert.equal(fallback?.amount, 1250);
  assert.equal(fallback?.timestamp, "");
  assert.equal(fallback?.subtitle, "");

  const noAmount = items.find((item) => item.id === "pay-no-amount");
  assert.equal(noAmount?.title, "Cancelled payment");
  assert.equal(noAmount !== undefined && "amount" in noAmount, false);

  const seconds = items.find((item) => item.id === "aud-seconds");
  assert.equal(seconds?.timestamp, new Date(1767225600 * 1000).toISOString());
  assert.equal(seconds?.title, "Deletion audit");
});

test("summarizeRecycleBin separates restorable items from permanent audits", () => {
  const items = normalizeRecycleItems({
    cancelledPayments: [
      {
        id: "pay-1",
        amountPaid: 500,
        cancelledAt: "2026-05-01T10:00:00.000Z",
      },
    ],
    rejectedExpenses: [
      { id: "exp-1", amount: 1200, rejectedAt: "2026-05-02T10:00:00.000Z" },
    ],
    rejectedConcessions: [
      {
        id: "con-1",
        concessionAmount: 300,
        rejectedAt: "2026-05-03T10:00:00.000Z",
      },
    ],
    decidedApprovals: [
      {
        id: "app-1",
        newValues: { amount: 75 },
        decidedAt: "2026-05-04T10:00:00.000Z",
      },
    ],
    deletionAudits: [
      {
        id: "aud-1",
        oldValues: { amount: 900 },
        createdAt: "2026-05-05T10:00:00.000Z",
      },
    ],
  });

  assert.deepEqual(summarizeRecycleBin(items), {
    total: 5,
    restorable: 4,
    permanent: 1,
    totalAmount: 2975,
    byType: {
      cancelled_payment: 1,
      rejected_expense: 1,
      rejected_concession: 1,
      decided_approval: 1,
      deleted_audit: 1,
    },
  });

  assert.deepEqual(summarizeRecycleBin([]), {
    total: 0,
    restorable: 0,
    permanent: 0,
    totalAmount: 0,
    byType: {
      cancelled_payment: 0,
      rejected_expense: 0,
      rejected_concession: 0,
      decided_approval: 0,
      deleted_audit: 0,
    },
  });
});

test("validateRestoreInput accepts every restorable type and trims fields", () => {
  for (const itemType of RESTORABLE_TYPES) {
    const result = validateRestoreInput({
      itemType,
      itemId: "  item-1  ",
      reason: "  Restore after review  ",
    });

    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.itemType, itemType);
      assert.equal(result.itemId, "item-1");
      assert.equal(result.reason, "Restore after review");
    }
  }
});

test("validateRestoreInput rejects malformed bodies, audit-only items, and weak reasons", () => {
  for (const body of [null, undefined, "nope", 42, []]) {
    assert.deepEqual(validateRestoreInput(body), {
      ok: false,
      error: "Invalid restore request.",
    });
  }

  const emptyBody = validateRestoreInput({});
  assert.equal(emptyBody.ok, false);
  if (!emptyBody.ok) {
    assert.match(emptyBody.error, /unsupported/i);
  }

  const deletedAudit = validateRestoreInput({
    itemType: "deleted_audit",
    itemId: "audit-1",
    reason: "Please restore this",
  });
  assert.equal(deletedAudit.ok, false);
  if (!deletedAudit.ok) {
    assert.match(deletedAudit.error, /permanent/i);
  }

  const unknownType = validateRestoreInput({
    itemType: "unknown_type",
    itemId: "item-1",
    reason: "Please restore this",
  });
  assert.equal(unknownType.ok, false);
  if (!unknownType.ok) {
    assert.match(unknownType.error, /unknown/i);
  }

  const missingId = validateRestoreInput({
    itemType: "cancelled_payment",
    itemId: "   ",
    reason: "Please restore this",
  });
  assert.equal(missingId.ok, false);
  if (!missingId.ok) {
    assert.match(missingId.error, /id/i);
  }

  for (const reason of ["", "    ", "abcd", 12345]) {
    const tooShort = validateRestoreInput({
      itemType: "rejected_expense",
      itemId: "exp-1",
      reason,
    });
    assert.equal(tooShort.ok, false);
    if (!tooShort.ok) {
      assert.match(tooShort.error, /reason/i);
    }
  }

  const numericId = validateRestoreInput({
    itemType: "rejected_concession",
    itemId: 123,
    reason: "Please restore this",
  });
  assert.equal(numericId.ok, false);
});

test("normalizeRecycleItems prefers human displayTitle and displaySubtitle over raw legacy fields", () => {
  const items = normalizeRecycleItems({
    cancelledPayments: [],
    rejectedExpenses: [],
    rejectedConcessions: [],
    decidedApprovals: [
      {
        id: "app-legacy-1",
        title: "Cancel receipt for payment pk9jG5rxjSqq517cXPgGK2",
        displayTitle: "Cancel Fee Receipt — Rohan (Class 8)",
        subtitle: "122",
        displaySubtitle: "receipt cancel",
        actorName: "Ravi (Admin)",
        reviewedAt: "2026-12-03T10:00:00.000Z",
      },
    ],
    deletionAudits: [],
  });

  assert.equal(items.length, 1);
  assert.equal(items[0].title, "Cancel Fee Receipt — Rohan (Class 8)");
  assert.equal(items[0].subtitle, "receipt cancel");
  assert.equal(items[0].actorName, "Ravi (Admin)");
});
