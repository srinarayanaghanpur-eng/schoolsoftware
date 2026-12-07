import {
  DEFAULT_SETTINGS,
  getTimePartsInZone,
  isSundayDateKey,
  minutesFromClock,
  toDateKey,
  type AutoBusTrackingSettings,
  type SchoolSettings
} from "@sri-narayana/shared";

export const DEFAULT_AUTO_BUS_TRACKING: AutoBusTrackingSettings = DEFAULT_SETTINGS.autoBusTracking ?? {
  enabled: true,
  morningStart: "06:30",
  morningEnd: "09:30",
  dropStart: "15:30",
  dropEnd: "18:30",
  minSpeedKmh: 12,
  idleStopMinutes: 15
};

export function normalizeAutoBusTracking(raw?: Partial<AutoBusTrackingSettings> | null): AutoBusTrackingSettings {
  const clockRe = /^\d{2}:\d{2}$/;
  return {
    enabled: raw?.enabled !== false,
    morningStart: raw?.morningStart && clockRe.test(raw.morningStart) ? raw.morningStart : DEFAULT_AUTO_BUS_TRACKING.morningStart,
    morningEnd: raw?.morningEnd && clockRe.test(raw.morningEnd) ? raw.morningEnd : DEFAULT_AUTO_BUS_TRACKING.morningEnd,
    dropStart: raw?.dropStart && clockRe.test(raw.dropStart) ? raw.dropStart : DEFAULT_AUTO_BUS_TRACKING.dropStart,
    dropEnd: raw?.dropEnd && clockRe.test(raw.dropEnd) ? raw.dropEnd : DEFAULT_AUTO_BUS_TRACKING.dropEnd,
    minSpeedKmh:
      typeof raw?.minSpeedKmh === "number" && Number.isFinite(raw.minSpeedKmh) && raw.minSpeedKmh >= 5 && raw.minSpeedKmh <= 60
        ? raw.minSpeedKmh
        : DEFAULT_AUTO_BUS_TRACKING.minSpeedKmh,
    idleStopMinutes:
      typeof raw?.idleStopMinutes === "number" && Number.isFinite(raw.idleStopMinutes) && raw.idleStopMinutes >= 5 && raw.idleStopMinutes <= 60
        ? raw.idleStopMinutes
        : DEFAULT_AUTO_BUS_TRACKING.idleStopMinutes
  };
}

export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * sinLng * sinLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function resolveAutoDutyDirection(
  settings: SchoolSettings,
  isHolidayToday: boolean,
  now = new Date()
): {
  dateKey: string;
  nowMinutes: number;
  direction: "pickup" | "drop" | null;
  autoConfig: AutoBusTrackingSettings;
} {
  const tz = settings.timezone || DEFAULT_SETTINGS.timezone;
  const autoConfig = normalizeAutoBusTracking(settings.autoBusTracking);
  const dateKey = toDateKey(now, tz);
  const { hour, minute } = getTimePartsInZone(now, tz);
  const nowMinutes = hour * 60 + minute;

  if (!autoConfig.enabled || isHolidayToday || isSundayDateKey(dateKey)) {
    return { dateKey, nowMinutes, direction: null, autoConfig };
  }

  const mStart = minutesFromClock(autoConfig.morningStart);
  const mEnd = minutesFromClock(autoConfig.morningEnd);
  const dStart = minutesFromClock(autoConfig.dropStart);
  const dEnd = minutesFromClock(autoConfig.dropEnd);

  if (nowMinutes >= mStart && nowMinutes <= mEnd) {
    return { dateKey, nowMinutes, direction: "pickup", autoConfig };
  }
  if (nowMinutes >= dStart && nowMinutes <= dEnd) {
    return { dateKey, nowMinutes, direction: "drop", autoConfig };
  }
  return { dateKey, nowMinutes, direction: null, autoConfig };
}
