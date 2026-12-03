export const TEMPLATE_CATEGORIES = [
  "certificate",
  "id_card",
  "report_card",
  "fee_receipt",
  "admission_form"
] as const;

export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number];

export interface DocumentTemplateRecord {
  id: string;
  name: string;
  category: TemplateCategory;
  format: "html" | "docx" | "image";
  fileName?: string;
  mimeType?: string;
  content: string;
  sizeBytes?: number;
  isDefault?: boolean;
  isBuiltIn?: boolean;
  notes?: string;
  routePath?: string;
  updatedByName?: string;
  [key: string]: unknown;
}

export const BUILT_IN_TEMPLATES: DocumentTemplateRecord[] = [
  {
    id: "builtin:certificate",
    name: "NarayanaOS Standard Certificate Suite",
    category: "certificate",
    format: "html",
    fileName: "CertificatePrintView.tsx",
    mimeType: "text/html",
    isBuiltIn: true,
    routePath: "/admin/certificates",
    notes: "Built-in Study, Conduct, Bonafide & Transfer Certificate layout with QR verification.",
    content: `<div style="font-family: Georgia, serif; border: 3px double #1e293b; padding: 28px; max-width: 720px; margin: auto;">
  <div style="text-align:center; border-bottom: 2px solid #1a237e; padding-bottom: 10px;">
    <h1 style="margin:0; font-size:22px; color:#1a237e;">{{schoolName}}</h1>
    <p style="margin:4px 0 0; font-size:12px; color:#475569;">OFFICIAL CERTIFICATE</p>
  </div>
  <p style="margin-top:20px; font-size:15px; line-height:1.7;">
    This is to certify that <strong>{{studentName}}</strong> (Admission No: <strong>{{admissionNumber}}</strong>),
    son/daughter of <strong>{{fatherName}}</strong>, is a bonafide student of <strong>{{className}} {{section}}</strong>.
  </p>
  <div style="display:flex; justify-content:space-between; margin-top:36px; font-size:13px;">
    <span>Ref: {{certificateNumber}}<br/>Date: {{issueDate}}</span>
    <span><strong>Principal Signature</strong></span>
  </div>
</div>`
  },
  {
    id: "builtin:id_card",
    name: "CR80 School ID Card Layout",
    category: "id_card",
    format: "html",
    fileName: "id-cards/page.tsx",
    mimeType: "text/html",
    isBuiltIn: true,
    routePath: "/admin/id-cards",
    notes: "Built-in CR80 (54 x 86 mm) front & back Student / Staff identity cards (9 per A4 sheet).",
    content: `<div style="font-family: Arial, sans-serif; width: 220px; border: 1px solid #cbd5e1; border-radius: 10px; padding: 14px; text-align:center; margin:auto;">
  <h3 style="margin:0 0 6px; font-size:13px; color:#1a237e;">{{schoolName}}</h3>
  <p style="margin:0; font-size:14px; font-weight:700;">{{studentName}}</p>
  <p style="margin:4px 0; font-size:12px; color:#475569;">{{className}} {{section}} · {{admissionNumber}}</p>
  <p style="margin:6px 0 0; font-size:11px; color:#64748b;">Guardian: {{fatherName}}</p>
</div>`
  },
  {
    id: "builtin:report_card",
    name: "Exam Marks & Grading Report Card",
    category: "report_card",
    format: "html",
    fileName: "report-cards/page.tsx",
    mimeType: "text/html",
    isBuiltIn: true,
    routePath: "/admin/report-cards",
    notes: "Built-in A4 Exam Performance & Subject Marks Summary Report Card.",
    content: `<div style="font-family: Inter, Arial, sans-serif; border: 1px solid #cbd5e1; padding: 24px; max-width: 720px; margin:auto;">
  <h2 style="margin:0; text-align:center; color:#1e293b;">{{schoolName}} — Progress Report</h2>
  <p style="text-align:center; font-size:13px; color:#475569;">Student: <strong>{{studentName}}</strong> ({{admissionNumber}}) · Class: <strong>{{className}} {{section}}</strong></p>
  <p style="font-size:12px; color:#64748b; text-align:center;">Generated on {{issueDate}}</p>
</div>`
  },
  {
    id: "builtin:fee_receipt",
    name: "A4 Dual-Copy Fee Receipt",
    category: "fee_receipt",
    format: "html",
    fileName: "ReceiptA4Page.tsx",
    mimeType: "text/html",
    isBuiltIn: true,
    routePath: "/admin/payments",
    notes: "Built-in School & Parent A4 dual-copy Fee Receipt with GST/Fee Breakdown & QR share.",
    content: `<div style="font-family: Inter, Arial, sans-serif; border: 1px solid #cbd5e1; padding: 20px; max-width: 720px; margin:auto;">
  <h2 style="margin:0; color:#1e293b;">{{schoolName}} — Fee Receipt</h2>
  <p style="font-size:13px;">Student: <strong>{{studentName}}</strong> ({{admissionNumber}}) · {{className}} {{section}}</p>
  <p style="font-size:14px;">Amount Paid: <strong>{{amountPaid}}</strong> · Date: {{issueDate}}</p>
</div>`
  },
  {
    id: "builtin:admission_form",
    name: "Official Admission Form & DOCX Blueprint",
    category: "admission_form",
    format: "html",
    fileName: "AdmissionPrintSheet.tsx",
    mimeType: "text/html",
    isBuiltIn: true,
    routePath: "/admin/students",
    notes: "Built-in A4 Admission Application Form + downloadable DOCX export blueprint.",
    content: `<div style="font-family: Inter, Arial, sans-serif; border: 1px solid #cbd5e1; padding: 24px; max-width: 720px; margin:auto;">
  <h2 style="margin:0; text-align:center; color:#1a237e;">{{schoolName}} — Admission Record</h2>
  <p style="font-size:13px;">Student Name: <strong>{{studentName}}</strong> · Admission No: <strong>{{admissionNumber}}</strong></p>
  <p style="font-size:13px;">Parent/Guardian: {{fatherName}} · Class: {{className}} {{section}} · Date: {{issueDate}}</p>
</div>`
  }
];

