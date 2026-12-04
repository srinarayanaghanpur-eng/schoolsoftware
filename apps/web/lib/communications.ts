import { SCHOOL_CONTACT } from "@sri-narayana/shared";

export const SMS_PROVIDERS = [
  { value: "ctrlshiftm", label: "CtrlShiftM" },
  { value: "msg91", label: "MSG91" },
  { value: "custom", label: "Custom HTTP API" }
] as const;

export type SmsProvider = (typeof SMS_PROVIDERS)[number]["value"];

export type CommunicationSettings = {
  smsEnabled: boolean;
  smsProvider: SmsProvider;
  smsApiUrl: string;
  smsApiKey: string;
  smsSenderId: string;
  smsTemplateId: string;
  whatsappEnabled: boolean;
  whatsappToken: string;
  whatsappPhoneNumberId: string;
  whatsappTemplateName: string;
  whatsappLanguage: string;
  openwaEnabled: boolean;
  openwaBaseUrl: string;
  openwaSessionId: string;
  openwaApiKey: string;
  autoSendEnabled: boolean;
};

export const DEFAULT_COMMUNICATION_SETTINGS: CommunicationSettings = {
  smsEnabled: false,
  smsProvider: "ctrlshiftm",
  smsApiUrl: "",
  smsApiKey: "",
  smsSenderId: "",
  smsTemplateId: "",
  whatsappEnabled: false,
  whatsappToken: "",
  whatsappPhoneNumberId: "",
  whatsappTemplateName: "",
  whatsappLanguage: "en",
  openwaEnabled: false,
  openwaBaseUrl: "http://127.0.0.1:2785",
  openwaSessionId: "default",
  openwaApiKey: "",
  autoSendEnabled: false
};

export const MASKED_SECRET = "********";

export const MERGE_TAGS = [
  { key: "[student_name]", label: "Student Name" },
  { key: "[parent_name]", label: "Parent Name" },
  { key: "[admission_no]", label: "Admission No" },
  { key: "[class]", label: "Class" },
  { key: "[section]", label: "Section" },
  { key: "[due_amount]", label: "Due Amount" },
  { key: "[school_name]", label: "School Name" },
  { key: "[date]", label: "Today Date" }
] as const;

export function normalizeCommunicationSettings(raw: Record<string, unknown> | undefined | null): CommunicationSettings {
  const source = raw ?? {};
  const pick = <T extends string | boolean>(key: keyof CommunicationSettings, fallback: T): T => {
    const value = source[key as string];
    return (value === undefined ? fallback : (typeof fallback === "boolean" ? Boolean(value) : String(value))) as T;
  };
  const provider = String(source.smsProvider ?? DEFAULT_COMMUNICATION_SETTINGS.smsProvider);
  return {
    smsEnabled: pick("smsEnabled", DEFAULT_COMMUNICATION_SETTINGS.smsEnabled),
    smsProvider: (SMS_PROVIDERS.some((item) => item.value === provider) ? provider : "custom") as SmsProvider,
    smsApiUrl: pick("smsApiUrl", ""),
    smsApiKey: String(source.smsApiKey ?? ""),
    smsSenderId: pick("smsSenderId", ""),
    smsTemplateId: pick("smsTemplateId", ""),
    whatsappEnabled: pick("whatsappEnabled", DEFAULT_COMMUNICATION_SETTINGS.whatsappEnabled),
    whatsappToken: String(source.whatsappToken ?? ""),
    whatsappPhoneNumberId: pick("whatsappPhoneNumberId", ""),
    whatsappTemplateName: pick("whatsappTemplateName", ""),
    whatsappLanguage: String(source.whatsappLanguage ?? "en"),
    openwaEnabled: pick("openwaEnabled", DEFAULT_COMMUNICATION_SETTINGS.openwaEnabled),
    openwaBaseUrl: pick("openwaBaseUrl", DEFAULT_COMMUNICATION_SETTINGS.openwaBaseUrl),
    openwaSessionId: pick("openwaSessionId", DEFAULT_COMMUNICATION_SETTINGS.openwaSessionId),
    openwaApiKey: String(source.openwaApiKey ?? ""),
    autoSendEnabled: pick("autoSendEnabled", DEFAULT_COMMUNICATION_SETTINGS.autoSendEnabled)
  };
}

export function maskCommunicationSettings(settings: CommunicationSettings): CommunicationSettings {
  return {
    ...settings,
    smsApiKey: settings.smsApiKey ? MASKED_SECRET : "",
    whatsappToken: settings.whatsappToken ? MASKED_SECRET : "",
    openwaApiKey: settings.openwaApiKey ? MASKED_SECRET : ""
  };
}

export function keepSecret(incoming: unknown, stored: unknown): string {
  const value = String(incoming ?? "");
  if (!value || value === MASKED_SECRET) return String(stored ?? "");
  return value;
}

export function normalizePhone(value: unknown): string {
  return String(value ?? "").replace(/[^\d]/g, "");
}

export function toWhatsAppNumber(value: unknown): string {
  let digits = normalizePhone(value);
  if (digits.length === 10) digits = `91${digits}`;
  if (digits.startsWith("0") && digits.length === 11) digits = `91${digits.slice(1)}`;
  return digits;
}

export function maskPhone(value: unknown): string {
  const digits = normalizePhone(value);
  if (digits.length <= 4) return digits;
  return `${"*".repeat(Math.max(0, digits.length - 4))}${digits.slice(-4)}`;
}

export function smsSegments(message: string): number {
  return Math.max(1, Math.ceil(message.length / 160));
}

export function renderCommunicationTemplate(
  template: string,
  vars: {
    studentName?: string;
    parentName?: string;
    admissionNumber?: string;
    className?: string;
    section?: string;
    dueAmount?: number | string;
    schoolName?: string;
    date?: string;
  }
): string {
  const todayStr =
    vars.date ||
    new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  const dueStr =
    vars.dueAmount === undefined || vars.dueAmount === null || vars.dueAmount === ""
      ? ""
      : typeof vars.dueAmount === "number"
        ? `₹${vars.dueAmount.toLocaleString("en-IN")}`
        : String(vars.dueAmount);
  const replacements: Record<string, string> = {
    "[student_name]": vars.studentName || "",
    "{{studentName}}": vars.studentName || "",
    "[recipient_name]": vars.parentName || vars.studentName || "Parent",
    "[parent_name]": vars.parentName || "Parent",
    "{{parentName}}": vars.parentName || "Parent",
    "[admission_no]": vars.admissionNumber || "",
    "{{admissionNumber}}": vars.admissionNumber || "",
    "[class]": vars.className || "",
    "{{className}}": vars.className || "",
    "[section]": vars.section || "",
    "{{section}}": vars.section || "",
    "[due_amount]": dueStr,
    "{{dueAmount}}": dueStr,
    "{{totalDue}}": dueStr,
    "[school_name]": vars.schoolName || SCHOOL_CONTACT.name,
    "{{schoolName}}": vars.schoolName || SCHOOL_CONTACT.name,
    "[date]": todayStr
  };
  let rendered = String(template || "");
  for (const [token, val] of Object.entries(replacements)) {
    rendered = rendered.split(token).join(val);
  }
  return rendered;
}
