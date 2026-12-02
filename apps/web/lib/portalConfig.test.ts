import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PORTAL_CONFIG,
  isAdminHrefEnabled,
  isPortalPathEnabled,
  normalizePortalConfig
} from "./portalConfig";

test("normalizePortalConfig preserves defaults for missing or partial fields", () => {
  const cfg = normalizePortalConfig({
    portals: { parentPortal: false },
    modules: { hostel: false, library: false }
  });
  assert.equal(cfg.portals.parentPortal, false);
  assert.equal(cfg.portals.teacherPortal, true);
  assert.equal(cfg.modules.hostel, false);
  assert.equal(cfg.modules.library, false);
  assert.equal(cfg.modules.fees, true);
});

test("isPortalPathEnabled enforces master portal switches and individual tabs", () => {
  const noParent = normalizePortalConfig({ portals: { parentPortal: false } });
  assert.equal(isPortalPathEnabled("/portal", noParent), false);
  assert.equal(isPortalPathEnabled("/portal/fees", noParent), false);
  assert.equal(isPortalPathEnabled("/teacher/dashboard", noParent), true);

  const noTransportTab = normalizePortalConfig({ parentTabs: { transport: false } });
  assert.equal(isPortalPathEnabled("/portal", noTransportTab), true);
  assert.equal(isPortalPathEnabled("/portal/transport", noTransportTab), false);

  const noTeacherSalary = normalizePortalConfig({ teacherTabs: { salary: false } });
  assert.equal(isPortalPathEnabled("/teacher/dashboard", noTeacherSalary), true);
  assert.equal(isPortalPathEnabled("/teacher/salary", noTeacherSalary), false);
});

test("isAdminHrefEnabled respects specific module overrides and keeps core admin setup enabled", () => {
  const cfg = normalizePortalConfig({
    modules: {
      transport: true,
      busFinance: false,
      onlineExams: false,
      exams: true,
      hostel: false
    }
  });
  assert.equal(isAdminHrefEnabled("/admin/transport/live-map", cfg), true);
  assert.equal(isAdminHrefEnabled("/admin/transport/bus-finance", cfg), false);
  assert.equal(isAdminHrefEnabled("/admin/exams", cfg), true);
  assert.equal(isAdminHrefEnabled("/admin/online-exams", cfg), false);
  assert.equal(isAdminHrefEnabled("/admin/hostel", cfg), false);
  assert.equal(isAdminHrefEnabled("/admin/portal", cfg), true);
  assert.equal(isAdminHrefEnabled("/admin/settings", cfg), true);
  assert.equal(isAdminHrefEnabled("/admin/dashboard", DEFAULT_PORTAL_CONFIG), true);
  // Day-school default preserves multi-school features off until enabled.
  assert.equal(DEFAULT_PORTAL_CONFIG.modules.multiSchool, false);
  assert.equal(isAdminHrefEnabled("/admin/schools", DEFAULT_PORTAL_CONFIG), false);
  assert.equal(isAdminHrefEnabled("/admin/branches", DEFAULT_PORTAL_CONFIG), false);
  assert.equal(isAdminHrefEnabled("/admin/schools", normalizePortalConfig({ modules: { multiSchool: true } })), true);
});
