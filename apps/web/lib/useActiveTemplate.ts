"use client";

import { useEffect, useState } from "react";
import { adminApiRequest } from "@/lib/adminApiClient";
import { applyTemplatePlaceholders, type DocumentTemplateRecord, type TemplateCategory } from "@/lib/templateUtils";

const ACTIVE_CACHE = new Map<string, { template: DocumentTemplateRecord | null; at: number }>();
const CACHE_MS = 60_000;

export function clearClientTemplateCache() {
  ACTIVE_CACHE.clear();
}

/**
 * Fetches the active (default) template for a category, staying synced with
 * Template Studio updates (`snhs-templates-updated`) and Force Sync (`snhs-force-sync`).
 */
export function useActiveTemplate(category: TemplateCategory) {
  const cached = ACTIVE_CACHE.get(category);
  const [template, setTemplate] = useState<DocumentTemplateRecord | null>(
    cached && Date.now() - cached.at < CACHE_MS ? cached.template : null
  );
  const [loading, setLoading] = useState(!cached);

  useEffect(() => {
    let cancelled = false;

    const load = async (force = false) => {
      const existing = ACTIVE_CACHE.get(category);
      if (!force && existing && Date.now() - existing.at < CACHE_MS) {
        if (!cancelled) {
          setTemplate(existing.template);
          setLoading(false);
        }
        return;
      }
      try {
        const res = await adminApiRequest<{ ok?: boolean; templates?: DocumentTemplateRecord[] }>(
          `/api/admin/templates?category=${encodeURIComponent(category)}`,
          undefined,
          force ? { fresh: true } : undefined
        );
        const list = Array.isArray(res.templates) ? res.templates : [];
        const picked = list.find((t) => t.isDefault) ?? list.find((t) => t.isBuiltIn) ?? list[0] ?? null;
        ACTIVE_CACHE.set(category, { template: picked, at: Date.now() });
        if (!cancelled) setTemplate(picked);
      } catch {
        // Silent fallback so print pages work cleanly even if Templates Studio module is disabled
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load(false);

    const onUpdated = () => {
      ACTIVE_CACHE.delete(category);
      void load(true);
    };

    window.addEventListener("snhs-templates-updated", onUpdated);
    window.addEventListener("snhs-force-sync", onUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener("snhs-templates-updated", onUpdated);
      window.removeEventListener("snhs-force-sync", onUpdated);
    };
  }, [category]);

  const isCustomOverride = Boolean(
    template &&
      !template.isBuiltIn &&
      (template.format === "html" || template.format === "image" || template.format === "visual")
  );
  const renderHtml = (values: Record<string, string>) => {
    if (!template || template.format !== "html" || !template.content) return "";
    return applyTemplatePlaceholders(template.content, values);
  };

  return { template, isCustomOverride, loading, renderHtml };
}
