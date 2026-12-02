import test from "node:test";
import assert from "node:assert/strict";
import { classifyStaffCategory, isDriverStaff, isTeachingStaff, staffCategoryLabel } from "./staffCategory";

test("classifyStaffCategory separates drivers, support staff, and teachers accurately", () => {
  assert.equal(classifyStaffCategory({ role: "driver", subject: "Mathematics" }), "driver");
  assert.equal(classifyStaffCategory({ driverId: "drv_1", subject: "" }), "driver");
  assert.equal(classifyStaffCategory({ subject: "Bus Driver" }), "driver");
  assert.equal(classifyStaffCategory({ designation: "Transport Route Incharge" }), "driver");

  assert.equal(classifyStaffCategory({ role: "accountant", subject: "Accounts" }), "support");
  assert.equal(classifyStaffCategory({ subject: "Office Clerk" }), "support");
  assert.equal(classifyStaffCategory({ designation: "Watchman" }), "support");

  assert.equal(classifyStaffCategory({ role: "teacher", subject: "Science" }), "teacher");
  assert.equal(classifyStaffCategory({ subject: "" }), "teacher");
});

test("isTeachingStaff excludes drivers and support staff", () => {
  assert.equal(isTeachingStaff({ role: "teacher", subject: "Physics" }), true);
  assert.equal(isTeachingStaff({ role: "driver", subject: "" }), false);
  assert.equal(isTeachingStaff({ subject: "Driver" }), false);
  assert.equal(isDriverStaff({ subject: "Bus Driver" }), true);
  assert.equal(staffCategoryLabel("driver"), "Driver");
  assert.equal(staffCategoryLabel("teacher"), "Teacher");
  assert.equal(staffCategoryLabel("support"), "Support Staff");
});
