import test from "node:test";
import assert from "node:assert/strict";
import { checkApiMutationOrigin } from "./originGuard";

test("allows GET requests without Origin", () => {
  const res = checkApiMutationOrigin({
    method: "GET",
    headers: new Headers({ host: "erp.school.in" })
  });
  assert.equal(res.allowed, true);
});

test("allows same-origin browser POST", () => {
  const res = checkApiMutationOrigin({
    method: "POST",
    headers: new Headers({
      host: "erp.school.in",
      "x-forwarded-proto": "https",
      origin: "https://erp.school.in"
    })
  });
  assert.equal(res.allowed, true);
});

test("blocks cross-origin browser POST", () => {
  const res = checkApiMutationOrigin({
    method: "POST",
    headers: new Headers({
      host: "erp.school.in",
      "x-forwarded-proto": "https",
      origin: "https://evil.example.com"
    })
  });
  assert.equal(res.allowed, false);
});

test("allows mobile and desktop Bearer mutations without Origin header", () => {
  const res = checkApiMutationOrigin({
    method: "POST",
    headers: new Headers({
      host: "erp.school.in",
      authorization: "Bearer eyJhbGciOiJSUzI1NiJ9.payload.sig",
      "x-erp-desktop": "1"
    }),
    hasSessionCookie: true
  });
  assert.equal(res.allowed, true);
});

test("allows server-to-server webhook mutations with secret header", () => {
  const res = checkApiMutationOrigin({
    method: "POST",
    headers: new Headers({
      host: "erp.school.in",
      "x-biometric-secret": "secret-123"
    })
  });
  assert.equal(res.allowed, true);
});

test("blocks cookie-authenticated mutation missing both Origin and valid Referer", () => {
  const res = checkApiMutationOrigin({
    method: "DELETE",
    headers: new Headers({
      host: "erp.school.in",
      "x-forwarded-proto": "https"
    }),
    hasSessionCookie: true
  });
  assert.equal(res.allowed, false);
});

test("allows Expo Web cross-origin Bearer mutations when listed in ALLOWED_ORIGINS", () => {
  const prev = process.env.ALLOWED_ORIGINS;
  try {
    delete process.env.ALLOWED_ORIGINS;
    const blocked = checkApiMutationOrigin({
      method: "POST",
      headers: new Headers({
        host: "erp.school.in",
        origin: "https://mobile.school.in",
        authorization: "Bearer tok"
      })
    });
    assert.equal(blocked.allowed, false);

    process.env.ALLOWED_ORIGINS = "https://mobile.school.in, http://localhost:8081";
    const allowed = checkApiMutationOrigin({
      method: "POST",
      headers: new Headers({
        host: "erp.school.in",
        origin: "https://mobile.school.in",
        authorization: "Bearer tok"
      })
    });
    assert.equal(allowed.allowed, true);
  } finally {
    if (prev === undefined) delete process.env.ALLOWED_ORIGINS;
    else process.env.ALLOWED_ORIGINS = prev;
  }
});
