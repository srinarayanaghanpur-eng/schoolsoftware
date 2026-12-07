import type { AttendanceWindowsConfig, EmploymentType, SchoolSettings } from "./types/models";
import { ROLES } from "./types/rbac";

/**
 * Attendance GPS + time enforcement.
 *
 * Enforcement is ON by default. The school's temporary bypass can only be
 * enabled deliberately with an explicit public env flag so it can never be
 * left on by accident:
 *
 *   NEXT_PUBLIC_ATTENDANCE_BYPASS_GPS_AND_TIME=true   (web)
 *   EXPO_PUBLIC_ATTENDANCE_BYPASS_GPS_AND_TIME=true   (mobile)
 *
 * The server also reads the flag, so client and API always agree.
 */
function readAttendanceBypassFlag(): boolean {
  const env = typeof process !== "undefined" ? process.env : undefined;
  return (
    env?.NEXT_PUBLIC_ATTENDANCE_BYPASS_GPS_AND_TIME === "true" ||
    env?.EXPO_PUBLIC_ATTENDANCE_BYPASS_GPS_AND_TIME === "true"
  );
}

export const ATTENDANCE_BYPASS_GPS_AND_TIME = readAttendanceBypassFlag();

/**
 * Check-in / check-out time windows per employment type (24h "HH:MM", IST).
 * - Check-in is only allowed between checkInStart and checkInEnd.
 * - A check-in at or after lateAfter (but within the window) is marked "late".
 * - Check-out is only allowed between checkOutStart and checkOutEnd.
 */
export const ATTENDANCE_WINDOWS: Record<
  EmploymentType,
  { checkInStart: string; checkInEnd: string; lateAfter: string; checkOutStart: string; checkOutEnd: string }
> = {
  full_time: { checkInStart: "06:00", checkInEnd: "09:30", lateAfter: "09:00", checkOutStart: "16:30", checkOutEnd: "17:30" },
  part_time_morning: { checkInStart: "06:00", checkInEnd: "09:30", lateAfter: "09:00", checkOutStart: "11:30", checkOutEnd: "12:30" },
  part_time_afternoon: { checkInStart: "12:00", checkInEnd: "13:00", lateAfter: "13:00", checkOutStart: "16:30", checkOutEnd: "17:30" }
};

export const EMPLOYMENT_TYPE_LABELS: Record<EmploymentType, string> = {
  full_time: "Full-time",
  part_time_morning: "Part-time (Morning, till 12 PM)",
  part_time_afternoon: "Part-time (Afternoon, 12–5 PM)"
};

export const ATTENDANCE_COLORS = {
  present: "bg-emerald-500 text-white",
  late: "bg-amber-400 text-slate-950",
  cl: "bg-rose-500 text-white",
  holiday: "bg-white text-slate-700 border border-slate-200",
  absent: "bg-slate-500 text-white",
  not_marked: "bg-slate-200 text-slate-700",
  checked_in: "bg-blue-500 text-white",
  half_day: "bg-orange-400 text-slate-950",
  short_hours: "bg-yellow-500 text-slate-950"
} as const;

export const FEE_HEAD_PRESETS = [
  "Tuition Fee",
  "Transport Fee", 
  "Books & Supplies",
  "Examination Fee",
  "Hostel Fee",
  "Uniform Fee"
] as const;

/**
 * School identity/contact details shown to parents across the portal
 * (footer, contact page, receipts). Single source of truth so every
 * parent-facing surface stays consistent.
 */
export const SCHOOL_CONTACT = {
  name: "SRI NARAYANA HIGH SCHOOL",
  phone: "6300038389",
  address: "Ghanpur, Jayashankar Bhupalpally-506135"
} as const;

export const DEFAULT_SETTINGS: SchoolSettings = {
  schoolName: "SRI NARAYANA HIGH SCHOOL",
  campusLatitude: 18.30639479001936,
  campusLongitude: 79.88312064907495,
  geofenceRadiusMeters: 150,
  schoolStartTime: "09:00",
  graceMinutes: 0,
  salaryRules: {
    lateDeductionMode: "after_3_lates_one_day",
    fixedLateDeductionAmount: 100,
    afterLateCountDeductDays: 3,
    manualDeductionDefault: 0,
    bonusDefault: 0,
    payrollCalculationMode: "standard_monthly",
    deductOnlyMarkedAbsent: true,
    blockPaidClWhenZeroPresent: true,
    sandwichLeaveRule: false,
    lateDeductionEnabled: true
  },
  timezone: "Asia/Kolkata",
  requireSelfie: false,
  requireGeofence: false,
  requireTimeWindow: true,
  attendanceWindows: {
    full_time: { ...ATTENDANCE_WINDOWS.full_time },
    part_time_morning: { ...ATTENDANCE_WINDOWS.part_time_morning },
    part_time_afternoon: { ...ATTENDANCE_WINDOWS.part_time_afternoon }
  } satisfies AttendanceWindowsConfig,
  appLock: {
    enabled: false,
    lockOnStartup: true,
    timeoutMinutes: 5,
    allowDeviceFallback: true,
    roles: [...ROLES]
  },
  faceAttendance: {
    enabled: false,
    matchThreshold: 0.6,
    requireLiveness: true,
    allowSharedDevices: true,
    allowSelfOnUnapprovedDevices: true,
    modelVersion: "mobilefacenet-192-v1"
  },
  autoBusTracking: {
    enabled: true,
    morningStart: "06:30",
    morningEnd: "09:30",
    dropStart: "15:30",
    dropEnd: "18:30",
    minSpeedKmh: 12,
    idleStopMinutes: 15
  }
};
