import type { TelegramAlertCategory, TelegramApprovalSource } from "./telegramTypes";

const ROLE_LABELS: Record<string, string> = {
  super_admin: "Super Admin",
  admin: "Admin",
  principal: "Principal",
  accountant: "Accountant",
  teacher: "Teacher",
  driver: "Driver",
  parent: "Parent",
  settings_manager: "Settings Manager",
  staff: "Staff",
  user: "Staff"
};

/**
 * Normalizes a role key like `super_admin` into a human-friendly badge label.
 */
export function formatRoleLabel(role: unknown): string {
  const raw = typeof role === "string" ? role.trim() : "";
  if (!raw) return "";
  const lower = raw.toLowerCase();
  if (ROLE_LABELS[lower]) return ROLE_LABELS[lower];
  return lower
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/**
 * Detects auto-generated Firestore/Firebase IDs (e.g. `ennUEtDCE4blf9t4xgrs` or long UIDs)
 * so UI/Telegram cards never show raw document keys instead of human labels.
 */
export function looksLikeRawId(value: unknown): boolean {
  const clean = typeof value === "string" ? value.trim() : "";
  if (!clean) return false;
  if (/^[A-Za-z0-9_-]{18,36}$/.test(clean) && !/[\s.]/.test(clean)) {
    const hasMixedDigitsOrCase =
      (/[a-z]/.test(clean) && /[A-Z]/.test(clean)) || (/\d/.test(clean) && /[A-Za-z]/.test(clean));
    if (hasMixedDigitsOrCase && !/^SNHS[-_]/i.test(clean) && !/^REC[-_]/i.test(clean) && !/^TC[-_]/i.test(clean)) {
      return true;
    }
  }
  return false;
}

/**
 * Strips ASCII control characters and collapses extraneous line noise safely
 * before rendering inside Telegram HTML or confirmation cards.
 */
export function sanitizeTelegramText(value: unknown, maxLen = 400): string {
  const text = String(value ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/\r\n?/g, "\n")
    .trim();
  if (text.length <= maxLen) return text;
  return `${text.slice(0, Math.max(0, maxLen - 1)).trimEnd()}…`;
}

/**
 * Formats requester display names consistently as `Name (Role)` without leaking raw UIDs
 * or duplicating an existing trailing `(Role)`.
 */
export function formatRequesterWithRole(name: unknown, role?: unknown): string {
  const rawName = sanitizeTelegramText(name, 120);
  const roleLabel = formatRoleLabel(role);
  const safeName = !rawName || looksLikeRawId(rawName) ? roleLabel || "Staff" : rawName;

  if (!roleLabel) return safeName;
  const escapedRole = roleLabel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (new RegExp(`\\(${escapedRole}\\)$`, "i").test(safeName)) {
    return safeName;
  }
  if (safeName.toLowerCase() === roleLabel.toLowerCase()) {
    return safeName;
  }
  return `${safeName} (${roleLabel})`;
}

/**
 * Extracts a safe, human-readable label from a Firestore target record (student, teacher, receipt, etc.)
 * so change requests and approval cards never fall back to raw Firestore doc IDs.
 */
export function extractTargetDisplayLabel(data: Record<string, unknown> | undefined | null, entityType?: string): string {
  const record = data ?? {};
  const candidates = [
    record.receiptNumber,
    record.receiptNo,
    record.fullName,
    record.studentName,
    record.teacherName,
    record.parentName,
    record.name,
    record.title,
    record.employeeId,
    record.loginId,
    record.admissionNumber,
    record.expenseCategory,
    record.className ? `Class ${String(record.className)}` : ""
  ];

  for (const item of candidates) {
    const clean = sanitizeTelegramText(item, 80);
    if (clean && !looksLikeRawId(clean)) {
      return clean;
    }
  }

  const fallbackType = String(entityType ?? "record").replaceAll("_", " ").trim();
  return fallbackType ? fallbackType.charAt(0).toUpperCase() + fallbackType.slice(1) : "Record";
}

export function escapeTelegramHtml(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

/**
 * Replaces legacy raw payment-ID titles (`Cancel receipt for payment <id>`)
 * with human-friendly receipt/student/amount titles across ERP and Telegram queues.
 */
export function formatApprovalRequestTitle(
  rawTitle: unknown,
  requestType: unknown,
  payload?: Record<string, unknown>
): string {
  const titleStr = sanitizeTelegramText(rawTitle, 220) || "Approval Request";
  const reqType = String(requestType ?? "").trim().toLowerCase();
  if (reqType === "receipt_cancel" && /^Cancel receipt for payment\s+[A-Za-z0-9_-]{15,}$/i.test(titleStr)) {
    const receiptNo = typeof payload?.receiptNumber === "string" ? payload.receiptNumber.trim() : "";
    const studentName = typeof payload?.studentName === "string" ? payload.studentName.trim() : "";
    const amount = typeof payload?.amount === "number" ? payload.amount : undefined;
    if (receiptNo && studentName) return `Cancel Receipt #${receiptNo} — ${studentName}`;
    if (receiptNo) return `Cancel Receipt #${receiptNo}`;
    return `Cancel Fee Receipt${studentName ? ` — ${studentName}` : ""}${
      typeof amount === "number" ? ` (₹${amount.toLocaleString("en-IN")})` : ""
    }`;
  }
  return titleStr;
}

export function codeToTelegramSource(code: string): TelegramApprovalSource | null {
  switch (code) {
    case "ap":
      return "approval";
    case "co":
      return "concession";
    case "py":
      return "payroll_access";
    case "pw":
      return "password_reset";
    case "lv":
      return "leave_request";
    case "ch":
      return "change_request";
    default:
      return null;
  }
}

export type ParsedCallbackAction =
  | { stage: "prompt" | "confirm"; action: "approved" | "rejected"; source: TelegramApprovalSource; sourceId: string }
  | { stage: "cancel"; source: TelegramApprovalSource; sourceId: string };

/**
 * Parses non-hashed inline callback payloads into 2-step stages (`prompt`, `confirm`, `cancel`)
 * so single taps never execute sensitive mutations directly.
 */
export function parseDirectCallbackData(callbackData: string): ParsedCallbackAction | null {
  const parts = String(callbackData ?? "").split("|");
  if (parts.length < 3) return null;

  if (parts[0] === "x") {
    const source = codeToTelegramSource(parts[1] ?? "");
    const sourceId = parts.slice(2).join("|").trim();
    if (!source || !sourceId) return null;
    return { stage: "cancel", source, sourceId };
  }

  const stage = parts[0] === "ca" || parts[0] === "cr" ? "confirm" : parts[0] === "a" || parts[0] === "r" ? "prompt" : null;
  const action = parts[0] === "a" || parts[0] === "ca" ? "approved" : parts[0] === "r" || parts[0] === "cr" ? "rejected" : null;
  const source = codeToTelegramSource(parts[1] ?? "");
  const sourceId = parts.slice(2).join("|").trim();
  if (!stage || !action || !source || !sourceId) return null;
  return { stage, action, source, sourceId };
}

/**
 * Formats escaped Telegram approval card HTML lines without raw Firestore reference footers.
 */
export function buildApprovalCardLines(params: {
  typeLabel: string;
  title: string;
  requestedBy: string;
  requestedByRole?: string;
  description?: string;
  details?: string[];
}): string {
  const cleanTitle = sanitizeTelegramText(params.title, 220) || params.typeLabel;
  const cleanRequester = formatRequesterWithRole(params.requestedBy, params.requestedByRole);
  const cleanDesc = sanitizeTelegramText(params.description, 320);

  const lines = [
    `<b>🔔 Admin Approval Required</b>`,
    `<b>Type:</b> ${escapeTelegramHtml(params.typeLabel)}`,
    `<b>Request:</b> ${escapeTelegramHtml(cleanTitle)}`,
    `<b>Requested By:</b> ${escapeTelegramHtml(cleanRequester)}`
  ];
  if (cleanDesc) {
    lines.push(`<b>Notes:</b> ${escapeTelegramHtml(cleanDesc)}`);
  }
  if (params.details && params.details.length > 0) {
    for (const line of params.details) {
      const safeLine = sanitizeTelegramText(line, 160);
      if (safeLine) lines.push(escapeTelegramHtml(safeLine));
    }
  }
  return lines.join("\n");
}
