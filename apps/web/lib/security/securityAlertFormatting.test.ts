import test from "node:test";
import assert from "node:assert/strict";
import {
  extractRequestIpAndLocation,
  formatSecurityAlertMessage,
  formatSecurityEventTitle,
  isPrivateOrLocalIp
} from "./securityAlertFormatting";

test("formatSecurityEventTitle turns internal event keys into plain titles", () => {
  assert.equal(formatSecurityEventTitle("security.role_changed"), "User Role Changed");
  assert.equal(formatSecurityEventTitle("backup.created"), "Database Backup Downloaded");
  assert.equal(formatSecurityEventTitle("security.biometric_secret_rejected"), "Biometric Webhook Rejected");
  assert.equal(formatSecurityEventTitle("security.custom_event_triggered"), "Custom Event Triggered");
});

test("extractRequestIpAndLocation reads Vercel and Cloudflare IP + location headers", () => {
  const vercelHeaders = new Headers({
    "x-forwarded-for": "103.21.125.77, 10.0.0.1",
    "x-vercel-ip-city": "Hyderabad",
    "x-vercel-ip-country-region": "TG",
    "x-vercel-ip-country": "IN"
  });

  const info = extractRequestIpAndLocation(vercelHeaders);
  assert.equal(info.ipAddress, "103.21.125.77");
  assert.equal(info.location, "Hyderabad, TG, India");

  const encodedCityHeaders = new Headers({
    "cf-connecting-ip": "198.51.100.24",
    "cf-ipcity": "Ghanpur%20Station",
    "cf-ipcountry": "IN"
  });
  const cfInfo = extractRequestIpAndLocation(encodedCityHeaders);
  assert.equal(cfInfo.ipAddress, "198.51.100.24");
  assert.equal(cfInfo.location, "Ghanpur Station, India");
});

test("isPrivateOrLocalIp identifies loopback and RFC1918 addresses as Local Network", () => {
  assert.equal(isPrivateOrLocalIp("127.0.0.1"), true);
  assert.equal(isPrivateOrLocalIp("::ffff:127.0.0.1"), true);
  assert.equal(isPrivateOrLocalIp("192.168.1.25"), true);
  assert.equal(isPrivateOrLocalIp("10.12.0.5"), true);
  assert.equal(isPrivateOrLocalIp("103.21.125.77"), false);

  const localInfo = extractRequestIpAndLocation(new Headers({ "x-forwarded-for": "::ffff:127.0.0.1" }));
  assert.equal(localInfo.ipAddress, "127.0.0.1");
  assert.equal(localInfo.location, "Local Network");
});

test("formatSecurityAlertMessage builds simple template with role, name, who, why, and IP + location without raw IDs", () => {
  const html = formatSecurityAlertMessage({
    event: "security.role_changed",
    severity: "critical",
    actorName: "Principal Rao",
    actorRole: "super_admin",
    summary: "Changed Kiran Verma's role from Teacher to Admin.",
    ipAddress: "103.21.125.77",
    location: "Hyderabad, TG, India"
  });

  assert.equal(
    html,
    [
      "<b>🚨 Critical Security Alert</b>",
      "<b>What:</b> User Role Changed",
      "<b>Who:</b> Principal Rao (Super Admin)",
      "<b>Why:</b> Changed Kiran Verma's role from Teacher to Admin.",
      "<b>IP:</b> 103.21.125.77 (Hyderabad, TG, India)"
    ].join("\n")
  );
});

test("formatSecurityAlertMessage strips raw UIDs and formats unauthenticated actors cleanly", () => {
  const rawUidMsg = formatSecurityAlertMessage({
    event: "security.user_deleted",
    severity: "high",
    actorName: "yk8j2SnjNqqRlYk4PgWU",
    actorRole: "admin",
    summary: "Ravi Kumar (Teacher) account was permanently deleted.",
    ipAddress: "203.0.113.10",
    location: "Location unavailable"
  });

  assert.equal(rawUidMsg.includes("yk8j2SnjNqqRlYk4PgWU"), false);
  assert.equal(rawUidMsg.includes("<b>Who:</b> Admin"), true);
  assert.equal(rawUidMsg.includes("<b>IP:</b> 203.0.113.10 (Location unavailable)"), true);

  const biometricMsg = formatSecurityAlertMessage({
    event: "security.biometric_secret_rejected",
    severity: "high",
    actorName: "Biometric Device",
    actorRole: "unauthenticated",
    summary: "Biometric webhook rejected due to an invalid API secret.",
    ipAddress: "203.0.113.45",
    location: "Bengaluru, KA, India"
  });

  assert.equal(biometricMsg.includes("<b>Who:</b> Biometric Device (Unauthenticated)"), true);
  assert.equal(biometricMsg.includes("<b>IP:</b> 203.0.113.45 (Bengaluru, KA, India)"), true);
});
