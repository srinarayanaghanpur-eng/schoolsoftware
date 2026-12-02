export const TEMPLATE_CATEGORIES = [
  "certificate",
  "id_card",
  "report_card",
  "fee_receipt",
  "admission_form"
] as const;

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
