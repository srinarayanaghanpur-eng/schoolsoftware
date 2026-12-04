"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  Download,
  Eye,
  FileCode2,
  FileStack,
  Image as ImageIcon,
  LayoutTemplate,
  Pencil,
  Plus,
  Star,
  Trash2,
  X
} from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import OverlayPortal from "@/components/OverlayPortal";
import { useAdminSession } from "@/components/AdminSessionContext";
import { usePopup } from "@/components/CenterPopup";
import { DocumentTemplateRenderer } from "@/components/templates/DocumentTemplateRenderer";
import { VisualTemplateEditor, type VisualEditorSavePayload } from "@/components/templates/VisualTemplateEditor";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";
import { clearClientTemplateCache } from "@/lib/useActiveTemplate";
import {
  TEMPLATE_SAMPLE_VALUES,
  type DocumentTemplateRecord,
  type TemplateCategory
} from "@/lib/templateUtils";

const CATEGORIES: Array<{ id: TemplateCategory | "all"; label: string }> = [
  { id: "all", label: "All Templates" },
  { id: "certificate", label: "Certificates" },
  { id: "id_card", label: "ID Cards" },
  { id: "report_card", label: "Report Cards" },
  { id: "fee_receipt", label: "Fee Receipts" },
  { id: "admission_form", label: "Admission Forms" }
];

function categoryLabel(cat: TemplateCategory) {
  return CATEGORIES.find((c) => c.id === cat)?.label ?? cat;
}

