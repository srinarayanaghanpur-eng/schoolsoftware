"use client";

import type { CSSProperties } from "react";
import {
  PAGE_PRESET_SPECS,
  applyTemplatePlaceholders,
  getDefaultVisualConfig,
  isSafeTemplateImageDataUrl,
  resolvePlainPlaceholders,
  sanitizeVisualConfig,
  type DocumentTemplateRecord,
  type VisualFieldPlacement
} from "@/lib/templateUtils";

export interface DocumentRenderProps {
  template: DocumentTemplateRecord;
  values: Record<string, string>;
  /** Optional photo data URL / https URL for {{studentPhoto}} image slot */
  photoUrl?: string;
  /** Optional QR data URL for {{qrCodeImage}} / visual QR toggle */
  qrDataUrl?: string;
  /** Preview mode scales the document cleanly on screen without printing @page overrides */
  previewScale?: number;
  /** When false and template.format === "image", hides background on print for pre-printed paper */
  isPrinting?: boolean;
  className?: string;
}

function renderFieldValue(field: VisualFieldPlacement, values: Record<string, string>): string {
  const rawBody = field.text?.trim() ? field.text : field.token;
  const resolved = resolvePlainPlaceholders(rawBody, values).trim();
  const prefix = field.label?.trim() ? `${field.label.trim()} ` : "";
  const combined = resolved ? `${prefix}${resolved}` : "";
  return field.uppercase ? combined.toUpperCase() : combined;
}

