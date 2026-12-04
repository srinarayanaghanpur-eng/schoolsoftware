/**
 * Local-timezone-safe date helpers (avoids UTC off-by-one shifts between 00:00 and 05:30 IST).
 */

export function localIsoDate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function localYearMonth(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

/**
 * Adds months safely to a YYYY-MM-DD string, clamping day-of-month to the target month's length
 * (prevents e.g. Jan 31 + 1 month rolling over to Mar 3).
 */
export function shiftMonthsIso(isoDate: string, months: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoDate || "").trim());
  const base = match
    ? { y: Number(match[1]), m: Number(match[2]) - 1, d: Number(match[3]) }
    : (() => {
        const now = new Date();
        return { y: now.getFullYear(), m: now.getMonth(), d: now.getDate() };
      })();
  const totalMonths = base.y * 12 + base.m + months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;
  const daysInMonth = new Date(targetYear, targetMonth + 1, 0).getDate();
  const clampedDay = Math.min(base.d, daysInMonth);
  return `${targetYear}-${String(targetMonth + 1).padStart(2, "0")}-${String(clampedDay).padStart(2, "0")}`;
}

export function parseTimestampDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === "number" || typeof value === "string") {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  if (typeof value === "object") {
    const obj = value as { toDate?: () => Date; seconds?: number; _seconds?: number; nanoseconds?: number; _nanoseconds?: number };
    if (typeof obj.toDate === "function") {
      const d = obj.toDate();
      return Number.isNaN(d.getTime()) ? null : d;
    }
    const sec = typeof obj.seconds === "number" ? obj.seconds : typeof obj._seconds === "number" ? obj._seconds : null;
    if (sec !== null) {
      const ns = typeof obj.nanoseconds === "number" ? obj.nanoseconds : typeof obj._nanoseconds === "number" ? obj._nanoseconds : 0;
      const d = new Date(sec * 1000 + Math.floor(ns / 1e6));
      return Number.isNaN(d.getTime()) ? null : d;
    }
  }
  return null;
}
