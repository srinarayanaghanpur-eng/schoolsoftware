import test from "node:test";
import assert from "node:assert/strict";
import { hasSecondFactorAuth, satisfiesMfaPolicy, verifyAppCheckRequest } from "./appCheckAndMfa";

function withEnv(vars: Record<string, string | undefined>, fn: () => void | Promise<void>) {
  const prev: Record<string, string | undefined> = {};
  for (const k of Object.keys(vars)) {
    prev[k] = process.env[k];
    if (vars[k] === undefined) delete process.env[k];
    else process.env[k] = vars[k];
  }
  const restore = () => {
    for (const k of Object.keys(vars)) {
      if (prev[k] === undefined) delete process.env[k];
      else process.env[k] = prev[k];
    }
  };
  const out = fn();
  if (out && typeof (out as Promise<void>).then === "function") {
    return (out as Promise<void>).finally(restore);
  }
  restore();
  return out;
}

test("MFA policy allows non-enforced mode and enforces 2FA for privileged roles when enabled", () => {
  const tokenNoMfa = { firebase: { identities: {}, sign_in_provider: "password" } };
  const tokenWithTotp = { firebase: { identities: {}, sign_in_provider: "password", sign_in_second_factor: "totp" } };

  assert.equal(hasSecondFactorAuth(tokenNoMfa), false);
  assert.equal(hasSecondFactorAuth(tokenWithTotp), true);

  withEnv({ ENFORCE_ADMIN_MFA: undefined }, () => {
    assert.equal(satisfiesMfaPolicy(tokenNoMfa, "super_admin"), true);
  });

  withEnv({ ENFORCE_ADMIN_MFA: "true", MFA_REQUIRED_ROLES: undefined }, () => {
    assert.equal(satisfiesMfaPolicy(tokenNoMfa, "super_admin"), false);
    assert.equal(satisfiesMfaPolicy(tokenNoMfa, "accountant"), false);
    assert.equal(satisfiesMfaPolicy(tokenNoMfa, "teacher"), true);
    assert.equal(satisfiesMfaPolicy(tokenWithTotp, "super_admin"), true);
  });
});

test("verifyAppCheckRequest rejects missing header when ENFORCE_APP_CHECK=true and passes when disabled", async () => {
  await withEnv({ ENFORCE_APP_CHECK: undefined }, async () => {
    const req = new Request("https://erp.school.in/api/login-id/check");
    const res = await verifyAppCheckRequest(req);
    assert.equal(res.ok, true);
  });

  await withEnv({ ENFORCE_APP_CHECK: "true" }, async () => {
    const req = new Request("https://erp.school.in/api/login-id/check");
    const res = await verifyAppCheckRequest(req);
    assert.equal(res.ok, false);
    if (!res.ok) assert.equal(res.status, 401);
  });
});
