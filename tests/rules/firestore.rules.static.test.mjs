import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const rulesPath = path.resolve(process.cwd(), "firestore.rules");
const rulesText = fs.readFileSync(rulesPath, "utf8");

function getMatchBlock(collectionName) {
  const marker = `match /${collectionName}/`;
  const idx = rulesText.indexOf(marker);
  assert.notEqual(idx, -1, `Expected match block for ${collectionName}`);
  const bodyStart = rulesText.indexOf(" {", idx);
  assert.notEqual(bodyStart, -1, `Expected block body for ${collectionName}`);
  let depth = 0;
  for (let i = bodyStart + 1; i < rulesText.length; i++) {
    const ch = rulesText[i];
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        return rulesText.slice(idx, i + 1);
      }
    }
  }
  throw new Error(`Unclosed match block for ${collectionName}`);
}

test("firestore.rules has no duplicate collection match blocks", () => {
  const matches = new Map();
  for (const match of rulesText.matchAll(/match\s+\/([a-zA-Z0-9_]+)\//g)) {
    const col = match[1];
    matches.set(col, (matches.get(col) ?? 0) + 1);
  }
  const duplicates = [...matches.entries()].filter(([, count]) => count > 1);
  assert.deepEqual(duplicates, [], `Duplicate collection rules found: ${JSON.stringify(duplicates)}`);
});

test("firestore.rules never allows || request.auth != null bypass on staff collections", () => {
  for (const col of ["surveys", "gallery_albums", "ptm_meetings"]) {
    const block = getMatchBlock(col);
    assert.equal(block.includes("request.auth != null"), false, `${col} must not use request.auth != null`);
    assert.match(block, /allow write:\s*if false;/);
  }
});

test("firestore.rules requires isActiveAccount() across privileged, staff, finance, and parent helpers", () => {
  for (const helper of [
    "function isAdmin()",
    "function isSettingsManager()",
    "function isSuperAdmin()",
    "function isFinanceRole()",
    "function isActiveTeacher()",
    "function isDriver()",
    "function isStaff()",
    "function isAccountant()",
    "function isPrincipal()",
    "function isOwnLink(parentUid)",
    "function isOwnMessage(parentUid)"
  ]) {
    const idx = rulesText.indexOf(helper);
    assert.notEqual(idx, -1, `Missing helper: ${helper}`);
    const body = rulesText.slice(idx, rulesText.indexOf("}", idx) + 1);
    assert.equal(body.includes("isActiveAccount()"), true, `${helper} must enforce isActiveAccount()`);
  }
});

test("isOwnTeacherId guards against null or empty teacherId", () => {
  const idx = rulesText.indexOf("function isOwnTeacherId(teacherId)");
  assert.notEqual(idx, -1);
  const body = rulesText.slice(idx, rulesText.indexOf("}", idx) + 1);
  assert.match(body, /teacherId is string/);
  assert.match(body, /effectiveTeacherId\(\) is string/);
  assert.match(body, /teacherId != ""/);
});

test("sensitive and server-managed collections block client reads/writes appropriately", () => {
  for (const col of [
    "settings",
    "teacher_faces",
    "face_devices",
    "audit_logs",
    "activity_logs",
    "approvals",
    "tasks",
    "fee_reminder_settings",
    "student_qr_tokens",
    "backup_logs",
    "push_tokens",
    "telegram_admin_settings",
    "telegram_callback_refs"
  ]) {
    const block = getMatchBlock(col);
    assert.match(block, /allow read,\s*write:\s*if false;/, `${col} must deny all client read/write`);
  }

  for (const col of [
    "teachers",
    "concessions",
    "parent_messages",
    "homework_submissions",
    "password_reset_requests",
    "password_reset_history",
    "leave_requests",
    "admin_notifications",
    "payment_orders",
    "bank_accounts",
    "salary_reports",
    "students",
    "parent_student_links",
    "transport_trips",
    "transport_trip_stops"
  ]) {
    const block = getMatchBlock(col);
    assert.match(block, /allow write:\s*if false;/, `${col} must deny all client writes`);
  }
});

test("bank_accounts is admin-only and roles doc read is scoped to caller role or admin", () => {
  const bankBlock = getMatchBlock("bank_accounts");
  assert.equal(bankBlock.includes("isAccountant()"), false);
  assert.equal(bankBlock.includes("isPrincipal()"), false);
  assert.match(bankBlock, /allow read:\s*if isAdmin\(\);/);

  const rolesBlock = getMatchBlock("roles");
  assert.equal(rolesBlock.includes("allow read: if signedIn()"), false);
  assert.match(rolesBlock, /effectiveRole\(\) == roleId/);
});
