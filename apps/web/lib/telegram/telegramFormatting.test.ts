import test from "node:test";
import assert from "node:assert/strict";
import {
  buildApprovalCardLines,
  extractTargetDisplayLabel,
  formatApprovalRequestTitle,
  formatRequesterWithRole,
  formatRoleLabel,
  looksLikeRawId,
  parseDirectCallbackData,
  sanitizeTelegramText
} from "./telegramFormatting";

test("formatRoleLabel converts internal role keys to human labels", () => {
  assert.equal(formatRoleLabel("super_admin"), "Super Admin");
  assert.equal(formatRoleLabel("accountant"), "Accountant");
  assert.equal(formatRoleLabel("teacher"), "Teacher");
  assert.equal(formatRoleLabel("driver"), "Driver");
  assert.equal(formatRoleLabel(""), "");
});

test("formatRequesterWithRole formats Name (Role) without raw Firestore IDs or duplicate roles", () => {
  assert.equal(formatRequesterWithRole("Raju", "accountant"), "Raju (Accountant)");
  assert.equal(formatRequesterWithRole("Raju (Accountant)", "accountant"), "Raju (Accountant)");
  // Never expose raw auto-generated UID / Firestore doc ID
  assert.equal(formatRequesterWithRole("yk8j2SnjNqqRlYk4PgWU", "accountant"), "Accountant");
  assert.equal(formatRequesterWithRole("ennUEtDCE4blf9t4xgrs", undefined), "Staff");
});

test("looksLikeRawId detects Firebase IDs while preserving receipt/admission codes", () => {
  assert.equal(looksLikeRawId("yk8j2SnjNqqRlYk4PgWU"), true);
  assert.equal(looksLikeRawId("ennUEtDCE4blf9t4xgrs"), true);
  assert.equal(looksLikeRawId("SNHS-2026-0042"), false);
  assert.equal(looksLikeRawId("Aarav Sharma"), false);
});

test("extractTargetDisplayLabel prioritizes human labels and rejects raw IDs", () => {
  assert.equal(extractTargetDisplayLabel({ studentName: "Aarav Sharma", id: "yk8j2SnjNqqRlYk4PgWU" }, "student"), "Aarav Sharma");
  assert.equal(extractTargetDisplayLabel({ receiptNumber: "SNHS-0042" }, "payment"), "SNHS-0042");
  assert.equal(extractTargetDisplayLabel({ title: "yk8j2SnjNqqRlYk4PgWU" }, "fee_structure"), "Fee structure");
});

test("sanitizeTelegramText strips control bytes and truncates cleanly", () => {
  assert.equal(sanitizeTelegramText("Hello\x00World"), "Hello World");
  assert.equal(sanitizeTelegramText("abcdef", 4), "abc…");
});

test("formatApprovalRequestTitle rewrites legacy raw payment IDs safely", () => {
  assert.equal(
    formatApprovalRequestTitle("Cancel receipt for payment yk8j2SnjNqqRlYk4PgWU", "receipt_cancel", {
      receiptNumber: "SNHS-0042",
      studentName: "Aarav Sharma",
      amount: 1748
    }),
    "Cancel Receipt #SNHS-0042 — Aarav Sharma"
  );
  assert.equal(
    formatApprovalRequestTitle("Cancel receipt for payment yk8j2SnjNqqRlYk4PgWU", "receipt_cancel", {
      amount: 1748
    }),
    "Cancel Fee Receipt (₹1,748)"
  );
});

test("parseDirectCallbackData enforces 2-step confirmation and rejects invalid callback payloads", () => {
  assert.deepEqual(parseDirectCallbackData("a|ap|req123"), {
    stage: "prompt",
    action: "approved",
    source: "approval",
    sourceId: "req123"
  });
  assert.deepEqual(parseDirectCallbackData("ca|ap|req123"), {
    stage: "confirm",
    action: "approved",
    source: "approval",
    sourceId: "req123"
  });
  assert.deepEqual(parseDirectCallbackData("cr|pw|req123"), {
    stage: "confirm",
    action: "rejected",
    source: "password_reset",
    sourceId: "req123"
  });
  assert.deepEqual(parseDirectCallbackData("x|ch|req123"), {
    stage: "cancel",
    source: "change_request",
    sourceId: "req123"
  });
  assert.equal(parseDirectCallbackData("zz|ap|req123"), null);
  assert.equal(parseDirectCallbackData("ca|invalid|req123"), null);
  assert.equal(parseDirectCallbackData("ca|ap|"), null);
});

test("buildApprovalCardLines escapes HTML and never prints raw Ref footers", () => {
  const html = buildApprovalCardLines({
    typeLabel: "Receipt Cancellation",
    title: "Cancel Receipt #42 — <script>alert(1)</script>",
    requestedBy: "Raju",
    requestedByRole: "accountant",
    description: "Entered <b>wrong</b> amount",
    details: ["Amount: ₹1,748"]
  });
  assert.equal(html.includes("Raju (Accountant)"), true);
  assert.equal(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"), true);
  assert.equal(html.includes("Ref:"), false);
});
