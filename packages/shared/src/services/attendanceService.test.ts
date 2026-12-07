import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SETTINGS } from "../constants";
import {
  getAttendanceStatus,
  getAttendanceWindow,
  isWithinCheckInWindow,
  isWithinCheckOutWindow,
  normalizeAttendanceWindows
} from "./attendanceService";

test("requireTimeWindow=false allows check-in and check-out at any time", () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    requireTimeWindow: false
  };
  // 02:30 IST (21:00Z previous day) and 23:15 IST (17:45Z)
  assert.equal(isWithinCheckInWindow("2026-12-07T08:00:00.000Z", settings, "full_time"), true);
  assert.equal(isWithinCheckOutWindow("2026-12-07T08:00:00.000Z", settings, "full_time"), true);
});

test("custom attendanceWindows override default shift times and lateAfter", () => {
  const customWindows = normalizeAttendanceWindows({
    full_time: {
      checkInStart: "08:00",
      checkInEnd: "10:15",
      lateAfter: "09:15",
      checkOutStart: "15:00",
      checkOutEnd: "18:00"
    }
  });
  const settings = {
    ...DEFAULT_SETTINGS,
    requireTimeWindow: true,
    attendanceWindows: customWindows
  };

  // 10:00 IST = 04:30Z -> outside old 09:30 default, inside new 10:15 window
  assert.equal(isWithinCheckInWindow("2026-12-07T04:30:00.000Z", settings, "full_time"), true);
  // 09:10 IST = 03:40Z -> on time under custom 09:15 lateAfter (old default 09:00 would mark late)
  const onTime = getAttendanceStatus("2026-12-07T03:40:00.000Z", settings, "full_time");
  assert.equal(onTime.isLate, false);
  // 15:30 IST = 10:00Z -> inside custom checkOutStart 15:00
  assert.equal(isWithinCheckOutWindow("2026-12-07T10:00:00.000Z", settings, "full_time"), true);
});

test("normalizeAttendanceWindows falls back safely for invalid clocks", () => {
  const normalized = normalizeAttendanceWindows({
    full_time: { checkInStart: "99:99", checkOutEnd: "invalid" }
  });
  assert.equal(normalized.full_time.checkInStart, "06:00");
  assert.equal(normalized.full_time.checkOutEnd, "17:30");
  assert.equal(getAttendanceWindow("part_time_morning").checkOutStart, "11:30");
});
