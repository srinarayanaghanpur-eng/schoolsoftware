export const TEMPLATE_CATEGORIES = [
  "certificate",
  "id_card",
  "report_card",
  "fee_receipt",
  "admission_form"
] as const;

export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number];

export type TemplateFormat = "visual" | "image" | "html" | "docx";

export type TemplatePagePreset = "a5_landscape" | "a4_portrait" | "cr80_portrait";

export const PAGE_PRESET_SPECS: Record<
  TemplatePagePreset,
  { label: string; widthMm: number; heightMm: number; cssSize: string }
> = {
  a5_landscape: { label: "A5 Landscape (Certificate / Slip)", widthMm: 210, heightMm: 148, cssSize: "210mm 148mm" },
  a4_portrait: { label: "A4 Portrait (Receipt / Report / Admission)", widthMm: 210, heightMm: 297, cssSize: "A4 portrait" },
  cr80_portrait: { label: "CR80 ID Card (54 × 86 mm)", widthMm: 54, heightMm: 86, cssSize: "54mm 86mm" }
};

export interface VisualFieldPlacement {
  id: string;
  token: string;
  label?: string;
  text?: string;
  xPct: number;
  yPct: number;
  widthPct: number;
  fontSizePt: number;
  fontWeight: "normal" | "bold";
  align: "left" | "center" | "right";
  color: string;
  uppercase?: boolean;
  underline?: boolean;
  kind?: "text" | "photo" | "qr";
}

export interface VisualTemplateConfig {
  pagePreset: TemplatePagePreset;
  showHeader: boolean;
  showLogo: boolean;
  showQr: boolean;
  printBackground: boolean;
  accentColor: string;
  backgroundColor: string;
  borderStyle: "classic" | "double" | "simple" | "none";
  title: string;
  subtitle: string;
  bodyText: string;
  footerLeft: string;
  footerRight: string;
  fields: VisualFieldPlacement[];
}

export interface PlaceholderSpec {
  token: string;
  label: string;
  sample: string;
  group: "Student" | "School & Document" | "Fee Receipt" | "Exam & Staff";
}

export const TEMPLATE_PLACEHOLDERS: PlaceholderSpec[] = [
  { token: "{{schoolName}}", label: "School Name", sample: "Sri Narayana High School", group: "School & Document" },
  { token: "{{schoolAddress}}", label: "School Address", sample: "Ghanpur, Jayashankar Bhupalpally, T.S.", group: "School & Document" },
  { token: "{{schoolPhone}}", label: "School Phone", sample: "6300038389", group: "School & Document" },
  { token: "{{academicYear}}", label: "Academic Year", sample: "2026-27", group: "School & Document" },
  { token: "{{issueDate}}", label: "Issue Date", sample: "03-12-2026", group: "School & Document" },
  { token: "{{certificateNumber}}", label: "Certificate No.", sample: "SNHS/CERT/2026/089", group: "School & Document" },

  { token: "{{studentName}}", label: "Student Name", sample: "Aarav Sharma", group: "Student" },
  { token: "{{admissionNumber}}", label: "Admission No.", sample: "ADM-2026-0142", group: "Student" },
  { token: "{{rollNumber}}", label: "Roll No.", sample: "14", group: "Student" },
  { token: "{{className}}", label: "Class", sample: "8th Class", group: "Student" },
  { token: "{{section}}", label: "Section", sample: "A", group: "Student" },
  { token: "{{fatherName}}", label: "Father's Name", sample: "Rajesh Sharma", group: "Student" },
  { token: "{{motherName}}", label: "Mother's Name", sample: "Lakshmi Sharma", group: "Student" },
  { token: "{{parentMobile}}", label: "Parent Mobile", sample: "9876543210", group: "Student" },
  { token: "{{dateOfBirth}}", label: "Date of Birth", sample: "15-06-2013", group: "Student" },
  { token: "{{dobWords}}", label: "DOB in Words", sample: "Fifteenth June Two Thousand Thirteen", group: "Student" },
  { token: "{{admissionDate}}", label: "Admission Date", sample: "12-06-2022", group: "Student" },
  { token: "{{gender}}", label: "Gender", sample: "Male", group: "Student" },
  { token: "{{bloodGroup}}", label: "Blood Group", sample: "O+", group: "Student" },
  { token: "{{address}}", label: "Address", sample: "Main Road, Ghanpur, Bhupalpally", group: "Student" },
  { token: "{{conduct}}", label: "Conduct", sample: "Good", group: "Student" },
  { token: "{{studyFrom}}", label: "Studied From", sample: "1st Class", group: "Student" },
  { token: "{{studyTo}}", label: "Studied To", sample: "8th Class", group: "Student" },

  { token: "{{receiptNumber}}", label: "Receipt No.", sample: "SNHS-2026-0042", group: "Fee Receipt" },
  { token: "{{amountPaid}}", label: "Amount Paid", sample: "₹12,500", group: "Fee Receipt" },
  { token: "{{balanceDue}}", label: "Balance Due", sample: "₹4,500", group: "Fee Receipt" },
  { token: "{{paymentMethod}}", label: "Payment Method", sample: "UPI / Cash", group: "Fee Receipt" },
  { token: "{{paymentType}}", label: "Fee Head / Type", sample: "Tuition Fee", group: "Fee Receipt" },
  { token: "{{paymentDate}}", label: "Payment Date", sample: "03-12-2026", group: "Fee Receipt" },

  { token: "{{examName}}", label: "Exam Name", sample: "SA-1 Examination", group: "Exam & Staff" },
  { token: "{{totalMarks}}", label: "Total Marks", sample: "542", group: "Exam & Staff" },
  { token: "{{maxMarks}}", label: "Max Marks", sample: "600", group: "Exam & Staff" },
  { token: "{{percentage}}", label: "Percentage", sample: "90.33%", group: "Exam & Staff" },
  { token: "{{grade}}", label: "Grade", sample: "A+", group: "Exam & Staff" },
  { token: "{{rank}}", label: "Class Rank", sample: "2", group: "Exam & Staff" },
  { token: "{{employeeId}}", label: "Employee ID", sample: "EMP-014", group: "Exam & Staff" },
  { token: "{{designation}}", label: "Designation", sample: "Teacher", group: "Exam & Staff" },
  { token: "{{busRoute}}", label: "Bus Route", sample: "Route 2 - Mulugu", group: "Exam & Staff" }
];