export function DocumentTemplateRenderer({
  template,
  values,
  photoUrl,
  qrDataUrl,
  previewScale,
  className = ""
}: DocumentRenderProps) {
  if (template.format === "html") {
    const html = applyTemplatePlaceholders(template.content || "", values);
    return (
      <div
        className={`tpl-rendered-html bg-white text-slate-900 ${className}`}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }

  if (template.format === "docx") {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-600">
        DOCX template <strong>{template.fileName || template.name}</strong> is configured for Word export.
      </div>
    );
  }

  const config = sanitizeVisualConfig(
    template.visualConfig ?? getDefaultVisualConfig(template.category),
    template.category
  );
  const spec = PAGE_PRESET_SPECS[config.pagePreset];
  const hasImageBg = template.format === "image" && isSafeTemplateImageDataUrl(template.content || "");
  const isCompact = config.pagePreset === "cr80_portrait";

  const wrapperStyle: CSSProperties = {
    width: `${spec.widthMm}mm`,
    height: `${spec.heightMm}mm`,
    backgroundColor: config.backgroundColor || "#ffffff",
    position: "relative",
    boxSizing: "border-box",
    overflow: "hidden",
    fontFamily: config.borderStyle === "classic" ? 'Georgia, "Times New Roman", serif' : "Arial, Helvetica, sans-serif",
    color: "#111827",
    ...(previewScale ? { transform: `scale(${previewScale})`, transformOrigin: "top center" } : {})
  };

  const borderCss: CSSProperties =
    config.borderStyle === "double"
      ? { border: `3px double ${config.accentColor}` }
      : config.borderStyle === "classic"
        ? { border: `2px solid ${config.accentColor}`, outline: `1px solid ${config.accentColor}`, outlineOffset: "-5px" }
        : config.borderStyle === "simple"
          ? { border: `1.5px solid ${config.accentColor}` }
          : {};

  const schoolName = values["{{schoolName}}"] || "Sri Narayana High School";
  const schoolAddress = values["{{schoolAddress}}"] || "";
  const schoolPhone = values["{{schoolPhone}}"] || "";

  return (
    <div
      className={`tpl-visual-sheet mx-auto shadow-sm print:shadow-none ${
        hasImageBg && !config.printBackground ? "tpl-hide-bg-on-print" : ""
      } ${className}`}
      style={{ ...wrapperStyle, ...borderCss }}
    >
      {hasImageBg && (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={template.content}
          alt={template.name}
          className={`tpl-bg-img pointer-events-none absolute inset-0 h-full w-full object-fill ${
            !config.printBackground ? "print:hidden" : ""
          }`}
        />
      )}

      {/* Optional built-in header banner for no-code visual presets */}
      {config.showHeader && template.format === "visual" && (
        <div
          className="relative z-10 flex items-center gap-2 border-b-2 px-4 py-2.5"
          style={{
            borderColor: config.accentColor,
            padding: isCompact ? "2.5mm 3mm" : "4mm 7mm"
          }}
        >
          {config.showLogo && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src="/certificate-logo.png"
              alt="Logo"
              style={{ width: isCompact ? "9mm" : "15mm", height: isCompact ? "9mm" : "15mm", objectFit: "contain" }}
            />
          )}
          <div className="min-w-0 flex-1 text-center">
            <h1
              className="font-extrabold uppercase leading-tight"
              style={{
                color: config.accentColor,
                fontSize: isCompact ? "7pt" : "15pt",
                margin: 0
              }}
            >
              {schoolName}
            </h1>
            {!isCompact && (schoolAddress || schoolPhone) && (
              <p style={{ margin: "2px 0 0", fontSize: "8.5pt", color: "#374151" }}>
                {[schoolAddress, schoolPhone ? `Ph: ${schoolPhone}` : ""].filter(Boolean).join(" · ")}
              </p>
            )}
          </div>
          {config.showQr && qrDataUrl && !isCompact && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={qrDataUrl} alt="Verify QR" style={{ width: "14mm", height: "14mm" }} />
          )}
        </div>
      )}

      {/* Banner Title + Body paragraph in pure visual mode */}
      {template.format === "visual" && config.title && (
        <div
          className="relative z-10 mx-auto text-center font-extrabold uppercase tracking-wider text-white"
          style={{
            backgroundColor: config.accentColor,
            fontSize: isCompact ? "6.5pt" : "10.5pt",
            padding: isCompact ? "1mm 2mm" : "1.5mm 6mm",
            marginTop: isCompact ? "1.5mm" : "3mm",
            width: isCompact ? "88%" : "fit-content",
            borderRadius: "4px",
            WebkitPrintColorAdjust: "exact",
            printColorAdjust: "exact"
          }}
        >
          {resolvePlainPlaceholders(config.title, values)}
        </div>
      )}

      {template.format === "visual" && config.subtitle && !isCompact && (
        <div className="relative z-10 mt-1 text-center text-[9.5pt] font-semibold text-slate-600">
          {resolvePlainPlaceholders(config.subtitle, values)}
        </div>
      )}

      {template.format === "visual" && config.bodyText.trim() && (
        <div
          className="relative z-10 whitespace-pre-line leading-relaxed text-slate-900"
          style={{
            padding: isCompact ? "2mm 3mm" : "5mm 9mm",
            fontSize: isCompact ? "7pt" : "11pt"
          }}
        >
          {resolvePlainPlaceholders(config.bodyText, values)}
        </div>
      )}

      {/* Positioned Overlay Fields (works on BOTH Visual Builder AND Uploaded Image Backgrounds) */}
      {config.fields.map((field) => {
        if (field.kind === "photo") {
          const safePhoto =
            photoUrl && (/^https?:\/\//i.test(photoUrl) || isSafeTemplateImageDataUrl(photoUrl))
              ? photoUrl
              : "";
          return (
            <div
              key={field.id}
              className="absolute z-20 flex items-center justify-center overflow-hidden rounded border border-slate-300 bg-slate-100"
              style={{
                left: `${field.xPct}%`,
                top: `${field.yPct}%`,
                width: `${field.widthPct}%`,
                aspectRatio: "1 / 1.15"
              }}
            >
              {safePhoto ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={safePhoto} alt="Student" className="h-full w-full object-cover" />
              ) : (
                <span className="text-[7pt] font-bold text-slate-400">PHOTO</span>
              )}
            </div>
          );
        }

        if (field.kind === "qr") {
          if (!qrDataUrl) return null;
          return (
            <div
              key={field.id}
              className="absolute z-20"
              style={{ left: `${field.xPct}%`, top: `${field.yPct}%`, width: `${field.widthPct}%` }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qrDataUrl} alt="QR" className="h-auto w-full object-contain" />
            </div>
          );
        }

        const display = renderFieldValue(field, values);
        if (!display) return null;
        return (
          <div
            key={field.id}
            className="absolute z-20 break-words leading-snug"
            style={{
              left: `${field.xPct}%`,
              top: `${field.yPct}%`,
              width: `${field.widthPct}%`,
              fontSize: `${field.fontSizePt}pt`,
              fontWeight: field.fontWeight === "bold" ? 700 : 400,
              textAlign: field.align,
              color: field.color,
              borderBottom: field.underline ? "1px dotted #111827" : undefined,
              paddingBottom: field.underline ? "1px" : undefined
            }}
          >
            {display}
          </div>
        );
      })}

      {/* Optional footer signatures for pure visual mode */}
      {template.format === "visual" && (config.footerLeft || config.footerRight) && (
        <div
          className="absolute inset-x-0 bottom-0 z-10 flex items-end justify-between"
          style={{
            padding: isCompact ? "2mm 3mm" : "4mm 9mm",
            fontSize: isCompact ? "6.5pt" : "9.5pt",
            fontWeight: 700
          }}
        >
          <div className="min-w-[26%] border-t border-slate-700 pt-1 text-center">
            {resolvePlainPlaceholders(config.footerLeft, values)}
          </div>
          <div className="min-w-[26%] border-t border-slate-700 pt-1 text-center">
            {resolvePlainPlaceholders(config.footerRight, values)}
          </div>
        </div>
      )}
    </div>
  );
}