export default function TemplatesStudioPage() {
  const { hasPermission } = useAdminSession();
  const popup = usePopup();
  const canView = hasPermission("settings.view") || hasPermission("certificates.view");
  const canEdit = hasPermission("settings.edit");

  const searchParams = useSearchParams();
  const initialCategoryParam = searchParams.get("category") as TemplateCategory | null;
  const validInitialCategory =
    initialCategoryParam && ["certificate", "id_card", "report_card", "fee_receipt", "admission_form"].includes(initialCategoryParam)
      ? initialCategoryParam
      : "all";

  const [templates, setTemplates] = useState<DocumentTemplateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeCategory, setActiveCategory] = useState<TemplateCategory | "all">(validInitialCategory);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<DocumentTemplateRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [previewItem, setPreviewItem] = useState<DocumentTemplateRecord | null>(null);

  const load = useCallback(async () => {
    if (!canView) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await adminApiRequest<{ ok: boolean; templates: DocumentTemplateRecord[] }>(
        "/api/admin/templates",
        undefined,
        { fresh: true }
      );
      setTemplates(res.templates ?? []);
    } catch (err) {
      setError(err instanceof AdminApiError ? err.message : "Failed to load templates");
    } finally {
      setLoading(false);
    }
  }, [canView]);

  useEffect(() => {
    void load();
    const handleSync = () => {
      clearClientTemplateCache();
      void load();
    };
    window.addEventListener("snapi:force-sync", handleSync);
    window.addEventListener("snhs-force-sync", handleSync);
    return () => {
      window.removeEventListener("snapi:force-sync", handleSync);
      window.removeEventListener("snhs-force-sync", handleSync);
    };
  }, [load]);

  const filtered = useMemo(() => {
    if (activeCategory === "all") return templates;
    return templates.filter((item) => item.category === activeCategory);
  }, [activeCategory, templates]);

  const handleSave = async (payload: VisualEditorSavePayload) => {
    if (!canEdit || saving) return;
    setSaving(true);
    try {
      if (payload.editingId) {
        await adminApiRequest(`/api/admin/templates/${encodeURIComponent(payload.editingId)}`, {
          method: "PATCH",
          body: JSON.stringify({
            name: payload.name,
            content: payload.content,
            visualConfig: payload.visualConfig,
            isDefault: payload.isDefault,
            notes: payload.notes
          })
        });
        popup.success("Template updated", `${payload.name} changes are now live.`);
      } else {
        await adminApiRequest("/api/admin/templates", {
          method: "POST",
          body: JSON.stringify({
            name: payload.name,
            category: payload.category,
            format: payload.format,
            fileName: payload.fileName,
            mimeType: payload.mimeType,
            content: payload.content,
            visualConfig: payload.visualConfig,
            isDefault: payload.isDefault,
            notes: payload.notes
          })
        });
        popup.success("Template saved", `${payload.name} is now ready to print with real data.`);
      }
      clearClientTemplateCache();
      window.dispatchEvent(new Event("snhs-templates-updated"));
      setEditorOpen(false);
      setEditingTemplate(null);
      await load();
    } catch (err) {
      popup.error("Save failed", err instanceof AdminApiError ? err.message : "Could not save template.");
    } finally {
      setSaving(false);
    }
  };

  const markDefault = async (item: DocumentTemplateRecord) => {
    if (!canEdit) return;
    try {
      await adminApiRequest(`/api/admin/templates/${encodeURIComponent(item.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ isDefault: true })
      });
      clearClientTemplateCache();
      window.dispatchEvent(new Event("snhs-templates-updated"));
      popup.success("Default updated", `${item.name} is now active for ${categoryLabel(item.category)}.`);
      await load();
    } catch (err) {
      popup.error("Update failed", err instanceof AdminApiError ? err.message : "Unable to update default.");
    }
  };

  const removeTemplate = async (item: DocumentTemplateRecord) => {
    if (!canEdit || item.isBuiltIn) return;
    const ok = await popup.confirm("Delete template?", `Remove “${item.name}”?`, { okLabel: "Delete", danger: true });
    if (!ok) return;
    try {
      await adminApiRequest(`/api/admin/templates/${encodeURIComponent(item.id)}`, { method: "DELETE" });
      clearClientTemplateCache();
      window.dispatchEvent(new Event("snhs-templates-updated"));
      popup.success("Deleted");
      await load();
    } catch (err) {
      popup.error("Delete failed", err instanceof AdminApiError ? err.message : "Unable to delete template.");
    }
  };

  if (!canView) {
    return (
      <section className="p-4 md:p-7">
        <div className="card max-w-xl p-6 font-semibold text-destructive">Access denied.</div>
      </section>
    );
  }

  return (
    <>
      <PageHeader
        title="Visual Template Builder & Studio"
        description="Design print layouts visually or upload blank scans & drag data fields for Certificates, ID Cards, Report Cards, Receipts, and Admission Forms."
        action={
          canEdit ? (
            <button
              type="button"
              className="btn-primary inline-flex items-center gap-2"
              onClick={() => {
                setEditingTemplate(null);
                setEditorOpen(true);
              }}
            >
              <Plus size={16} /> Create / Overlay Template
            </button>
          ) : undefined
        }
      />

      <section className="space-y-5 p-4 md:p-7">
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((tab) => {
            const count = tab.id === "all" ? templates.length : templates.filter((t) => t.category === tab.id).length;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveCategory(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-extrabold transition ${
                  activeCategory === tab.id
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "bg-card text-muted-foreground ring-1 ring-border hover:bg-muted hover:text-foreground"
                }`}
              >
                <span>{tab.label}</span>
                <span className={`rounded-full px-1.5 py-0.5 text-[10px] ${activeCategory === tab.id ? "bg-white/20" : "bg-muted"}`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {error && (
          <div className="card flex items-center justify-between gap-3 border-l-4 border-l-destructive p-4 text-sm font-semibold text-destructive">
            <span>{error}</span>
            <button type="button" className="btn-secondary !py-1.5 text-xs" onClick={() => void load()}>
              Retry
            </button>
          </div>
        )}

        {editorOpen && canEdit && (
          <VisualTemplateEditor
            key={editingTemplate?.id || `new-${activeCategory}`}
            initialTemplate={editingTemplate}
            initialCategory={activeCategory === "all" ? "certificate" : activeCategory}
            saving={saving}
            onSave={handleSave}
            onCancel={() => {
              setEditorOpen(false);
              setEditingTemplate(null);
            }}
            onError={(t, d) => popup.error(t, d)}
          />
        )}

        {loading ? (
          <div className="card p-8 text-center text-sm font-semibold text-muted-foreground">Loading templates…</div>
        ) : filtered.length === 0 ? (
          <div className="card p-10 text-center">
            <FileStack size={28} className="mx-auto text-muted-foreground" />
            <h2 className="mt-3 text-base font-extrabold text-foreground">No templates in this category</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Click &ldquo;Create / Overlay Template&rdquo; above to design visually or upload your scanned stationery.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filtered.map((item) => (
              <article key={item.id} className="card flex flex-col justify-between gap-4 p-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-muted-foreground">
                        {categoryLabel(item.category)} ·{" "}
                        {item.isBuiltIn
                          ? "Built-In"
                          : item.format === "image"
                            ? "Image Overlay"
                            : item.format === "visual"
                              ? "Visual"
                              : item.format.toUpperCase()}
                      </span>
                      <h3 className="mt-2 truncate text-base font-extrabold text-foreground">{item.name}</h3>
                    </div>
                    {item.isDefault && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#e6f8ef] px-2.5 py-1 text-[11px] font-extrabold text-[#0f8d52] dark:bg-emerald-950/50 dark:text-emerald-300">
                        <CheckCircle2 size={12} /> Active
                      </span>
                    )}
                  </div>
                  {item.fileName && <p className="mt-1 truncate font-mono text-xs text-muted-foreground">{item.fileName}</p>}
                  {item.notes && <p className="mt-2 text-xs text-muted-foreground">{item.notes}</p>}
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                  <button
                    type="button"
                    className="btn-secondary !py-1.5 text-xs"
                    onClick={() => setPreviewItem(item)}
                  >
                    <Eye size={14} /> Preview
                  </button>
                  {canEdit && !item.isBuiltIn && item.format !== "docx" && (
                    <button
                      type="button"
                      className="btn-secondary !py-1.5 text-xs"
                      onClick={() => {
                        setEditingTemplate(item);
                        setEditorOpen(true);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                    >
                      <Pencil size={14} /> Edit
                    </button>
                  )}
                  {(item.format === "docx" || item.format === "image") && item.content && (
                    <a
                      href={item.content}
                      download={item.fileName || `${item.name}.${item.format === "docx" ? "docx" : "png"}`}
                      className="btn-secondary !py-1.5 text-xs"
                    >
                      <Download size={14} /> Download
                    </a>
                  )}
                  {canEdit && !item.isDefault && (
                    <button type="button" className="btn-secondary !py-1.5 text-xs" onClick={() => void markDefault(item)}>
                      <Star size={14} /> Set active
                    </button>
                  )}
                  {canEdit && !item.isBuiltIn && (
                    <button
                      type="button"
                      className="ml-auto rounded-lg p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      title="Delete template"
                      onClick={() => void removeTemplate(item)}
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {previewItem && (
        <OverlayPortal>
          <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
            <div className="card flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden">
              <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
                <div className="flex items-center gap-2">
                  {previewItem.format === "html" ? (
                    <FileCode2 size={18} className="text-primary" />
                  ) : previewItem.format === "visual" ? (
                    <LayoutTemplate size={18} className="text-primary" />
                  ) : (
                    <ImageIcon size={18} className="text-primary" />
                  )}
                  <h2 className="text-base font-extrabold text-foreground">{previewItem.name} — Sample Preview</h2>
                </div>
                <button type="button" onClick={() => setPreviewItem(null)} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted">
                  <X size={18} />
                </button>
              </div>
              <div className="overflow-auto bg-slate-100 p-6 text-slate-900">
                <DocumentTemplateRenderer template={previewItem} values={TEMPLATE_SAMPLE_VALUES} />
              </div>
            </div>
          </div>
        </OverlayPortal>
      )}
    </>
  );
}
