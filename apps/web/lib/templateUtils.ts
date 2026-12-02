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

export function sanitizeTemplateHtml(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(['"]).*?\1/gi, "")
    .replace(/\son[a-z]+\s*=\s*[^\s>]+/gi, "");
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
