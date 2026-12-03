import { classifyStaffCategory, type StaffLike } from "./staffCategory";

type Row = Record<string, unknown>;

export type StaffDirectoryInput = {
  teachersDocs: Row[];
  driversDocs: Row[];
  officeUserDocs: Row[];
  teacherUserDocs: Row[];
  driverUserDocs: Row[];
};

export type StaffDirectoryPartition = {
  teachers: Row[];
  drivers: Row[];
  office: Row[];
  other: Row[];
};

const SENSITIVE_KEYS = new Set([
  "internalemail",
  "password",
  "passwordhash",
  "aadhaarnumber",
  "aadhaarblindindex",
]);

const TEACHER_IDENTITY_KEYS = ["uid", "employeeId", "email"] as const;
const DRIVER_IDENTITY_KEYS = ["uid", "driverId", "employeeId"] as const;
const OFFICE_IDENTITY_KEYS = ["uid", "employeeId", "email"] as const;

function toText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

function sanitizeRow(row: Row): Row {
  const clean: Row = {};
  for (const [key, value] of Object.entries(row)) {
    if (SENSITIVE_KEYS.has(key.toLowerCase())) continue;
    clean[key] = value;
  }
  return clean;
}

function identityValues(row: Row, keys: readonly string[]): string[] {
  const values: string[] = [];
  for (const key of keys) {
    const value = toText(row[key]);
    if (value) values.push(value);
  }
  return values;
}

function rowsShareIdentity(left: Row, right: Row, keys: readonly string[]): boolean {
  const rightValues = new Set(identityValues(right, keys));
  if (rightValues.size === 0) return false;
  return identityValues(left, keys).some((value) => rightValues.has(value));
}

function fillMissing(target: Row, source: Row): void {
  for (const [key, value] of Object.entries(source)) {
    const current = target[key];
    if (current === undefined || current === null || current === "") {
      target[key] = value;
    }
  }
}

function upsertRow(
  rows: Row[],
  row: Row,
  keys: readonly string[],
  onMerged?: (row: Row) => void,
): void {
  const matches: number[] = [];
  rows.forEach((existing, index) => {
    if (rowsShareIdentity(existing, row, keys)) matches.push(index);
  });

  if (matches.length === 0) {
    const next = { ...row };
    onMerged?.(next);
    rows.push(next);
    return;
  }

  const target = rows[matches[0]];
  fillMissing(target, row);
  for (let index = matches.length - 1; index >= 1; index -= 1) {
    fillMissing(target, rows[matches[index]]);
    rows.splice(matches[index], 1);
  }
  onMerged?.(target);
}

function sortKey(row: Row): string {
  for (const field of ["fullName", "name", "displayName", "employeeId"]) {
    const value = toText(row[field]);
    if (value) return value.toLowerCase();
  }
  return "";
}

function sortRows(rows: Row[]): Row[] {
  return rows.sort((left, right) => {
    const leftKey = sortKey(left);
    const rightKey = sortKey(right);
    if (leftKey < rightKey) return -1;
    if (leftKey > rightKey) return 1;
    return 0;
  });
}

export function partitionStaffDirectory(input: StaffDirectoryInput): StaffDirectoryPartition {
  const teachers: Row[] = [];
  const drivers: Row[] = [];
  const office: Row[] = [];
  const other: Row[] = [];

  for (const raw of input.driversDocs) {
    upsertRow(drivers, sanitizeRow(raw), DRIVER_IDENTITY_KEYS);
  }

  for (const raw of input.officeUserDocs) {
    upsertRow(office, sanitizeRow(raw), OFFICE_IDENTITY_KEYS);
  }

  for (const raw of input.teachersDocs) {
    const row = sanitizeRow(raw);
    const category = classifyStaffCategory(row as StaffLike);

    if (category === "driver") {
      upsertRow(drivers, row, DRIVER_IDENTITY_KEYS);
    } else if (category === "support") {
      upsertRow(office, row, OFFICE_IDENTITY_KEYS);
    } else {
      upsertRow(teachers, row, TEACHER_IDENTITY_KEYS);
    }
  }

  for (const raw of input.driverUserDocs) {
    upsertRow(drivers, sanitizeRow(raw), DRIVER_IDENTITY_KEYS, (row) => {
      row.loginLinked = true;
    });
  }

  for (const raw of input.teacherUserDocs) {
    const row = sanitizeRow(raw);
    const hasTeacherRecord = teachers.some((teacher) =>
      rowsShareIdentity(teacher, row, TEACHER_IDENTITY_KEYS),
    );
    if (!hasTeacherRecord) {
      upsertRow(other, row, TEACHER_IDENTITY_KEYS);
    }
  }

  return {
    teachers: sortRows(teachers),
    drivers: sortRows(drivers),
    office: sortRows(office),
    other: sortRows(other),
  };
}
