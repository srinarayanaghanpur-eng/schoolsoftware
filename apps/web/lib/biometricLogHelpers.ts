export type BiometricStaffIndexEntry = {
  id?: string;
  employeeId?: string;
  biometricUserId?: string;
  staffName?: string;
  fullName?: string;
  name?: string;
  staffCategory?: string;
  category?: string;
  designation?: string;
  role?: string;
  staffRole?: string;
  driverId?: string;
  department?: string;
  subject?: string;
};

type SanitizedBiometricLog = {
  id: string;
  biometricUserId: string;
  staffName: string;
  deviceSerial: string;
  punchTime: string;
  punchDate: string;
  punchType: "CHECK-IN" | "CHECK-OUT" | "PUNCH";
  verificationMethod: string;
  processed: boolean;
  schoolId: string;
  createdAt: string;
};

export type EnrichedBiometricLog = SanitizedBiometricLog & {
  matchedStaffId: string;
  matchedStaffName: string;
  staffCategory: "teacher" | "driver" | "support" | "unmapped";
  designation: string;
  isMapped: boolean;
};

export type BiometricLogSummary = {
  total: number;
  mapped: number;
  unmapped: number;
  processed: number;
  pending: number;
  teachersCount: number;
  driversCount: number;
  supportCount: number;
  unmappedIds: string[];
};

const DRIVER_KEYWORDS =
  /\b(driver|bus\s*driver|cab\s*driver|van\s*driver|driving|transport|conductor|route)\b/i;

const SUPPORT_KEYWORDS =
  /\b(peon|watchman|guard|security|ayah|aaya|attender|cleaner|sweeper|helper|clerk|accountant|receptionist|office|admin|support|principal|librarian|lab\s*assistant)\b/i;

const SENSITIVE_KEYS = new Set([
  "biometricapisecret",
  "secret",
  "webhooksecret",
  "apisecret",
  "password",
  "token",
  "internalemail",
  "aadhaarnumber",
]);

function toText(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function toBoolean(value: unknown): boolean {
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    return normalized !== "" && normalized !== "false" && normalized !== "0" && normalized !== "no";
  }
  return Boolean(value);
}

function firstText(source: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = source[key];
    if (value !== undefined && value !== null && value !== "") {
      return toText(value).trim();
    }
  }
  return "";
}

function normalizePunchType(value: unknown): "CHECK-IN" | "CHECK-OUT" | "PUNCH" {
  const normalized = toText(value).trim().toUpperCase().replace(/[\s_]+/g, "-");
  if (
    normalized === "OUT" ||
    normalized === "CHECKOUT" ||
    normalized === "CHECK-OUT" ||
    (normalized.includes("CHECK") && normalized.includes("OUT"))
  ) {
    return "CHECK-OUT";
  }
  if (
    normalized === "IN" ||
    normalized === "CHECKIN" ||
    normalized === "CHECK-IN" ||
    (normalized.includes("CHECK") && normalized.includes("IN"))
  ) {
    return "CHECK-IN";
  }
  return "PUNCH";
}

function normalizePunchDate(value: unknown, punchTime: string): string {
  const provided = toText(value).trim();
  if (provided) {
    const match = provided.match(/^(\d{4}-\d{2}-\d{2})/);
    return match ? match[1] : provided;
  }

  const time = punchTime.trim();
  const match = time.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];

  const parsed = new Date(time);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return "";
}

function normalizeKey(value: unknown): string {
  return toText(value).trim().toLowerCase();
}

function resolveStaffCategory(entry: BiometricStaffIndexEntry): "teacher" | "driver" | "support" {
  const explicit = normalizeKey(entry.staffCategory ?? entry.category);
  if (explicit === "driver") return "driver";
  if (explicit === "support") return "support";
  if (explicit === "teacher") return "teacher";

  const role = normalizeKey(entry.role ?? entry.staffRole);
  if (role === "driver" || normalizeKey(entry.driverId)) return "driver";

  if (
    role === "support" ||
    role === "accountant" ||
    role === "admin" ||
    role === "super_admin" ||
    role === "principal" ||
    role === "settings_manager"
  ) {
    return "support";
  }

  const descriptors = [entry.designation, entry.department, entry.subject, entry.role, entry.staffRole]
    .map((value) => toText(value).trim())
    .filter(Boolean)
    .join(" ");

  if (DRIVER_KEYWORDS.test(descriptors)) return "driver";
  if (SUPPORT_KEYWORDS.test(descriptors)) return "support";

  return "teacher";
}

