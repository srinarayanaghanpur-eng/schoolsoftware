import test from "node:test";
import assert from "node:assert/strict";
import { partitionStaffDirectory } from "./staffDirectoryHelpers";

const SENSITIVE_KEYS = [
  "internalEmail",
  "password",
  "passwordHash",
  "aadhaarNumber",
  "aadhaarBlindIndex",
];

function assertNoSensitiveFields(rows: Array<Record<string, unknown>>): void {
  for (const row of rows) {
    for (const key of SENSITIVE_KEYS) {
      assert.equal(
        Object.prototype.hasOwnProperty.call(row, key),
        false,
        `${key} should be stripped`,
      );
    }
  }
}

function names(rows: Array<Record<string, unknown>>): unknown[] {
  return rows.map((row) => row.fullName);
}

test("routes teachers, drivers, and office staff into strict buckets", () => {
  const result = partitionStaffDirectory({
    teachersDocs: [
      {
        uid: "t1",
        fullName: "Alice Teacher",
        role: "teacher",
        subject: "Mathematics",
        internalEmail: "alice@internal",
        password: "secret",
      },
      {
        uid: "d1",
        fullName: "Bob Driver",
        role: "driver",
        employeeId: "E-D1",
        designation: "Bus Driver",
      },
      {
        uid: "s1",
        fullName: "Cara Clerk",
        designation: "Office Clerk",
        employeeId: "E-S1",
        aadhaarNumber: "1234",
      },
    ],
    driversDocs: [
      {
        uid: "d1",
        fullName: "Bob Driver",
        driverId: "drv-1",
        employeeId: "E-D1",
        phone: "555",
      },
    ],
    officeUserDocs: [
      {
        uid: "s1",
        fullName: "Cara Clerk",
        email: "cara@example.com",
        employeeId: "E-S1",
        passwordHash: "hash",
      },
    ],
    teacherUserDocs: [],
    driverUserDocs: [],
  });

  assert.deepEqual(names(result.teachers), ["Alice Teacher"]);
  assert.deepEqual(names(result.drivers), ["Bob Driver"]);
  assert.deepEqual(names(result.office), ["Cara Clerk"]);
  assert.deepEqual(result.other, []);

  assert.equal(result.drivers.length, 1);
  assert.equal(result.drivers[0].driverId, "drv-1");
  assert.equal(result.drivers[0].phone, "555");

  assert.equal(result.office.length, 1);
  assert.equal(result.office[0].email, "cara@example.com");

  assertNoSensitiveFields([
    ...result.teachers,
    ...result.drivers,
    ...result.office,
    ...result.other,
  ]);
});

test("deduplicates driver records and merges driver logins once", () => {
  const result = partitionStaffDirectory({
    teachersDocs: [{ uid: "t1", fullName: "A Teacher", role: "teacher" }],
    driversDocs: [
      { driverId: "drv-z", uid: "u-z", fullName: "Zed Driver" },
      { driverId: "drv-z", fullName: "Zed Driver", phone: "999", password: "secret" },
      { uid: "u-a", driverId: "drv-a", fullName: "Abe Driver" },
    ],
    officeUserDocs: [],
    teacherUserDocs: [],
    driverUserDocs: [
      { uid: "u-z", fullName: "Zed Driver", password: "secret" },
      { uid: "u-z", fullName: "Zed Driver", email: "zed@example.com", loginLinked: false },
      { uid: "u-new", fullName: "Cara Driver", role: "driver" },
    ],
  });

  assert.equal(result.drivers.length, 3);
  assert.deepEqual(names(result.drivers), ["Abe Driver", "Cara Driver", "Zed Driver"]);

  const zed = result.drivers.find((row) => row.fullName === "Zed Driver");
  assert.ok(zed);
  assert.equal(zed.loginLinked, true);
  assert.equal(zed.phone, "999");
  assert.equal(zed.email, "zed@example.com");
  assert.equal(zed.driverId, "drv-z");

  const cara = result.drivers.find((row) => row.fullName === "Cara Driver");
  assert.ok(cara);
  assert.equal(cara.loginLinked, true);

  assertNoSensitiveFields(result.drivers);
});

test("routes teacher accounts without a matching teacher record into other", () => {
  const result = partitionStaffDirectory({
    teachersDocs: [
      {
        uid: "t-match",
        fullName: "Matched Teacher",
        role: "teacher",
        employeeId: "E-T1",
      },
    ],
    driversDocs: [],
    officeUserDocs: [],
    teacherUserDocs: [
      {
        uid: "t-match",
        fullName: "Matched Teacher",
        email: "matched@example.com",
        password: "secret",
      },
      {
        uid: "t-orphan",
        fullName: "Orphan Teacher",
        email: "orphan@example.com",
        aadhaarNumber: "1111",
      },
      {
        email: "orphan-by-email@example.com",
        fullName: "Email Only Teacher",
        internalEmail: "internal@example.com",
      },
    ],
    driverUserDocs: [],
  });

  assert.deepEqual(names(result.teachers), ["Matched Teacher"]);
  assert.equal(result.teachers.length, 1);
  assert.equal(result.other.length, 2);
  assert.deepEqual(names(result.other), ["Email Only Teacher", "Orphan Teacher"]);
  assertNoSensitiveFields(result.other);
});

test("strips sensitive fields from every routed group", () => {
  const sensitive = {
    internalEmail: "internal@example.com",
    password: "secret",
    passwordHash: "hash",
    aadhaarNumber: "1234",
    aadhaarBlindIndex: "blind",
  };

  const result = partitionStaffDirectory({
    teachersDocs: [{ uid: "t1", fullName: "Teacher", role: "teacher", ...sensitive }],
    driversDocs: [{ uid: "d1", fullName: "Driver", driverId: "drv-1", ...sensitive }],
    officeUserDocs: [{ uid: "o1", fullName: "Office", ...sensitive }],
    teacherUserDocs: [{ uid: "t-orphan", fullName: "Orphan Teacher", ...sensitive }],
    driverUserDocs: [{ uid: "d2", fullName: "Driver Login", ...sensitive }],
  });

  assertNoSensitiveFields(result.teachers);
  assertNoSensitiveFields(result.drivers);
  assertNoSensitiveFields(result.office);
  assertNoSensitiveFields(result.other);
  assert.equal(result.other.length, 1);
});
