import test from "node:test";
import assert from "node:assert/strict";
import { adminNavigationGroups, resolveActiveNav, resolvePageTitle } from "./navigation";
import { FINANCE_MODULE_DIRECTORY } from "./financeModules";

test("resolveActiveNav assigns staff-loans and HR masters to staff, never admin/Setup & Masters", () => {
  const loans = resolveActiveNav("/admin/masters/staff-loans", adminNavigationGroups);
  assert.deepEqual(loans, { groupId: "staff", itemHref: "/admin/masters/staff-loans" });

  const depts = resolveActiveNav("/admin/masters/departments", adminNavigationGroups);
  assert.deepEqual(depts, { groupId: "staff", itemHref: "/admin/masters/departments" });

  const setup = resolveActiveNav("/admin/masters", adminNavigationGroups);
  assert.deepEqual(setup, { groupId: "admin", itemHref: "/admin/masters" });
});

test("resolveActiveNav selects exact sub-routes instead of parent overview links", () => {
  assert.deepEqual(
    resolveActiveNav("/admin/finance/expenses", adminNavigationGroups),
    { groupId: "finance", itemHref: "/admin/finance/expenses" }
  );
  assert.deepEqual(
    resolveActiveNav("/admin/transport/live-map", adminNavigationGroups),
    { groupId: "transport", itemHref: "/admin/transport/live-map" }
  );
  assert.deepEqual(
    resolveActiveNav("/admin/settings/academic-years", adminNavigationGroups),
    { groupId: "admin", itemHref: "/admin/settings/academic-years" }
  );
  assert.deepEqual(
    resolveActiveNav("/admin/promotions", adminNavigationGroups),
    { groupId: "academics", itemHref: "/admin/promotions" }
  );
  assert.deepEqual(
    resolveActiveNav("/admin/report-cards/templates", adminNavigationGroups),
    { groupId: "academics", itemHref: "/admin/report-cards" }
  );
  assert.deepEqual(
    resolveActiveNav("/admin/ai-agent/quota", adminNavigationGroups),
    { groupId: "admin", itemHref: "/admin/settings" }
  );
  assert.deepEqual(
    resolveActiveNav("/admin/ai-agent", adminNavigationGroups),
    { groupId: "insights", itemHref: "/admin/ai-agent" }
  );
});

test("resolvePageTitle resolves exact, prefix, and searchItem titles instead of falling back to Administration", () => {
  const titles = {
    "/admin/students": "Students",
    "/admin/student": "Student Profile",
    "/admin/finance": "Finance / Accounts",
    "/admin/finance/carry-forward": "Fees Carry Forward",
    "/admin/masters": "Setup & Masters",
    "/admin/masters/staff-loans": "Staff Loans & Advances",
    "/admin/report-cards/templates": "Report Card Templates",
    "/portal": "Dashboard"
  };

  assert.equal(resolvePageTitle("/admin/students/class-8", titles, adminNavigationGroups), "Students");
  assert.equal(resolvePageTitle("/admin/student/stu_123", titles, adminNavigationGroups), "Student Profile");
  assert.equal(resolvePageTitle("/admin/finance/carry-forward", titles, adminNavigationGroups), "Fees Carry Forward");
  assert.equal(resolvePageTitle("/admin/masters/staff-loans", titles, adminNavigationGroups), "Staff Loans & Advances");
  assert.equal(resolvePageTitle("/admin/masters/exam-types", titles, adminNavigationGroups), "Exam Types");
  assert.equal(resolvePageTitle("/admin/report-cards/templates", titles, adminNavigationGroups), "Report Card Templates");
  assert.equal(resolvePageTitle("/portal/unknown", titles, adminNavigationGroups), "Portal");
});

test("FINANCE_MODULE_DIRECTORY surfaces all finance modules cleanly with distinct hrefs", () => {
  const hrefs = FINANCE_MODULE_DIRECTORY.map((entry) => entry.href);
  assert.equal(new Set(hrefs).size, hrefs.length);
  for (const required of [
    "/admin/finance/trial-balance",
    "/admin/finance/profit-loss",
    "/admin/finance/cash-book",
    "/admin/finance/branch-accounts",
    "/admin/finance/deleted-bills",
    "/admin/finance/reminders",
    "/admin/fee-reminders",
    "/admin/fee-reports"
  ]) {
    assert.ok(hrefs.includes(required), `Expected ${required} in FINANCE_MODULE_DIRECTORY`);
  }
  assert.equal(resolvePageTitle("/admin/finance/trial-balance", {}, adminNavigationGroups), "Trial Balance");
  assert.equal(resolvePageTitle("/admin/finance/deleted-bills", {}, adminNavigationGroups), "Deleted & Cancelled Bills");
});

test("resolveActiveNav routes staff directory, teachers, biometric logs, and face kiosk under staff", () => {
  assert.deepEqual(resolveActiveNav("/admin/staff", adminNavigationGroups), { groupId: "staff", itemHref: "/admin/staff" });
  assert.deepEqual(resolveActiveNav("/admin/teachers", adminNavigationGroups), { groupId: "staff", itemHref: "/admin/teachers" });
  assert.deepEqual(resolveActiveNav("/admin/biometric", adminNavigationGroups), { groupId: "staff", itemHref: "/admin/biometric" });
  assert.deepEqual(resolveActiveNav("/admin/face-attendance/kiosk", adminNavigationGroups), { groupId: "staff", itemHref: "/admin/face-attendance" });
  assert.deepEqual(resolveActiveNav("/admin/recycle-bin", adminNavigationGroups), { groupId: "admin", itemHref: "/admin/recycle-bin" });
});
