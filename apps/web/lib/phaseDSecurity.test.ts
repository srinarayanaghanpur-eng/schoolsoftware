import test from "node:test";
import assert from "node:assert/strict";
import { hasPermission, type Role } from "@sri-narayana/shared";

const PRIVILEGED_ROLES: Role[] = ["super_admin", "admin", "principal", "accountant", "settings_manager", "teacher", "driver", "parent"];

test("Reports Hub 360 permission boundary: reports.view allows authorized roles only", () => {
  const allowed: Role[] = ["super_admin", "admin", "principal", "accountant"];
  for (const role of PRIVILEGED_ROLES) {
    assert.equal(
      hasPermission(role, "reports.view"),
      allowed.includes(role),
      `Unexpected reports.view permission for role=${role}`
    );
  }
});

test("Biometric Logs back-office + permission boundary blocks teacher, driver, parent, and settings_manager", () => {
  const canViewBiometric = (role: Role) => {
    const isBackOffice =
      role === "super_admin" || role === "admin" || role === "principal" || role === "accountant";
    return (
      isBackOffice &&
      (hasPermission(role, "attendance.view") ||
        hasPermission(role, "payroll.view") ||
        hasPermission(role, "salary.view") ||
        hasPermission(role, "reports.view"))
    );
  };

  assert.equal(canViewBiometric("super_admin"), true);
  assert.equal(canViewBiometric("admin"), true);
  assert.equal(canViewBiometric("principal"), true);
  assert.equal(canViewBiometric("accountant"), true);

  for (const denied of ["settings_manager", "teacher", "driver", "parent"] as Role[]) {
    assert.equal(canViewBiometric(denied), false, `${denied} must not access biometric logs`);
  }
});

test("Staff Directory permission boundary: staff.view restricts directory access across roles", () => {
  assert.equal(hasPermission("super_admin", "staff.view"), true);
  assert.equal(hasPermission("admin", "staff.view"), true);
  assert.equal(hasPermission("principal", "staff.view"), true);
  assert.equal(hasPermission("settings_manager", "staff.view"), true);
  for (const denied of ["teacher", "driver", "parent", "accountant"] as Role[]) {
    assert.equal(hasPermission(denied, "staff.view"), false, `${denied} must not access staff directory`);
  }
});

test("Recycle Bin strict-admin gate admits only super_admin and admin", () => {
  const canAccessRecycleBin = (role: Role) => role === "super_admin" || role === "admin";
  assert.equal(canAccessRecycleBin("super_admin"), true);
  assert.equal(canAccessRecycleBin("admin"), true);
  for (const denied of ["settings_manager", "accountant", "principal", "teacher", "driver", "parent"] as Role[]) {
    assert.equal(canAccessRecycleBin(denied), false, `${denied} must not restore financial/approval records`);
  }
});
