import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { TelegramAdminMapping, TelegramSettingsRecord } from "./telegramTypes";

export type VerifiedTelegramWebAppUser = {
  id: number;
  username?: string;
  first_name?: string;
  last_name?: string;
  language_code?: string;
};

export type VerifyInitDataResult =
  | { ok: true; user: VerifiedTelegramWebAppUser; authDate: number; queryId?: string }
  | { ok: false; error: string };

export function normalizeTelegramUsername(username?: string | null): string {
  return String(username ?? "")
    .trim()
    .replace(/^@+/, "")
    .toLowerCase();
}

export function normalizeTelegramId(value?: string | number | null): string {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

/**
 * Verifies Telegram Mini App `initData` according to the official Telegram spec:
 * secret_key = HMAC_SHA256("WebAppData", bot_token)
 * expected_hash = hex(HMAC_SHA256(secret_key, data_check_string))
 */
export function verifyTelegramInitData(
  initData: string,
  botToken: string,
  options?: { maxAgeSeconds?: number; nowSeconds?: number }
): VerifyInitDataResult {
  const raw = String(initData ?? "").trim();
  const token = String(botToken ?? "").trim();
  if (!raw) return { ok: false, error: "Missing Telegram initData" };
  if (!token) return { ok: false, error: "Telegram bot token is not configured" };

  const params = new URLSearchParams(raw);
  const hash = params.get("hash")?.trim().toLowerCase() ?? "";
  if (!/^[a-f0-9]{64}$/.test(hash)) {
    return { ok: false, error: "Invalid Telegram initData signature format" };
  }

  const authDateRaw = Number(params.get("auth_date") ?? "");
  if (!Number.isFinite(authDateRaw) || authDateRaw <= 0) {
    return { ok: false, error: "Missing or invalid Telegram auth_date" };
  }

  const nowSeconds = options?.nowSeconds ?? Math.floor(Date.now() / 1000);
  const maxAgeSeconds = options?.maxAgeSeconds ?? 86_400;
  if (authDateRaw > nowSeconds + 120 || nowSeconds - authDateRaw > maxAgeSeconds) {
    return { ok: false, error: "Telegram session expired. Reopen the Mini App from Telegram." };
  }

  const pairs: string[] = [];
  params.forEach((value, key) => {
    if (key !== "hash") {
      pairs.push(`${key}=${value}`);
    }
  });
  pairs.sort();
  const dataCheckString = pairs.join("\n");

  const secretKey = createHmac("sha256", "WebAppData").update(token).digest();
  const computedHex = createHmac("sha256", secretKey).update(dataCheckString).digest("hex");

  const providedBuf = Buffer.from(hash, "hex");
  const expectedBuf = Buffer.from(computedHex, "hex");
  if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
    return { ok: false, error: "Telegram initData HMAC verification failed" };
  }

  const userJson = params.get("user");
  if (!userJson) {
    return { ok: false, error: "Missing Telegram user payload" };
  }

  try {
    const user = JSON.parse(userJson) as VerifiedTelegramWebAppUser;
    if (!user || typeof user.id !== "number" || !Number.isFinite(user.id)) {
      return { ok: false, error: "Invalid Telegram user ID" };
    }
    return {
      ok: true,
      user,
      authDate: authDateRaw,
      queryId: params.get("query_id") ?? undefined
    };
  } catch {
    return { ok: false, error: "Malformed Telegram user JSON" };
  }
}

export function verifyTelegramWebhookSecret(headerSecret: string | null, expectedSecret: string): boolean {
  const expected = String(expectedSecret ?? "").trim();
  const provided = String(headerSecret ?? "").trim();
  if (!expected || !provided) return false;

  const expectedDigest = createHash("sha256").update(expected).digest();
  const providedDigest = createHash("sha256").update(provided).digest();
  return timingSafeEqual(expectedDigest, providedDigest);
}

/**
 * Resolves whether an incoming Telegram actor (bot chat or Mini App user) is in
 * the authorized chat list and mapped to an ERP admin account.
 */
export function matchAuthorizedTelegramMapping(params: {
  settings: TelegramSettingsRecord;
  chatId?: string | number | null;
  telegramUserId?: string | number | null;
  telegramUsername?: string | null;
}): { ok: true; mapping: TelegramAdminMapping } | { ok: false; error: string } {
  const { settings } = params;
  if (!settings.enabled) {
    return { ok: false, error: "Telegram admin approvals integration is disabled." };
  }

  const allowedChats = new Set(settings.adminChatIds.map((id) => normalizeTelegramId(id)).filter(Boolean));
  if (allowedChats.size === 0) {
    return { ok: false, error: "No authorized Admin Telegram Chat IDs configured." };
  }

  const chatId = normalizeTelegramId(params.chatId);
  const tgUserId = normalizeTelegramId(params.telegramUserId);
  const tgUsername = normalizeTelegramUsername(params.telegramUsername);

  if (chatId && !allowedChats.has(chatId)) {
    return { ok: false, error: "Unauthorized Telegram chat." };
  }
  if (!chatId && (!tgUserId || !allowedChats.has(tgUserId))) {
    return { ok: false, error: "Telegram user ID is not in the authorized Admin Chat ID list." };
  }

  const mapping = settings.usernameMappings.find((entry) => {
    const mappedId = normalizeTelegramId(entry.telegramUserId);
    const mappedUsername = normalizeTelegramUsername(entry.telegramUsername);
    if (tgUserId && mappedId && mappedId === tgUserId) return true;
    if (tgUsername && mappedUsername && mappedUsername === tgUsername) return true;
    return false;
  });

  if (!mapping || !mapping.erpUid) {
    return {
      ok: false,
      error: "Telegram user is not mapped to an ERP Admin account in Settings."
    };
  }

  return { ok: true, mapping };
}
