import assert from "node:assert/strict";
import test from "node:test";
import { buildSafeLedgerSummary, computePaymentsPageStats } from "./feeLedgerHelpers";

test("computePaymentsPageStats separates completed, pending-cancel, and cancelled receipts", () => {
  const stats = computePaymentsPageStats([
    { status: "completed", amountPaid: 3000 },
    { status: "completed", amountPaid: 2000 },
    { status: "cancellation_requested", amountPaid: 9999 },
    { status: "cancelled", amountPaid: 7000 },
    { status: "pending", amountPaid: 500 },
    { status: "completed", amountPaid: 100 },
  ]);

  assert.deepEqual(stats, {
    activeCount: 4,
    completedTotal: 5100,
    pendingCancelCount: 1,
    cancelledTotal: 7000,
    averageCompleted: 1275,
  });
});

test("computePaymentsPageStats excludes cancelled receipts from completedTotal", () => {
  const stats = computePaymentsPageStats([
    { status: "completed", amountPaid: 1000 },
    { status: "cancelled", amountPaid: 5000 },
  ]);

  assert.equal(stats.completedTotal, 1000);
  assert.equal(stats.cancelledTotal, 5000);
  assert.equal(stats.activeCount, 1);
  assert.equal(stats.averageCompleted, 1000);
});

test("computePaymentsPageStats averages completed amounts over active payments", () => {
  const stats = computePaymentsPageStats([
    { status: "completed", amountPaid: 300 },
    { status: "cancellation_requested", amountPaid: 100 },
  ]);

  assert.equal(stats.activeCount, 2);
  assert.equal(stats.completedTotal, 300);
  assert.equal(stats.averageCompleted, 150);
});

test("computePaymentsPageStats handles empty input and missing amounts", () => {
  assert.deepEqual(computePaymentsPageStats([]), {
    activeCount: 0,
    completedTotal: 0,
    pendingCancelCount: 0,
    cancelledTotal: 0,
    averageCompleted: 0,
  });

  const stats = computePaymentsPageStats([
    { status: "completed" },
    { status: "cancelled" },
    {},
  ]);

  assert.equal(stats.activeCount, 1);
  assert.equal(stats.completedTotal, 0);
  assert.equal(stats.cancelledTotal, 0);
  assert.equal(stats.averageCompleted, 0);
});

test("buildSafeLedgerSummary returns only financial fields and sanitizes fee heads", () => {
  const student = {
    id: "stu-1",
    studentName: "Aarav Sharma",
    admissionNumber: "ADM-1",
    class: "8",
    className: "Class 8",
    section: "A",
    academicYearId: "2026-27",
    totalFeeAmount: 10000,
    committedPayableFee: 8000,
    totalConcessionAmount: 2000,
    totalFeesPaid: 5000,
    totalFeesDue: 3000,
    feeStatus: "partial",
    feeHeads: [
      { name: "Tuition", original: 7000, committed: 6000, aadhaarNumber: "1111-2222-3333" },
      { name: "Transport", original: 3000, committed: 2000 },
      null,
      "invalid",
    ],
  };

  const summary = buildSafeLedgerSummary(
    student,
    [
      { status: "completed", amountPaid: 3000 },
      { status: "completed", amountPaid: 2000 },
      { status: "cancellation_requested", amountPaid: 500 },
      { status: "cancelled", amountPaid: 4000 },
    ],
    [
      { status: "approved", concessionAmount: 1000 },
      { status: "pending", isActive: true, concessionAmount: 500 },
      { status: "rejected", concessionAmount: 999 },
      { status: "approved", isActive: false, concessionAmount: 250 },
      { status: "cancelled", isActive: true, concessionAmount: 888 },
    ]
  );

  assert.deepEqual(summary, {
    studentId: "stu-1",
    studentName: "Aarav Sharma",
    admissionNumber: "ADM-1",
    className: "Class 8",
    section: "A",
    academicYearId: "2026-27",
    totalFeeAmount: 10000,
    committedPayableFee: 8000,
    totalConcessionAmount: 2000,
    totalFeesPaid: 5000,
    totalFeesDue: 3000,
    feeStatus: "partial",
    feeHeads: [
      { name: "Tuition", original: 7000, committed: 6000 },
      { name: "Transport", original: 3000, committed: 2000 },
    ],
    activePaymentsCount: 3,
    pendingCancelCount: 1,
    concessionsTotal: 1750,
  });

  for (const head of summary.feeHeads) {
    assert.deepEqual(Object.keys(head).sort(), ["committed", "name", "original"]);
  }
});

test("buildSafeLedgerSummary never copies aadhaarNumber, email, phone, or password fields", () => {
  const secrets = {
    aadhaarNumber: "1234-5678-9012",
    email: "secret@example.com",
    phone: "9999999999",
    parentMobile: "8888888888",
    password: "super-secret-password",
  };

  const summary = buildSafeLedgerSummary(
    {
      id: "stu-2",
      studentName: "Meera",
      admissionNumber: "ADM-2",
      class: "9",
      section: "B",
      ...secrets,
      feeHeads: [{ name: "Tuition", original: 100, committed: 90, ...secrets }],
    },
    [{ status: "completed", amountPaid: 90, ...secrets }],
    [{ status: "approved", concessionAmount: 10, ...secrets }]
  );

  for (const key of ["aadhaarNumber", "email", "phone", "parentMobile", "password"]) {
    assert.equal(Object.prototype.hasOwnProperty.call(summary, key), false);
  }

  const serialized = JSON.stringify(summary);
  for (const value of Object.values(secrets)) {
    assert.equal(serialized.includes(value), false);
  }
  assert.equal(serialized.includes("aadhaarNumber"), false);
});

test("buildSafeLedgerSummary fills defaults for missing financial data", () => {
  assert.deepEqual(buildSafeLedgerSummary({}, [], []), {
    studentId: "",
    studentName: "",
    admissionNumber: "",
    className: "",
    section: "",
    academicYearId: "",
    totalFeeAmount: 0,
    committedPayableFee: 0,
    totalConcessionAmount: 0,
    totalFeesPaid: 0,
    totalFeesDue: 0,
    feeStatus: "",
    feeHeads: [],
    activePaymentsCount: 0,
    pendingCancelCount: 0,
    concessionsTotal: 0,
  });
});

test("buildSafeLedgerSummary falls back to studentId, class, and totalFeeAmount", () => {
  const summary = buildSafeLedgerSummary(
    {
      studentId: "stu-3",
      studentName: "Kabir",
      class: "10",
      section: "C",
      totalFeeAmount: 5000,
    },
    [],
    []
  );

  assert.equal(summary.studentId, "stu-3");
  assert.equal(summary.className, "10");
  assert.equal(summary.committedPayableFee, 5000);
});
