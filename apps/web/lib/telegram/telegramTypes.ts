export type TelegramAlertCategory =
  | "concession"
  | "receipt_cancel"
  | "payroll_unlock"
  | "password_override"
  | "attendance_override"
  | "leave_request"
  | "change_request";

export type TelegramApprovalSource =
  | "approval"
  | "concession"
  | "payroll_access"
  | "password_reset"
  | "leave_request"
  | "change_request";

export type TelegramAdminMapping = {
  telegramUserId?: string;
  telegramUsername?: string;
  erpUid: string;
  erpRole: string;
  erpName?: string;
};

export type TelegramAlertPreferences = Record<TelegramAlertCategory, boolean>;

export type TelegramSettingsRecord = {
  enabled: boolean;
  botToken: string;
  botUsername?: string;
  webhookSecret: string;
  miniAppUrl: string;
  includeMiniAppButton?: boolean;
  adminChatIds: string[];
  usernameMappings: TelegramAdminMapping[];
  alerts: TelegramAlertPreferences;
  lastAlertAt?: string;
  lastAlertStatus?: "sent" | "failed" | "skipped";
  lastAlertError?: string;
  lastAlertTitle?: string;
  updatedAt?: string;
  updatedBy?: string;
};

export type TelegramSettingsPublicView = {
  enabled: boolean;
  hasBotToken: boolean;
  botTokenPreview: string;
  botUsername: string;
  hasWebhookSecret: boolean;
  webhookSecretPreview: string;
  miniAppUrl: string;
  includeMiniAppButton: boolean;
  adminChatIds: string[];
  usernameMappings: TelegramAdminMapping[];
  alerts: TelegramAlertPreferences;
  lastAlertAt?: string;
  lastAlertStatus?: "sent" | "failed" | "skipped";
  lastAlertError?: string;
  lastAlertTitle?: string;
  updatedAt?: string;
};

export type TelegramPendingApprovalItem = {
  key: string;
  source: TelegramApprovalSource;
  sourceId: string;
  category: TelegramAlertCategory | "other";
  title: string;
  subtitle: string;
  description: string;
  requestedBy: string;
  requestedAt: string;
  amount?: number;
  requiresSuperAdmin?: boolean;
  meta?: Record<string, unknown>;
};