export const TEMPLATE_SAMPLE_VALUES: Record<string, string> = Object.fromEntries(
  TEMPLATE_PLACEHOLDERS.map((p) => [p.token, p.sample])
);

export interface DocumentTemplateRecord {
  id: string;
  name: string;
  category: TemplateCategory;
  format: TemplateFormat;
  fileName?: string;
  mimeType?: string;
  content: string;
  visualConfig?: VisualTemplateConfig;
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

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num * 100) / 100));
}

function cleanColor(val: unknown, fallback: string): string {
  const raw = typeof val === "string" ? val.trim() : "";
  return HEX_COLOR_RE.test(raw) ? raw : fallback;
}

/**
 * Accepts strictly raster data URLs (`png`, `jpeg`, `jpg`, `webp`) so uploaded image
 * templates can never smuggle active SVG scripts or `data:text/html` payloads.
 */
export function isSafeTemplateImageDataUrl(value: string): boolean {
  const clean = String(value ?? "").trim();
  return /^data:image\/(?:png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(clean);
}

/**
 * Pure text token replacement (returns plain text — never HTML) for visual/image templates.
 */
export function resolvePlainPlaceholders(text: string, values: Record<string, string>): string {
  let out = String(text ?? "");
  for (const [token, val] of Object.entries(values)) {
    out = out.split(token).join(String(val ?? ""));
  }
  return out;
}

export function getDefaultVisualConfig(category: TemplateCategory): VisualTemplateConfig {
  switch (category) {
    case "id_card":
      return {
        pagePreset: "cr80_portrait",
        showHeader: true,
        showLogo: true,
        showQr: false,
        printBackground: true,
        accentColor: "#1f3490",
        backgroundColor: "#ffffff",
        borderStyle: "simple",
        title: "IDENTITY CARD",
        subtitle: "{{schoolName}}",
        bodyText: "",
        footerLeft: "ID: {{admissionNumber}}",
        footerRight: "Principal",
        fields: [
          { id: "f-photo", token: "{{studentPhoto}}", xPct: 30, yPct: 16, widthPct: 40, fontSizePt: 9, fontWeight: "bold", align: "center", color: "#1f3490", kind: "photo" },
          { id: "f-name", token: "{{studentName}}", xPct: 8, yPct: 49, widthPct: 84, fontSizePt: 10, fontWeight: "bold", align: "center", color: "#1f3490", uppercase: true },
          { id: "f-class", token: "{{className}}", label: "Class:", xPct: 8, yPct: 58, widthPct: 84, fontSizePt: 8, fontWeight: "bold", align: "center", color: "#111827" },
          { id: "f-adm", token: "{{admissionNumber}}", label: "Adm No:", xPct: 8, yPct: 65, widthPct: 84, fontSizePt: 8, fontWeight: "normal", align: "center", color: "#374151" },
          { id: "f-father", token: "{{fatherName}}", label: "Father:", xPct: 8, yPct: 72, widthPct: 84, fontSizePt: 7.5, fontWeight: "normal", align: "center", color: "#374151" },
          { id: "f-mob", token: "{{parentMobile}}", label: "Phone:", xPct: 8, yPct: 79, widthPct: 84, fontSizePt: 7.5, fontWeight: "bold", align: "center", color: "#111827" }
        ]
      };
    case "fee_receipt":
      return {
        pagePreset: "a4_portrait",
        showHeader: true,
        showLogo: true,
        showQr: true,
        printBackground: true,
        accentColor: "#3033a1",
        backgroundColor: "#ffffff",
        borderStyle: "simple",
        title: "FEE PAYMENT RECEIPT",
        subtitle: "Official School Fee Acknowledgement ({{academicYear}})",
        bodyText:
          "Received with thanks from {{studentName}} (Admission No: {{admissionNumber}}, Class {{className}} {{section}}), an amount of {{amountPaid}} towards {{paymentType}} via {{paymentMethod}} on {{paymentDate}}.\n\nReceipt No: {{receiptNumber}} | Remaining Balance Due: {{balanceDue}}",
        footerLeft: "Parent / Payer",
        footerRight: "Authorized Signatory",
        fields: [
          { id: "r-no", token: "{{receiptNumber}}", label: "Receipt #:", xPct: 8, yPct: 24, widthPct: 42, fontSizePt: 11, fontWeight: "bold", align: "left", color: "#111827" },
          { id: "r-date", token: "{{paymentDate}}", label: "Date:", xPct: 56, yPct: 24, widthPct: 36, fontSizePt: 11, fontWeight: "normal", align: "right", color: "#111827" },
          { id: "r-stu", token: "{{studentName}}", label: "Student:", xPct: 8, yPct: 32, widthPct: 54, fontSizePt: 12, fontWeight: "bold", align: "left", color: "#1e293b" },
          { id: "r-cls", token: "{{className}}", label: "Class:", xPct: 64, yPct: 32, widthPct: 28, fontSizePt: 11, fontWeight: "bold", align: "right", color: "#1e293b" },
          { id: "r-amt", token: "{{amountPaid}}", label: "Amount Paid:", xPct: 8, yPct: 42, widthPct: 44, fontSizePt: 14, fontWeight: "bold", align: "left", color: "#13a961" },
          { id: "r-due", token: "{{balanceDue}}", label: "Balance Due:", xPct: 54, yPct: 42, widthPct: 38, fontSizePt: 12, fontWeight: "bold", align: "right", color: "#111827" }
        ]
      };
    case "report_card":
      return {
        pagePreset: "a4_portrait",
        showHeader: true,
        showLogo: true,
        showQr: false,
        printBackground: true,
        accentColor: "#1a237e",
        backgroundColor: "#ffffff",
        borderStyle: "double",
        title: "PROGRESS REPORT CARD",
        subtitle: "{{examName}} · Academic Year {{academicYear}}",
        bodyText:
          "Student Name: {{studentName}} | Admission No: {{admissionNumber}} | Class: {{className}} {{section}}\nTotal Marks: {{totalMarks}} / {{maxMarks}} ({{percentage}}) | Overall Grade: {{grade}} | Rank: {{rank}}",
        footerLeft: "Class Teacher",
        footerRight: "Principal",
        fields: [
          { id: "rc-stu", token: "{{studentName}}", label: "Student:", xPct: 8, yPct: 24, widthPct: 50, fontSizePt: 12, fontWeight: "bold", align: "left", color: "#111827" },
          { id: "rc-adm", token: "{{admissionNumber}}", label: "Adm No:", xPct: 60, yPct: 24, widthPct: 32, fontSizePt: 11, fontWeight: "bold", align: "right", color: "#111827" },
          { id: "rc-cls", token: "{{className}}", label: "Class:", xPct: 8, yPct: 30, widthPct: 40, fontSizePt: 11, fontWeight: "normal", align: "left", color: "#374151" },
          { id: "rc-tot", token: "{{totalMarks}}", label: "Marks:", xPct: 8, yPct: 78, widthPct: 28, fontSizePt: 12, fontWeight: "bold", align: "left", color: "#1a237e" },
          { id: "rc-pct", token: "{{percentage}}", label: "Percent:", xPct: 38, yPct: 78, widthPct: 28, fontSizePt: 12, fontWeight: "bold", align: "center", color: "#13a961" },
          { id: "rc-grd", token: "{{grade}}", label: "Grade:", xPct: 68, yPct: 78, widthPct: 24, fontSizePt: 12, fontWeight: "bold", align: "right", color: "#1a237e" }
        ]
      };
    case "admission_form":
      return {
        pagePreset: "a4_portrait",
        showHeader: true,
        showLogo: true,
        showQr: false,
        printBackground: true,
        accentColor: "#1a237e",
        backgroundColor: "#ffffff",
        borderStyle: "simple",
        title: "STUDENT ADMISSION RECORD",
        subtitle: "Academic Year {{academicYear}}",
        bodyText:
          "Student Name: {{studentName}} ({{gender}}) | Admission No: {{admissionNumber}} | Class: {{className}} {{section}}\nDate of Birth: {{dateOfBirth}} | Father: {{fatherName}} | Mother: {{motherName}} | Mobile: {{parentMobile}}\nAddress: {{address}}",
        footerLeft: "Parent / Guardian Signature",
        footerRight: "Head of Institution",
        fields: [
          { id: "af-adm", token: "{{admissionNumber}}", label: "Adm No:", xPct: 8, yPct: 23, widthPct: 40, fontSizePt: 11, fontWeight: "bold", align: "left", color: "#111827" },
          { id: "af-date", token: "{{admissionDate}}", label: "Adm Date:", xPct: 54, yPct: 23, widthPct: 38, fontSizePt: 11, fontWeight: "normal", align: "right", color: "#111827" },
          { id: "af-name", token: "{{studentName}}", label: "Student:", xPct: 8, yPct: 29, widthPct: 65, fontSizePt: 12, fontWeight: "bold", align: "left", color: "#1a237e" },
          { id: "af-dob", token: "{{dateOfBirth}}", label: "DOB:", xPct: 8, yPct: 35, widthPct: 44, fontSizePt: 11, fontWeight: "normal", align: "left", color: "#111827" },
          { id: "af-father", token: "{{fatherName}}", label: "Father:", xPct: 8, yPct: 41, widthPct: 50, fontSizePt: 11, fontWeight: "normal", align: "left", color: "#111827" },
          { id: "af-mob", token: "{{parentMobile}}", label: "Mobile:", xPct: 60, yPct: 41, widthPct: 32, fontSizePt: 11, fontWeight: "bold", align: "right", color: "#111827" }
        ]
      };
    default:
      return {
        pagePreset: "a5_landscape",
        showHeader: true,
        showLogo: true,
        showQr: true,
        printBackground: true,
        accentColor: "#1a237e",
        backgroundColor: "#ffffff",
        borderStyle: "classic",
        title: "STUDY, CONDUCT & BONAFIDE CERTIFICATE",
        subtitle: "(Nursery to 10th) English Medium School",
        bodyText:
          "This is to certify that {{studentName}}, S/o or D/o {{fatherName}} (Admission No: {{admissionNumber}}), is/was a bonafide student of this institution studying in {{className}} {{section}} during {{academicYear}}. His/her Date of Birth as per school records is {{dateOfBirth}} ({{dobWords}}). His/her conduct is {{conduct}}.",
        footerLeft: "Admn. In-charge",
        footerRight: "Head Master",
        fields: [
          { id: "c-adm", token: "{{admissionNumber}}", label: "Admn No:", xPct: 7, yPct: 26, widthPct: 38, fontSizePt: 10.5, fontWeight: "bold", align: "left", color: "#0b1b5a" },
          { id: "c-date", token: "{{issueDate}}", label: "Date:", xPct: 62, yPct: 26, widthPct: 31, fontSizePt: 10.5, fontWeight: "bold", align: "right", color: "#0b1b5a" },
          { id: "c-name", token: "{{studentName}}", xPct: 34, yPct: 38, widthPct: 58, fontSizePt: 12, fontWeight: "bold", align: "center", color: "#0b1b5a", underline: true },
          { id: "c-father", token: "{{fatherName}}", xPct: 24, yPct: 46, widthPct: 68, fontSizePt: 11, fontWeight: "bold", align: "center", color: "#0b1b5a", underline: true },
          { id: "c-dob", token: "{{dateOfBirth}}", xPct: 50, yPct: 54, widthPct: 40, fontSizePt: 11, fontWeight: "bold", align: "center", color: "#0b1b5a", underline: true },
          { id: "c-dobw", token: "{{dobWords}}", xPct: 16, yPct: 62, widthPct: 76, fontSizePt: 10, fontWeight: "bold", align: "center", color: "#0b1b5a", underline: true },
          { id: "c-cond", token: "{{conduct}}", xPct: 30, yPct: 70, widthPct: 38, fontSizePt: 11, fontWeight: "bold", align: "center", color: "#0b1b5a", underline: true }
        ]
      };
  }
}

/**
 * Validates and clamps any untrusted visual/overlay layout payload before saving to Firestore.
 */
export function sanitizeVisualConfig(raw: unknown, category: TemplateCategory): VisualTemplateConfig {
  const defaults = getDefaultVisualConfig(category);
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};

  const pagePreset: TemplatePagePreset =
    src.pagePreset === "a4_portrait" || src.pagePreset === "a5_landscape" || src.pagePreset === "cr80_portrait"
      ? src.pagePreset
      : defaults.pagePreset;

  const borderStyle =
    src.borderStyle === "classic" || src.borderStyle === "double" || src.borderStyle === "simple" || src.borderStyle === "none"
      ? src.borderStyle
      : defaults.borderStyle;

  const rawFields = Array.isArray(src.fields) ? src.fields.slice(0, 40) : defaults.fields;
  const fields: VisualFieldPlacement[] = rawFields.map((item, idx) => {
    const f = item && typeof item === "object" && !Array.isArray(item) ? (item as Record<string, unknown>) : {};
    const align = f.align === "center" || f.align === "right" ? f.align : "left";
    const kind = f.kind === "photo" || f.kind === "qr" ? f.kind : "text";
    return {
      id: typeof f.id === "string" && f.id.trim() ? f.id.trim().slice(0, 40) : `field-${idx + 1}`,
      token: typeof f.token === "string" ? f.token.trim().slice(0, 80) : "{{studentName}}",
      label: typeof f.label === "string" ? f.label.slice(0, 60) : undefined,
      text: typeof f.text === "string" ? f.text.slice(0, 300) : undefined,
      xPct: clampNum(f.xPct, 0, 96, 10),
      yPct: clampNum(f.yPct, 0, 96, 20),
      widthPct: clampNum(f.widthPct, 5, 100, 40),
      fontSizePt: clampNum(f.fontSizePt, 6, 42, 11),
      fontWeight: f.fontWeight === "normal" ? "normal" : "bold",
      align,
      color: cleanColor(f.color, "#111827"),
      uppercase: Boolean(f.uppercase),
      underline: Boolean(f.underline),
      kind
    };
  });

  return {
    pagePreset,
    showHeader: typeof src.showHeader === "boolean" ? src.showHeader : defaults.showHeader,
    showLogo: typeof src.showLogo === "boolean" ? src.showLogo : defaults.showLogo,
    showQr: typeof src.showQr === "boolean" ? src.showQr : defaults.showQr,
    printBackground: typeof src.printBackground === "boolean" ? src.printBackground : true,
    accentColor: cleanColor(src.accentColor, defaults.accentColor),
    backgroundColor: cleanColor(src.backgroundColor, defaults.backgroundColor),
    borderStyle,
    title: typeof src.title === "string" ? src.title.trim().slice(0, 140) : defaults.title,
    subtitle: typeof src.subtitle === "string" ? src.subtitle.trim().slice(0, 200) : defaults.subtitle,
    bodyText: typeof src.bodyText === "string" ? src.bodyText.slice(0, 4000) : defaults.bodyText,
    footerLeft: typeof src.footerLeft === "string" ? src.footerLeft.trim().slice(0, 80) : defaults.footerLeft,
    footerRight: typeof src.footerRight === "string" ? src.footerRight.trim().slice(0, 80) : defaults.footerRight,
    fields
  };
}
