import { randomBytes } from "node:crypto";
import { adminDb } from "@/lib/firebaseAdmin";
import { decryptField, encryptFieldIfConfigured } from "@/lib/crypto/fieldCipher";
import { normalizeTelegramId, normalizeTelegramUsername } from "./telegramAuth";
import type {
  TelegramAdminMapping,
  TelegramAlertPreferences,
  TelegramSettingsPublicView,
  TelegramSettingsRecord
} from "./telegramTypes";

const COLLECTION = "telegram_admin_settings";
const DOC_ID = "default";

export const DEFAULT_TELEGRAM_ALERTS: TelegramAlertPreferences = {
  concession: true,
  receipt_cancel: true,
  payroll_unlock: true,
  password_override: true,
  attendance_override: true,
  leave_request: true,
  change_request: true
};

export function defaultTelegramMiniAppUrl(): string {
  const configured =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "");
  return (configured || "https://snhssoftware.vercel.app").replace(/\/+$/, "");
}

function maskSecret(value: string): string {
  const clean = value.trim();
  if (!clean) return "";
  if (clean.length <= 8) return "••••••••";
  return `${clean.slice(0, 4)}••••${clean.slice(-4)}`;
}

function sanitizeMappings(raw: unknown): TelegramAdminMapping[] {
  if (!Array.isArray(raw)) return [];
  const out: TelegramAdminMapping[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const erpUid = String(row.erpUid ?? "").trim();
    const telegramUserId = normalizeTelegramId(row.telegramUserId as string | undefined);
    const telegramUsername = normalizeTelegramUsername(row.telegramUsername as string | undefined);
    if (!erpUid || (!telegramUserId && !telegramUsername)) continue;
    out.push({
      telegramUserId,
      telegramUsername,
      erpUid,
      erpRole: String(row.erpRole ?? "").trim(),
      erpName: String(row.erpName ?? "").trim()
    });
  }
  return out;
}

function sanitizeChatIds(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return Array.from(new Set(raw.map((item) => normalizeTelegramId(String(item ?? ""))).filter(Boolean)));
  }
  if (typeof raw === "string") {
    return Array.from(
      new Set(
        raw
          .split(/[\s,;]+/)
          .map((item) => normalizeTelegramId(item))
          .filter(Boolean)
      )
    );
  }
  return [];
}

function normalizeRecord(raw: Record<string, unknown> | undefined): TelegramSettingsRecord {
  const data = raw ?? {};
  const alertsRaw = (data.alerts ?? {}) as Record<string, unknown>;
  return {
    enabled: data.enabled === true,
    botToken: decryptField(String(data.botToken ?? ""), "integration-secrets").trim(),
    botUsername: normalizeTelegramUsername(data.botUsername as string | undefined),
    webhookSecret: decryptField(String(data.webhookSecret ?? ""), "integration-secrets").trim(),
    miniAppUrl: String(data.miniAppUrl ?? defaultTelegramMiniAppUrl())
      .trim()
      .replace(/\/+$/, ""),
    includeMiniAppButton: data.includeMiniAppButton === true,
    adminChatIds: sanitizeChatIds(data.adminChatIds),
    usernameMappings: sanitizeMappings(data.usernameMappings),
    alerts: {
      concession: alertsRaw.concession !== false,
      receipt_cancel: alertsRaw.receipt_cancel !== false,
      payroll_unlock: alertsRaw.payroll_unlock !== false,
      password_override: alertsRaw.password_override !== false,
      attendance_override: alertsRaw.attendance_override !== false,
      leave_request: alertsRaw.leave_request !== false,
      change_request: alertsRaw.change_request !== false
    },
    lastAlertAt: typeof data.lastAlertAt === "string" ? data.lastAlertAt : undefined,
    lastAlertStatus:
      data.lastAlertStatus === "sent" || data.lastAlertStatus === "failed" || data.lastAlertStatus === "skipped"
        ? data.lastAlertStatus
        : undefined,
    lastAlertError: typeof data.lastAlertError === "string" ? data.lastAlertError : undefined,
    lastAlertTitle: typeof data.lastAlertTitle === "string" ? data.lastAlertTitle : undefined,
    updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : undefined,
    updatedBy: typeof data.updatedBy === "string" ? data.updatedBy : undefined
  };
}

export async function getTelegramSettings(): Promise<TelegramSettingsRecord> {
  const snap = await adminDb().collection(COLLECTION).doc(DOC_ID).get();
  if (!snap.exists) {
    return normalizeRecord(undefined);
  }
  return normalizeRecord(snap.data() as Record<string, unknown>);
}

