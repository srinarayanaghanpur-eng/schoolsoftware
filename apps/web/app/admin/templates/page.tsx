"use client";

import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Download, Eye, FileCode2, FileStack, Image as ImageIcon, Plus, Star, Trash2, Upload, X } from "lucide-react";
import { SCHOOL_CONTACT } from "@sri-narayana/shared";
import { PageHeader } from "@/components/PageHeader";
import OverlayPortal from "@/components/OverlayPortal";
import { useAdminSession } from "@/components/AdminSessionContext";
import { usePopup } from "@/components/CenterPopup";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";
import { clearClientTemplateCache } from "@/lib/useActiveTemplate";

type TemplateCategory = "certificate" | "id_card" | "report_card" | "fee_receipt" | "admission_form";
type TemplateFormat = "html" | "docx" | "image";

type DocumentTemplate = {
  id: string;
  name: string;
  category: TemplateCategory;
  format: TemplateFormat;
  fileName?: string;
  mimeType?: string;
  content: string;
  sizeBytes?: number;
  isDefault?: boolean;
  isBuiltIn?: boolean;
  notes?: string;
  updatedByName?: string;
};

const CATEGORIES: Array<{ id: TemplateCategory | "all"; label: string }> = [
  { id: "all", label: "All Templates" },
  { id: "certificate", label: "Certificates" },
  { id: "id_card", label: "ID Cards" },
  { id: "report_card", label: "Report Cards" },
  { id: "fee_receipt", label: "Fee Receipts" },
  { id: "admission_form", label: "Admission Forms" }
];

const PLACEHOLDERS = [
  "{{schoolName}}",
  "{{studentName}}",
  "{{admissionNumber}}",
  "{{className}}",
  "{{section}}",
  "{{fatherName}}",
  "{{issueDate}}",
  "{{amountPaid}}",
  "{{certificateNumber}}"
];

const SAMPLE_VALUES: Record<string, string> = {
  "{{schoolName}}": SCHOOL_CONTACT.name,
  "{{studentName}}": "Aarav Sharma",
  "{{admissionNumber}}": "ADM-2026-0142",
  "{{className}}": "Class 8",
  "{{section}}": "A",
  "{{fatherName}}": "Rajesh Sharma",
  "{{issueDate}}": "2026-12-02",
  "{{amountPaid}}": "₹12,500",
  "{{certificateNumber}}": "SNHS/TC/2026/089"
};

const STARTER_HTML = `<div style="font-family: Georgia, serif; border: 3px double #1e293b; padding: 28px; max-width: 720px; margin: auto;">
  <div style="text-align:center; border-bottom: 1px solid #cbd5e1; padding-bottom: 12px;">
    <h1 style="margin:0; font-size:22px;">{{schoolName}}</h1>
    <p style="margin:4px 0 0; font-size:13px; color:#475569;">BONAFIDE / OFFICIAL CERTIFICATE</p>
  </div>
  <p style="margin-top:20px; font-size:15px; line-height:1.7;">
    This is to certify that <strong>{{studentName}}</strong> (Admission No: <strong>{{admissionNumber}}</strong>),
    son/daughter of <strong>{{fatherName}}</strong>, is a bonafide student of <strong>{{className}} {{section}}</strong>.
  </p>
  <div style="display:flex; justify-content:space-between; margin-top:36px; font-size:13px;">
    <span>Ref: {{certificateNumber}}<br/>Date: {{issueDate}}</span>
    <span><strong>Principal Signature</strong></span>
  </div>
</div>`;

function categoryLabel(cat: TemplateCategory) {
  return CATEGORIES.find((c) => c.id === cat)?.label ?? cat;
}

