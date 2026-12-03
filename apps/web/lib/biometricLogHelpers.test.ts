import assert from "node:assert/strict";
import test from "node:test";
import {
  enrichBiometricLogs,
  sanitizeBiometricLog,
  summarizeBiometricLogs,
  type BiometricStaffIndexEntry,
} from "./biometricLogHelpers";

test("sanitizeBiometricLog strips secret and sensitive keys case-insensitively", () => {
  const raw = {
    id: "log-1",
    biometricUserId: "EMP001",
    staffName: "Aarav Sharma",
    deviceSerial: "ESSL-001",
    punchTime: "2026-05-19T09:05:00+05:30",
    punchType: "check_in",
    verificationMethod: "FACE",
    processed: 1,
    schoolId: "school-1",
    createdAt: "2026-05-19T09:06:00+05:30",
    biometricApiSecret: "biometric-api-secret-value",
    BIOMETRICAPISECRET: "uppercase-biometric-secret-value",
    secret: "generic-secret-value",
    webhookSecret: "webhook-secret-value",
    apiSecret: "api-secret-value",
    password: "password-value",
    token: "token-value",
    internalEmail: "internal@example.com",
    aadhaarNumber: "1234-5678-9012",
  };

  const sanitized = sanitizeBiometricLog(raw);

  assert.deepEqual(sanitized, {
    id: "log-1",
    biometricUserId: "EMP001",
    staffName: "Aarav Sharma",
    deviceSerial: "ESSL-001",
    punchTime: "2026-05-19T09:05:00+05:30",
    punchDate: "2026-05-19",
    punchType: "CHECK-IN",
    verificationMethod: "face",
    processed: true,
    schoolId: "school-1",
    createdAt: "2026-05-19T09:06:00+05:30",
  });

  assert.deepEqual(Object.keys(sanitized).sort(), [
    "biometricUserId",
    "createdAt",
    "deviceSerial",
    "id",
    "processed",
    "punchDate",
    "punchTime",
    "punchType",
    "schoolId",
    "staffName",
    "verificationMethod",
  ]);

  const serialized = JSON.stringify(sanitized);
  for (const value of [
    "biometric-api-secret-value",
    "uppercase-biometric-secret-value",
    "generic-secret-value",
    "webhook-secret-value",
    "api-secret-value",
    "password-value",
    "token-value",
    "internal@example.com",
    "1234-5678-9012",
  ]) {
    assert.equal(serialized.includes(value), false);
  }
});

test("sanitizeBiometricLog normalizes punch types and derives the punch date", () => {
  assert.equal(sanitizeBiometricLog({ punchType: "checkout" }).punchType, "CHECK-OUT");
  assert.equal(sanitizeBiometricLog({ punchType: "CHECK OUT" }).punchType, "CHECK-OUT");
  assert.equal(sanitizeBiometricLog({ punchType: "in" }).punchType, "CHECK-IN");
  assert.equal(sanitizeBiometricLog({ punchType: "something-else" }).punchType, "PUNCH");
  assert.equal(
    sanitizeBiometricLog({ punchTime: "2026-06-01T18:30:00+05:30" }).punchDate,
    "2026-06-01"
  );
  assert.equal(sanitizeBiometricLog({ processed: "false" }).processed, false);
});

test("enrichBiometricLogs matches teachers, drivers, and support staff by biometric user ID", () => {
  const staffIndex: BiometricStaffIndexEntry[] = [
    {
      id: "teacher-1",
      biometricUserId: " T-100 ",
      staffName: "Teacher One",
      staffCategory: "teacher",
      designation: "Math Teacher",
    },
    {
      id: "driver-1",
      biometricUserId: "D-200",
      staffName: "Driver One",
      staffCategory: "driver",
      designation: "Bus Driver",
    },
    {
      id: "support-1",
      biometricUserId: "S-300",
      staffName: "Support One",
      staffCategory: "support",
      designation: "Clerk",
    },
  ];

  const enriched = enrichBiometricLogs(
    [
      { id: "log-1", biometricUserId: "t-100" },
      { id: "log-2", biometricUserId: "D-200" },
      { id: "log-3", biometricUserId: " s-300 " },
    ],
    staffIndex
  );

  assert.deepEqual(
    enriched.map((log) => ({
      matchedStaffId: log.matchedStaffId,
      matchedStaffName: log.matchedStaffName,
      staffCategory: log.staffCategory,
      designation: log.designation,
      isMapped: log.isMapped,
    })),
    [
      {
        matchedStaffId: "teacher-1",
        matchedStaffName: "Teacher One",
        staffCategory: "teacher",
        designation: "Math Teacher",
        isMapped: true,
      },
      {
        matchedStaffId: "driver-1",
        matchedStaffName: "Driver One",
        staffCategory: "driver",
        designation: "Bus Driver",
        isMapped: true,
      },
      {
        matchedStaffId: "support-1",
        matchedStaffName: "Support One",
        staffCategory: "support",
        designation: "Clerk",
        isMapped: true,
      },
    ]
  );
});