export function toPublicTelegramSettings(record: TelegramSettingsRecord): TelegramSettingsPublicView {
  return {
    enabled: record.enabled,
    hasBotToken: Boolean(record.botToken),
    botTokenPreview: maskSecret(record.botToken),
    botUsername: record.botUsername ?? "",
    hasWebhookSecret: Boolean(record.webhookSecret),
    webhookSecretPreview: maskSecret(record.webhookSecret),
    miniAppUrl: record.miniAppUrl || defaultTelegramMiniAppUrl(),
    includeMiniAppButton: Boolean(record.includeMiniAppButton),
    adminChatIds: record.adminChatIds,
    usernameMappings: record.usernameMappings,
    alerts: record.alerts,
    lastAlertAt: record.lastAlertAt,
    lastAlertStatus: record.lastAlertStatus,
    lastAlertError: record.lastAlertError,
    lastAlertTitle: record.lastAlertTitle,
    updatedAt: record.updatedAt
  };
}

export async function saveTelegramSettings(
  input: {
    enabled?: boolean;
    botToken?: string;
    botUsername?: string;
    webhookSecret?: string;
    miniAppUrl?: string;
    includeMiniAppButton?: boolean;
    adminChatIds?: unknown;
    usernameMappings?: unknown;
    alerts?: Partial<TelegramAlertPreferences>;
    clearBotToken?: boolean;
  },
  actorUid: string
): Promise<TelegramSettingsRecord> {
  const existing = await getTelegramSettings();

  let nextBotToken = existing.botToken;
  if (input.clearBotToken) {
    nextBotToken = "";
  } else if (typeof input.botToken === "string" && input.botToken.trim() && !input.botToken.includes("••••")) {
    nextBotToken = input.botToken.trim();
  }

  let nextSecret = existing.webhookSecret;
  if (typeof input.webhookSecret === "string" && input.webhookSecret.trim() && !input.webhookSecret.includes("••••")) {
    nextSecret = input.webhookSecret.trim();
  }
  if (!nextSecret && (input.enabled ?? existing.enabled)) {
    nextSecret = randomBytes(24).toString("hex");
  }

  const nextRecord: TelegramSettingsRecord = {
    enabled: input.enabled ?? existing.enabled,
    botToken: nextBotToken,
    botUsername:
      input.botUsername !== undefined
        ? normalizeTelegramUsername(input.botUsername)
        : existing.botUsername ?? "",
    webhookSecret: nextSecret,
    miniAppUrl:
      typeof input.miniAppUrl === "string" && input.miniAppUrl.trim()
        ? input.miniAppUrl.trim().replace(/\/+$/, "")
        : existing.miniAppUrl || defaultTelegramMiniAppUrl(),
    includeMiniAppButton: input.includeMiniAppButton ?? Boolean(existing.includeMiniAppButton),
    adminChatIds: input.adminChatIds !== undefined ? sanitizeChatIds(input.adminChatIds) : existing.adminChatIds,
    usernameMappings:
      input.usernameMappings !== undefined ? sanitizeMappings(input.usernameMappings) : existing.usernameMappings,
    alerts: {
      concession: input.alerts?.concession ?? existing.alerts.concession,
      receipt_cancel: input.alerts?.receipt_cancel ?? existing.alerts.receipt_cancel,
      payroll_unlock: input.alerts?.payroll_unlock ?? existing.alerts.payroll_unlock,
      password_override: input.alerts?.password_override ?? existing.alerts.password_override,
      attendance_override: input.alerts?.attendance_override ?? existing.alerts.attendance_override,
      leave_request: input.alerts?.leave_request ?? existing.alerts.leave_request,
      change_request: input.alerts?.change_request ?? existing.alerts.change_request
    },
    updatedAt: new Date().toISOString(),
    updatedBy: actorUid
  };

  await adminDb()
    .collection(COLLECTION)
    .doc(DOC_ID)
    .set(
      {
        ...nextRecord,
        botToken: encryptFieldIfConfigured(nextRecord.botToken, "integration-secrets"),
        webhookSecret: encryptFieldIfConfigured(nextRecord.webhookSecret, "integration-secrets")
      },
      { merge: true }
    );
  return nextRecord;
}

export async function recordTelegramAlertStatus(params: {
  status: "sent" | "failed" | "skipped";
  title: string;
  error?: string;
}): Promise<void> {
  await adminDb()
    .collection(COLLECTION)
    .doc(DOC_ID)
    .set(
      {
        lastAlertAt: new Date().toISOString(),
        lastAlertStatus: params.status,
        lastAlertTitle: params.title,
        lastAlertError: params.error ?? ""
      },
      { merge: true }
    )
    .catch(() => undefined);
}
