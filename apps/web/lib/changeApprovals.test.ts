import test from "node:test";
import assert from "node:assert/strict";
import { canDecideChangeEntity, cleanPatch } from "./changePatch";

test("canDecideChangeEntity requires fees.approve for fee_structure and expense", () => {
  assert.equal(canDecideChangeEntity("fee_structure", false), false);
  assert.equal(canDecideChangeEntity("expense", false), false);
  assert.equal(canDecideChangeEntity("fee_structure", true), true);
  assert.equal(canDecideChangeEntity("expense", true), true);
  assert.equal(canDecideChangeEntity("student", false), true);
  assert.equal(canDecideChangeEntity("exam", false), true);
});

test("cleanPatch strips sensitive PII, identity, and financial override fields", () => {
  const sanitized = cleanPatch({
    studentName: "Aarav Sharma",
    phone: "9876543210",
    aadhaarNumber: "123456789012",
    aadhaarBlindIndex: "bi:v1:abc",
    uid: "attacker-uid",
    schoolId: "other-school",
    totalFees: 0,
    paidAmount: 99999,
    dueAmount: 0,
    feeStatus: "paid"
  });

  assert.equal(sanitized.studentName, "Aarav Sharma");
  assert.equal(sanitized.phone, "9876543210");
  assert.equal("aadhaarNumber" in sanitized, false);
  assert.equal("aadhaarBlindIndex" in sanitized, false);
  assert.equal("uid" in sanitized, false);
  assert.equal("schoolId" in sanitized, false);
  assert.equal("totalFees" in sanitized, false);
  assert.equal("paidAmount" in sanitized, false);
  assert.equal("dueAmount" in sanitized, false);
  assert.equal("feeStatus" in sanitized, false);
});
