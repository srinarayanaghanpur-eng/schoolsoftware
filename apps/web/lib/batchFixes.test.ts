import test from "node:test";
import assert from "node:assert/strict";
import { hasPermission, type Role } from "@sri-narayana/shared";
import { formatAuditActorLabel, fromLocalDatetimeInput, toLocalDateKey, toLocalDatetimeInput } from "./dateKeyUtils";

test("toLocalDateKey preserves the caller local calendar date without UTC day shift", () => {
  const localMidnight = new Date(2026, 3, 15, 0, 5, 0); // 00:05 local time
  assert.equal(toLocalDateKey(localMidnight), "2026-04-15");

  const localLateNight = new Date(2026, 3, 15, 23, 55, 0);
  assert.equal(toLocalDateKey(localLateNight), "2026-04-15");
});

test("toLocalDatetimeInput & fromLocalDatetimeInput preserve local hours and minutes", () => {
  const sample = new Date(2026, 7, 9, 9, 5, 0);
  const formatted = toLocalDatetimeInput(sample);
  assert.equal(formatted, "2026-08-09T09:05");

  const roundTripIso = fromLocalDatetimeInput(formatted);
  const parsed = new Date(roundTripIso);
  assert.equal(parsed.getFullYear(), 2026);
  assert.equal(parsed.getMonth(), 7);
  assert.equal(parsed.getDate(), 9);
  assert.equal(parsed.getHours(), 9);
  assert.equal(parsed.getMinutes(), 5);
});

test("formatAuditActorLabel masks opaque Firebase UIDs while keeping readable names", () => {
  assert.equal(formatAuditActorLabel("Swapna", "abc123def456ghi789jk", "Admin"), "Swapna");
  assert.equal(formatAuditActorLabel("", "Kq9Xy2Lp8Mn4Qr7St1VwXy", "Admin"), "Admin");
  assert.equal(formatAuditActorLabel("", "EMP004", "Staff"), "EMP004");
  assert.equal(formatAuditActorLabel("", "principal@school.edu", "Admin"), "principal@school.edu");
});

test("Concession approval requires fees.approve permission", () => {
  const roles: Role[] = ["super_admin", "admin", "principal", "accountant", "settings_manager", "teacher", "driver", "parent"];
  for (const role of roles) {
    const allowed = hasPermission(role, "fees.approve");
    if (role === "teacher" || role === "driver" || role === "parent" || role === "settings_manager") {
      assert.equal(allowed, false, `${role} must not approve fee concessions`);
    }
  }
});

test("Parent portal receipt access boundary keeps markPrinted restricted to fees.create", () => {
  assert.equal(hasPermission("parent", "portal.view"), true);
  assert.equal(hasPermission("parent", "fees.view"), false);
  assert.equal(hasPermission("parent", "fees.create"), false);
  assert.equal(hasPermission("driver", "portal.view"), false);
});