function renderSampleHtml(raw: string): string {
  let out = raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(['"]).*?\1/gi, "");
  for (const [token, sample] of Object.entries(SAMPLE_VALUES)) {
    out = out.split(token).join(sample);
  }
  return out;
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

  const [templates, setTemplates] = useState<DocumentTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeCategory, setActiveCategory] = useState<TemplateCategory | "all">(validInitialCategory);

  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<TemplateCategory>("certificate");
  const [format, setFormat] = useState<TemplateFormat>("html");
  const [fileName, setFileName] = useState("");
  const [mimeType, setMimeType] = useState("text/html");
  const [content, setContent] = useState(STARTER_HTML);
  const [notes, setNotes] = useState("");
  const [isDefault, setIsDefault] = useState(true);

  const [previewItem, setPreviewItem] = useState<DocumentTemplate | null>(null);

  const load = useCallback(async () => {
    if (!canView) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await adminApiRequest<{ ok: boolean; templates: DocumentTemplate[] }>(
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
    window.addEventListener("snhs-force-sync", handleSync);
    return () => window.removeEventListener("snhs-force-sync", handleSync);
  }, [load]);

  const filtered = useMemo(() => {
    if (activeCategory === "all") return templates;
    return templates.filter((item) => item.category === activeCategory);
  }, [activeCategory, templates]);

  const handleFilePick = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 430 * 1024) {
      popup.error("File too large", "Please keep uploaded templates under 430 KB so they stay Spark-safe without external buckets.");
      event.target.value = "";
      return;
    }

    const lower = file.name.toLowerCase();
    setFileName(file.name);
    if (!name.trim()) {
      setName(file.name.replace(/\.[^.]+$/, ""));
    }

    if (lower.endsWith(".html") || lower.endsWith(".htm") || lower.endsWith(".svg")) {
      const text = await file.text();
      setFormat("html");
      setMimeType(file.type || "text/html");
      setContent(text);
      return;
    }

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("Could not read file"));
      reader.readAsDataURL(file);
    });

    if (lower.endsWith(".docx") || file.type.includes("wordprocessingml")) {
      setFormat("docx");
      setMimeType(file.type || "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    } else {
      setFormat("image");
      setMimeType(file.type || "image/png");
    }
    setContent(dataUrl);
  };

  const resetForm = () => {
    setName("");
    setCategory("certificate");
    setFormat("html");
    setFileName("");
    setMimeType("text/html");
    setContent(STARTER_HTML);
    setNotes("");
    setIsDefault(true);
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (!canEdit || saving) return;
    if (!name.trim() || !content.trim()) {
      popup.error("Missing details", "Template name and content/file are required.");
      return;
    }

    setSaving(true);
    try {
      await adminApiRequest("/api/admin/templates", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          category,
          format,
          fileName: fileName.trim(),
          mimeType,
          content,
          isDefault,
          notes: notes.trim()
        })
      });
      clearClientTemplateCache();
      window.dispatchEvent(new Event("snhs-templates-updated"));
      popup.success("Template uploaded", `${name.trim()} is now saved.`);
      setShowCreate(false);
      resetForm();
      await load();
    } catch (err) {
      popup.error("Upload failed", err instanceof AdminApiError ? err.message : "Could not save template.");
    } finally {
      setSaving(false);
    }
  };

  const markDefault = async (item: DocumentTemplate) => {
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

  const removeTemplate = async (item: DocumentTemplate) => {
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
        title="Template Uploader Studio"
        description="Upload and customize school templates for certificates, ID cards, report cards, fee receipts, and admission forms."
        action={
          canEdit ? (
            <button
              type="button"
              className="btn-primary inline-flex items-center gap-2"
              onClick={() => {
                resetForm();
                setShowCreate(true);
              }}
            >
              <Plus size={16} /> Upload / Create template
            </button>
          ) : undefined
        }
      />

      <section className="space-y-5 p-4 md:p-7">
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveCategory(tab.id)}
              className={`rounded-full px-3.5 py-2 text-xs font-extrabold transition ${
                activeCategory === tab.id
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "bg-card text-muted-foreground ring-1 ring-border hover:bg-muted hover:text-foreground"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="card flex items-center justify-between gap-3 border-l-4 border-l-destructive p-4 text-sm font-semibold text-destructive">
            <span>{error}</span>
            <button type="button" className="btn-secondary !py-1.5 text-xs" onClick={() => void load()}>
              Retry
            </button>
          </div>
        )}

        {showCreate && (
          <form onSubmit={handleSave} className="card space-y-4 p-5">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h2 className="text-base font-extrabold text-foreground">New Template</h2>
                <p className="text-xs text-muted-foreground">
                  Upload a .docx, .html, .svg, or image file (max 430 KB), or edit the HTML template directly.
                </p>
              </div>
              <button type="button" onClick={() => setShowCreate(false)} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted">
                <X size={18} />
              </button>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-muted-foreground">Template Name</label>
                <input
                  className="field"
                  required
                  placeholder="e.g., Bonafide Certificate 2026"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-muted-foreground">Category</label>
                <select className="field" value={category} onChange={(e) => setCategory(e.target.value as TemplateCategory)}>
                  {CATEGORIES.filter((c) => c.id !== "all").map((c) => (
                    <option key={c.id} value={c.id}>{c.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-muted-foreground">Upload File (.docx / .html / image)</label>
                <label className="field flex cursor-pointer items-center gap-2 text-xs font-bold text-primary">
                  <Upload size={15} />
                  <span className="truncate">{fileName || "Choose file…"}</span>
                  <input type="file" accept=".docx,.html,.htm,.svg,.png,.jpg,.jpeg,.webp" className="hidden" onChange={handleFilePick} />
                </label>
              </div>
            </div>

            {format === "html" ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-bold text-muted-foreground">Insert placeholder:</span>
                  {PLACEHOLDERS.map((token) => (
                    <button
                      key={token}
                      type="button"
                      onClick={() => setContent((prev) => `${prev}\n${token}`)}
                      className="rounded-md border border-border bg-muted px-2 py-1 font-mono text-[11px] font-bold text-foreground hover:border-primary"
                    >
                      {token}
                    </button>
                  ))}
                </div>
                <textarea
                  className="field min-h-[200px] font-mono text-xs"
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                />
              </div>
            ) : (
              <div className="rounded-xl border border-border bg-muted/40 p-4 text-xs font-semibold text-foreground">
                Loaded {format.toUpperCase()} file: <span className="font-mono">{fileName || "uploaded file"}</span> (
                {Math.round(content.length / 1024)} KB)
              </div>
            )}

            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-muted-foreground">Notes (optional)</label>
                <input className="field" placeholder="Usage notes or paper size (A4 / CR80)" value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>
              <label className="flex items-center gap-2 self-end pb-2 text-sm font-bold text-foreground">
                <input type="checkbox" className="h-4 w-4 accent-primary" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} />
                Set as active default for {categoryLabel(category)}
              </label>
            </div>

            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setShowCreate(false)}>
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? "Saving…" : "Save template"}
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <div className="card p-8 text-center text-sm font-semibold text-muted-foreground">Loading templates…</div>
        ) : filtered.length === 0 ? (
          <div className="card p-10 text-center">
            <FileStack size={28} className="mx-auto text-muted-foreground" />
            <h2 className="mt-3 text-base font-extrabold text-foreground">No uploaded templates yet</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Upload your school&apos;s certificate, ID card, receipt, report card, or admission form template to override built-in layouts.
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
                        {categoryLabel(item.category)} · {item.isBuiltIn ? "Built-In" : item.format.toUpperCase()}
                      </span>
                      <h3 className="mt-2 truncate text-base font-extrabold text-foreground">{item.name}</h3>
                    </div>
                    {item.isDefault && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#e6f8ef] px-2.5 py-1 text-[11px] font-extrabold text-[#0f8d52] dark:bg-emerald-950/50 dark:text-emerald-300">
                        <CheckCircle2 size={12} /> Active
                      </span>
                    )}
                  </div>
                  {item.fileName && (
                    <p className="mt-1 truncate text-xs font-mono text-muted-foreground">{item.fileName}</p>
                  )}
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
                  {item.format !== "html" && (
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
            <div className="card flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden">
              <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
                <div className="flex items-center gap-2">
                  {previewItem.format === "html" ? <FileCode2 size={18} className="text-primary" /> : <ImageIcon size={18} className="text-primary" />}
                  <h2 className="text-base font-extrabold text-foreground">{previewItem.name} — Sample Preview</h2>
                </div>
                <button type="button" onClick={() => setPreviewItem(null)} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted">
                  <X size={18} />
                </button>
              </div>
              <div className="overflow-y-auto bg-white p-6 text-slate-900">
                {previewItem.format === "html" ? (
                  <div dangerouslySetInnerHTML={{ __html: renderSampleHtml(previewItem.content) }} />
                ) : previewItem.format === "image" ? (
                  <img src={previewItem.content} alt={previewItem.name} className="mx-auto max-h-[65vh] rounded-lg border" />
                ) : (
                  <div className="space-y-3 py-8 text-center">
                    <p className="text-sm font-bold">DOCX template file ready: {previewItem.fileName || previewItem.name}</p>
                    <a href={previewItem.content} download={previewItem.fileName || `${previewItem.name}.docx`} className="btn-primary inline-flex items-center gap-2">
                      <Download size={15} /> Download .docx template
                    </a>
                  </div>
                )}
              </div>
            </div>
          </div>
        </OverlayPortal>
      )}
    </>
  );
}
