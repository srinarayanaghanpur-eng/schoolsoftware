/** Format a Date in the caller's local calendar day as YYYY-MM-DD (never UTC-shifted). */
export function toLocalDateKey(value: Date | string = new Date()): string {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Format an ISO/Date timestamp as YYYY-MM-DDTHH:mm in the caller's local timezone. */
export function toLocalDatetimeInput(value?: string | Date): string {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const hours = String(d.getHours()).padStart(2, "0");
  const minutes = String(d.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

/** Convert a local YYYY-MM-DDTHH:mm input value back to an ISO timestamp string. */
export function fromLocalDatetimeInput(value: string): string {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString();
}

/** Mask opaque internal IDs/UIDs so audit tables stay human-readable. */
export function formatAuditActorLabel(nameOrLabel: string | undefined | null, fallbackId?: string | null, defaultLabel = "Staff"): string {
  const cleanName = String(nameOrLabel ?? "").trim();
  if (cleanName) return cleanName;
  const raw = String(fallbackId ?? "").trim();
  if (!raw) return defaultLabel;
  if (raw.includes("@")) return raw;
  // Firebase Auth UIDs / Firestore auto-IDs are typically 20+ alphanumeric chars with no spaces
  if (/^[A-Za-z0-9_-]{18,}$/.test(raw) && !raw.includes(" ")) {
    return defaultLabel;
  }
  return raw;
}