test("enrichBiometricLogs falls back to employee ID and then record ID", () => {
  const staffIndex: BiometricStaffIndexEntry[] = [
    {
      id: "teacher-employee",
      biometricUserId: "BIO-ONLY",
      employeeId: "EMP-FALLBACK",
      staffName: "Fallback Teacher",
      staffCategory: "teacher",
    },
    {
      id: "ID-ONLY",
      staffName: "Id Match",
      role: "clerk",
    },
  ];

  const [byEmployeeId, byId] = enrichBiometricLogs(
    [
      { biometricUserId: " emp-fallback " },
      { biometricUserId: "id-only" },
    ],
    staffIndex
  );

  assert.equal(byEmployeeId.matchedStaffId, "teacher-employee");
  assert.equal(byEmployeeId.matchedStaffName, "Fallback Teacher");
  assert.equal(byEmployeeId.staffCategory, "teacher");
  assert.equal(byEmployeeId.isMapped, true);

  assert.equal(byId.matchedStaffId, "ID-ONLY");
  assert.equal(byId.matchedStaffName, "Id Match");
  assert.equal(byId.staffCategory, "support");
  assert.equal(byId.isMapped, true);
});

test("enrichBiometricLogs prefers an exact biometric user ID match over employee ID", () => {
  const enriched = enrichBiometricLogs(
    [{ biometricUserId: "EMP-DUP" }],
    [
      { id: "biometric-match", biometricUserId: "EMP-DUP", staffName: "Biometric Match" },
      { id: "employee-match", employeeId: "EMP-DUP", staffName: "Employee Match" },
    ]
  );

  assert.equal(enriched[0].matchedStaffId, "biometric-match");
  assert.equal(enriched[0].matchedStaffName, "Biometric Match");
});

test("enrichBiometricLogs marks unmatched logs as unmapped", () => {
  const enriched = enrichBiometricLogs(
    [
      { id: "log-1", biometricUserId: "UNKNOWN-1" },
      { id: "log-2", biometricUserId: "UNKNOWN-2" },
      { id: "log-3", biometricUserId: "   " },
    ],
    [
      {
        id: "teacher-1",
        biometricUserId: "T-100",
        staffName: "Teacher One",
        staffCategory: "teacher",
      },
    ]
  );

  for (const log of enriched) {
    assert.equal(log.isMapped, false);
    assert.equal(log.staffCategory, "unmapped");
    assert.equal(log.matchedStaffId, "");
    assert.equal(log.matchedStaffName, "");
    assert.equal(log.designation, "");
  }
});

test("summarizeBiometricLogs reports totals, processed counts, categories, and unmapped IDs", () => {
  const enriched = enrichBiometricLogs(
    [
      { biometricUserId: "T-100", processed: true },
      { biometricUserId: "D-200", processed: false },
      { biometricUserId: "S-300", processed: true },
      { biometricUserId: "UNK-2", processed: false },
      { biometricUserId: "UNK-1", processed: true },
      { biometricUserId: "UNK-1", processed: false },
    ],
    [
      { id: "teacher-1", biometricUserId: "T-100", staffCategory: "teacher" },
      { id: "driver-1", biometricUserId: "D-200", staffCategory: "driver" },
      { id: "support-1", biometricUserId: "S-300", staffCategory: "support" },
    ]
  );

  assert.deepEqual(summarizeBiometricLogs(enriched), {
    total: 6,
    mapped: 3,
    unmapped: 3,
    processed: 3,
    pending: 3,
    teachersCount: 1,
    driversCount: 1,
    supportCount: 1,
    unmappedIds: ["UNK-1", "UNK-2"],
  });
});

test("summarizeBiometricLogs handles an empty log list", () => {
  assert.deepEqual(summarizeBiometricLogs([]), {
    total: 0,
    mapped: 0,
    unmapped: 0,
    processed: 0,
    pending: 0,
    teachersCount: 0,
    driversCount: 0,
    supportCount: 0,
    unmappedIds: [],
  });
});
