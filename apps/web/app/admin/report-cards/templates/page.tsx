"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, Eye, FileStack, Sparkles, Star } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import OverlayPortal from "@/components/OverlayPortal";
import { useAdminSession } from "@/components/AdminSessionContext";
import { usePopup } from "@/components/CenterPopup";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";
import { applyTemplatePlaceholders, type DocumentTemplateRecord } from "@/lib/templateUtils";
import { SCHOOL_CONTACT } from "@sri-narayana/shared";

export default function ReportCardTemplatesPage() {
  const { hasPermission } = useAdminSession();
  const popup = usePopup();
  const canView = hasPermission("exams.view") || hasPermission("settings.view");
  const canEdit = hasPermission("settings.edit");

  const [templates, setTemplates] = useState<DocumentTemplateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [previewItem, setPreviewItem] = useState<DocumentTemplateRecord | null>(null);

  const load = useCallback(async () => {
    if (!canView) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await adminApiRequest<{ ok?: boolean; templates?: DocumentTemplateRecord[] }>(
        "/api/admin/templates?category=report_card",
        undefined,
        { fresh: true }
      );
      setTemplates(res.templates ?? []);
    } catch (err) {
      setError(err instanceof AdminApiError ? err.message : "Failed to load report card templates");
    } finally {
      setLoading(false);
    }
  }, [canView]);

  useEffect(() => {
    void load();
  }, [load]);

  const setDefaultTemplate = async (item: DocumentTemplateRecord) => {
    if (!canEdit) return;
    try {
      await adminApiRequest(`/api/admin/templates/${encodeURIComponent(item.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ isDefault: true })
      });
      window.dispatchEvent(new Event("snhs-templates-updated"));
      popup.success("Active template updated", `${item.name} is now active for Report Cards.`);
      await load();
    } catch (err) {
      popup.error("Update failed", err instanceof AdminApiError ? err.message : "Unable to update default.");
    }
  };

  if (!canView) {
    return (
      <section className="p-7">
        <div className="card p-5 font-semibold text-destructive">Access denied.</div>
      </section>
    );
  }

  return (
    <>
      <PageHeader
        title="Report Card Templates"
        description="View built-in and uploaded report card templates synced with Template Studio."
        action={
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/report-cards" className="btn-secondary text-sm">
              <ArrowLeft size={15} /> Back to Report Cards
            </Link>
            <Link href="/admin/templates?category=report_card" className="btn-primary text-sm">
              <Sparkles size={15} /> Open Template Studio
            </Link>
          </div>
        }
      />

      <section className="space-y-4 p-4 md:p-7">
        {error && (
          <div className="card border-l-4 border-l-destructive p-4 text-sm font-semibold text-destructive">
            {error}
          </div>
        )}

        {loading ? (
          <div className="card p-8 text-center text-sm font-semibold text-muted-foreground">Loading templates…</div>
        ) : templates.length === 0 ? (
          <div className="card p-10 text-center">
            <FileStack size={28} className="mx-auto text-muted-foreground" />
            <p className="mt-2 font-bold text-foreground">No report card templates found</p>
            <Link href="/admin/templates?category=report_card" className="btn-primary mt-4 inline-flex text-sm">
              Upload Template
            </Link>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {templates.map((item) => (
              <article key={item.id} className="card flex flex-col justify-between gap-4 p-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-muted-foreground">
                        {item.isBuiltIn ? "Built-In" : "Custom"} · {String(item.format || "html").toUpperCase()}
                      </span>
                      <h3 className="mt-2 text-base font-extrabold text-foreground">{item.name}</h3>
                    </div>
                    {item.isDefault && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#e6f8ef] px-2.5 py-1 text-[11px] font-extrabold text-[#0f8d52]">
                        <CheckCircle2 size={12} /> Active
                      </span>
                    )}
                  </div>
                  {item.notes && <p className="mt-2 text-xs text-muted-foreground">{item.notes}</p>}
                </div>

                <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                  <button type="button" className="btn-secondary !py-1.5 text-xs" onClick={() => setPreviewItem(item)}>
                    <Eye size={14} /> Preview
                  </button>
                  {canEdit && !item.isDefault && (
                    <button
                      type="button"
                      className="btn-primary !py-1.5 text-xs"
                      onClick={() => void setDefaultTemplate(item)}
                    >
                      <Star size={14} /> Set active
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
            <div className="card flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden">
              <div className="flex items-center justify-between border-b border-border px-5 py-3">
                <h2 className="text-base font-extrabold text-foreground">{previewItem.name}</h2>
                <button type="button" className="btn-secondary !py-1 text-xs" onClick={() => setPreviewItem(null)}>
                  Close
                </button>
              </div>
              <div className="flex-1 overflow-auto bg-white p-5 text-slate-900">
                {previewItem.format === "html" ? (
                  <div
                    dangerouslySetInnerHTML={{
                      __html: applyTemplatePlaceholders(previewItem.content, {
                        "{{schoolName}}": SCHOOL_CONTACT.name,
                        "{{studentName}}": "Aarav Sharma",
                        "{{admissionNumber}}": "ADM-2026-0142",
                        "{{className}}": "Class 8",
                        "{{section}}": "A",
                        "{{fatherName}}": "Rajesh Sharma",
                        "{{issueDate}}": "2026-12-02"
                      })
                    }}
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">File template: {previewItem.fileName || previewItem.name}</p>
                )}
              </div>
            </div>
          </div>
        </OverlayPortal>
      )}
    </>
  );
}
