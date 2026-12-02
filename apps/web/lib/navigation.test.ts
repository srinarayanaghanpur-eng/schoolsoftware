import test from "node:test";
import assert from "node:assert/strict";
import { adminNavigationGroups, resolveActiveNav } from "./navigation";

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