export function mergeBuiltInTemplates(
  saved: Array<Record<string, unknown> & { id: string }>
): Array<Record<string, unknown> & { id: string }> {
  const customDefaultCategories = new Set(
    saved
      .filter((row) => Boolean(row.isDefault) && typeof row.category === "string")
      .map((row) => String(row.category))
  );
  const builtIns = BUILT_IN_TEMPLATES.map((tpl) => ({
    ...tpl,
    isDefault: !customDefaultCategories.has(tpl.category)
  }));
  return [...saved, ...builtIns];
}

export function applyTemplatePlaceholders(rawHtml: string, values: Record<string, string>): string {
  let out = sanitizeTemplateHtml(rawHtml);
  for (const [token, val] of Object.entries(values)) {
    const safeVal = String(val ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
    out = out.split(token).join(safeVal);
  }
  return out;
}

const DANGEROUS_PAIRED_TAGS =
  /<(script|iframe|object|embed|applet|svg|math|style|form|textarea|select|button|noscript|template|frameset)\b[\s\S]*?>[\s\S]*?<\/\1\s*>/gi;
const DANGEROUS_VOID_OR_UNPAIRED_TAGS =
  /<\/?(script|iframe|object|embed|applet|svg|math|style|form|input|textarea|select|button|option|link|meta|base|frame|frameset|noscript|template)\b[^>]*>/gi;
const EVENT_HANDLER_ATTR =
  /(\s|\/)on[a-z0-9_-]+\s*=\s*(?:"[\s\S]*?"|'[\s\S]*?'|[^\s>]+)/gi;
const UNSAFE_ATTR_NAMES =
  /(\s|\/)(srcdoc|formaction)\s*=\s*(?:"[\s\S]*?"|'[\s\S]*?'|[^\s>]+)/gi;
const URI_ATTR =
  /(\s|\/)(href|src|action|poster|background|xlink:href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
const STYLE_ATTR =
  /(\s|\/)style\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;

function isUnsafeUri(value: string): boolean {
  // Strip ASCII control chars & whitespace to catch obfuscated `java\tscript:`.
  const normalized = value.replace(/[\u0000-\u0020]+/g, "").toLowerCase();
  if (
    normalized.startsWith("javascript:") ||
    normalized.startsWith("vbscript:") ||
    normalized.startsWith("data:text/html") ||
    normalized.startsWith("data:image/svg+xml")
  ) {
    return true;
  }
  return false;
}

function sanitizeInlineStyle(styleValue: string): string {
  return styleValue
    .replace(/expression\s*\([\s\S]*?\)/gi, "")
    .replace(/-moz-binding\s*:[^;"]*/gi, "")
    .replace(/behavior\s*:[^;"]*/gi, "")
    .replace(/@import[^;"]*;?/gi, "")
    .replace(/url\s*\(\s*(['"]?)([\s\S]*?)\1\s*\)/gi, (full, _q, inner: string) =>
      isUnsafeUri(inner) ? "none" : full
    );
}

export function sanitizeTemplateHtml(raw: string): string {
  let out = String(raw ?? "");
  // Repeat up to 5 passes so nested tags like `<scr<script>ipt>` cannot survive.
  for (let pass = 0; pass < 5; pass += 1) {
    const prev = out;
    out = out
      .replace(DANGEROUS_PAIRED_TAGS, "")
      .replace(DANGEROUS_VOID_OR_UNPAIRED_TAGS, "")
      .replace(EVENT_HANDLER_ATTR, "$1")
      .replace(UNSAFE_ATTR_NAMES, "$1");
    if (out === prev) break;
  }

  out = out.replace(URI_ATTR, (full, lead: string, attr: string, dq?: string, sq?: string, bare?: string) => {
    const val = dq ?? sq ?? bare ?? "";
    if (isUnsafeUri(val)) return `${lead}${attr}="#"`;
    return full;
  });

  out = out.replace(STYLE_ATTR, (_full, lead: string, dq?: string, sq?: string) => {
    const quote = dq !== undefined ? '"' : "'";
    const cleaned = sanitizeInlineStyle(dq ?? sq ?? "");
    return `${lead}style=${quote}${cleaned}${quote}`;
  });

  return out;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
let templatesCache: { schoolId: string; items: Array<Record<string, unknown> & { id: string }>; at: number } | null = null;

export function getTemplatesCache(schoolId: string): Array<Record<string, unknown> & { id: string }> | null {
  if (templatesCache && templatesCache.schoolId === schoolId && Date.now() - templatesCache.at < CACHE_TTL_MS) {
    return templatesCache.items;
  }
  return null;
}

export function setTemplatesCache(schoolId: string, items: Array<Record<string, unknown> & { id: string }>): void {
  templatesCache = { schoolId, items, at: Date.now() };
}

export function clearTemplatesCache(): void {
  templatesCache = null;
}
