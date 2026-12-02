import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { matchAuthorizedTelegramMapping, verifyTelegramInitData, verifyTelegramWebhookSecret } from "./telegramAuth";
import type { TelegramSettingsRecord } from "./telegramTypes";

function signTelegramInitData(fields: Record<string, string>, botToken: string): string {
  const entries = Object.entries(fields).sort(([a], [b]) => a.localeCompare(b));
  const checkString = entries.map(([k, v]) => `${k}=${v}`).join("\n");
  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest();
  const hash = createHmac("sha256", secretKey).update(checkString).digest("hex");
  const params = new URLSearchParams({ ...fields, hash });
  return params.toString();
}

test("verifyTelegramInitData verifies valid WebAppData HMAC-SHA256 signatures and rejects tampering/expiry", () => {
  const botToken = "7123456:AAHTestTokenForUnitVerification";
  const nowSec = 1_750_000_000;
  const userJson = JSON.stringify({ id: 987654321, username: "PrincipalAdmin", first_name: "Sri" });

  const valid = signTelegramInitData(
    {
      auth_date: String(nowSec - 60),
      query_id: "AAHdF6IQAAAAAN0XohDhrOrc",
      user: userJson
    },
    botToken
  );

  const okRes = verifyTelegramInitData(valid, botToken, { nowSeconds: nowSec });
  assert.equal(okRes.ok, true);
  if (okRes.ok) {
    assert.equal(okRes.user.id, 987654321);
    assert.equal(okRes.user.username, "PrincipalAdmin");
  }

  // Tampered payload
  const tampered = valid.replace("987654321", "987654322");
  assert.equal(verifyTelegramInitData(tampered, botToken, { nowSeconds: nowSec }).ok, false);

  // Wrong token
  assert.equal(verifyTelegramInitData(valid, "999999:WrongToken", { nowSeconds: nowSec }).ok, false);

  // Expired auth_date
  const expired = signTelegramInitData({ auth_date: String(nowSec - 100_000), user: userJson }, botToken);
  assert.equal(verifyTelegramInitData(expired, botToken, { nowSeconds: nowSec, maxAgeSeconds: 86_400 }).ok, false);
});

test("verifyTelegramWebhookSecret performs strict constant-time secret comparison", () => {
  assert.equal(verifyTelegramWebhookSecret("secret-12345", "secret-12345"), true);
  assert.equal(verifyTelegramWebhookSecret("secret-12346", "secret-12345"), false);
  assert.equal(verifyTelegramWebhookSecret(null, "secret-12345"), false);
  assert.equal(verifyTelegramWebhookSecret("", ""), false);
});

test("matchAuthorizedTelegramMapping blocks unauthorized chats and unmapped accounts", () => {
  const baseSettings: TelegramSettingsRecord = {
    enabled: true,
    botToken: "123:ABC",
    webhookSecret: "sec",
    miniAppUrl: "https://snhssoftware.vercel.app",
    adminChatIds: ["111222333"],
    usernameMappings: [
      { telegramUserId: "", telegramUsername: "snhs_admin", erpUid: "uid_super", erpRole: "super_admin", erpName: "Director" }
    ],
    alerts: {
      concession: true,
      receipt_cancel: true,
      payroll_unlock: true,
      password_override: true,
      attendance_override: true,
      leave_request: true,
      change_request: true
    }
  };

  // Valid admin
  const ok = matchAuthorizedTelegramMapping({
    settings: baseSettings,
    chatId: "111222333",
    telegramUserId: "111222333",
    telegramUsername: "@SNHS_Admin"
  });
  assert.equal(ok.ok, true);

  // Wrong chat ID
  assert.equal(
    matchAuthorizedTelegramMapping({
      settings: baseSettings,
      chatId: "999888777",
      telegramUserId: "999888777",
      telegramUsername: "snhs_admin"
    }).ok,
    false
  );

  // Authorized chat ID but unmapped user
  assert.equal(
    matchAuthorizedTelegramMapping({
      settings: baseSettings,
      chatId: "111222333",
      telegramUserId: "111222333",
      telegramUsername: "random_teacher"
    }).ok,
    false
  );

  // Disabled settings
  assert.equal(
    matchAuthorizedTelegramMapping({
      settings: { ...baseSettings, enabled: false },
      chatId: "111222333",
      telegramUserId: "111222333",
      telegramUsername: "snhs_admin"
    }).ok,
    false
  );
});