export function sanitizeBiometricLog(raw: Record<string, unknown>): SanitizedBiometricLog {
  const source: Record<string, unknown> =
    raw && typeof raw === "object" ? raw : {};

  const safeSource: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(source)) {
    if (!SENSITIVE_KEYS.has(key.trim().toLowerCase())) {
      safeSource[key] = value;
    }
  }

  const punchTime = firstText(safeSource, ["punchTime", "timestamp", "punchTimestamp"]);

  return {
    id: firstText(safeSource, ["id"]),
    biometricUserId: firstText(safeSource, ["biometricUserId", "biometricId"]),
    staffName: firstText(safeSource, ["staffName", "employeeName", "teacherName", "name"]),
    deviceSerial: firstText(safeSource, [
      "deviceSerial",
      "deviceSerialNumber",
      "serialNumber",
      "deviceId",
    ]),
    punchTime,
    punchDate: normalizePunchDate(safeSource.punchDate, punchTime),
    punchType: normalizePunchType(
      safeSource.punchType ?? safeSource.eventType ?? safeSource.attendanceType
    ),
    verificationMethod: firstText(safeSource, [
      "verificationMethod",
      "verificationType",
      "verifyType",
      "verificationMode",
    ]).toLowerCase(),
    processed: toBoolean(safeSource.processed),
    schoolId: firstText(safeSource, ["schoolId"]),
    createdAt: firstText(safeSource, ["createdAt"]),
  };
}

export function enrichBiometricLogs(
  logs: Array<Record<string, unknown>>,
  staffIndex: BiometricStaffIndexEntry[]
): EnrichedBiometricLog[] {
  const byBiometricUserId = new Map<string, BiometricStaffIndexEntry>();
  const byEmployeeId = new Map<string, BiometricStaffIndexEntry>();
  const byId = new Map<string, BiometricStaffIndexEntry>();

  for (const entry of staffIndex) {
    if (!entry) continue;

    const biometricUserId = normalizeKey(entry.biometricUserId);
    if (biometricUserId && !byBiometricUserId.has(biometricUserId)) {
      byBiometricUserId.set(biometricUserId, entry);
    }

    const employeeId = normalizeKey(entry.employeeId);
    if (employeeId && !byEmployeeId.has(employeeId)) {
      byEmployeeId.set(employeeId, entry);
    }

    const id = normalizeKey(entry.id);
    if (id && !byId.has(id)) {
      byId.set(id, entry);
    }
  }

  return logs.map((raw) => {
    const log = sanitizeBiometricLog(raw);
    const key = normalizeKey(log.biometricUserId);
    const entry = key
      ? byBiometricUserId.get(key) ?? byEmployeeId.get(key) ?? byId.get(key)
      : undefined;

    if (!entry) {
      return {
        ...log,
        matchedStaffId: "",
        matchedStaffName: "",
        staffCategory: "unmapped",
        designation: "",
        isMapped: false,
      };
    }

    return {
      ...log,
      matchedStaffId: toText(entry.id ?? entry.employeeId ?? "").trim(),
      matchedStaffName: toText(entry.staffName ?? entry.fullName ?? entry.name ?? "").trim(),
      staffCategory: resolveStaffCategory(entry),
      designation: toText(entry.designation ?? entry.role ?? entry.staffRole ?? "").trim(),
      isMapped: true,
    };
  });
}

export function summarizeBiometricLogs(logs: EnrichedBiometricLog[]): BiometricLogSummary {
  let mapped = 0;
  let processed = 0;
  let teachersCount = 0;
  let driversCount = 0;
  let supportCount = 0;
  const unmappedIds = new Set<string>();

  for (const log of logs) {
    if (log.isMapped) {
      mapped += 1;
      if (log.staffCategory === "teacher") teachersCount += 1;
      else if (log.staffCategory === "driver") driversCount += 1;
      else if (log.staffCategory === "support") supportCount += 1;
    } else {
      const biometricUserId = toText(log.biometricUserId).trim();
      if (biometricUserId) unmappedIds.add(biometricUserId);
    }

    if (log.processed) processed += 1;
  }

  const total = logs.length;

  return {
    total,
    mapped,
    unmapped: total - mapped,
    processed,
    pending: total - processed,
    teachersCount,
    driversCount,
    supportCount,
    unmappedIds: Array.from(unmappedIds).sort(),
  };
}
