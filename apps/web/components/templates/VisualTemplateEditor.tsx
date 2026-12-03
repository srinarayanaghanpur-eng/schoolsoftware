"use client";

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  CheckSquare,
  Eye,
  FileCode2,
  Image as ImageIcon,
  LayoutTemplate,
  Move,
  Plus,
  Trash2,
  Upload,
  X
} from "lucide-react";
import {
  PAGE_PRESET_SPECS,
  TEMPLATE_PLACEHOLDERS,
  TEMPLATE_SAMPLE_VALUES,
  applyTemplatePlaceholders,
  getDefaultVisualConfig,
  isSafeTemplateImageDataUrl,
  resolvePlainPlaceholders,
  sanitizeVisualConfig,
  type DocumentTemplateRecord,
  type TemplateCategory,
  type TemplateFormat,
  type TemplatePagePreset,
  type VisualFieldPlacement,
  type VisualTemplateConfig
} from "@/lib/templateUtils";

const CATEGORY_LABELS: Array<{ id: TemplateCategory; label: string }> = [
  { id: "certificate", label: "Certificates" },
  { id: "id_card", label: "ID Cards" },
  { id: "report_card", label: "Report Cards" },
  { id: "fee_receipt", label: "Fee Receipts" },
  { id: "admission_form", label: "Admission Forms" }
];

const STARTER_HTML = `<div style="font-family: Georgia, serif; border: 3px double #1e293b; padding: 28px; max-width: 720px; margin: auto;">
  <div style="text-align:center; border-bottom: 1px solid #cbd5e1; padding-bottom: 12px;">
    <h1 style="margin:0; font-size:22px;">{{schoolName}}</h1>
    <p style="margin:4px 0 0; font-size:13px; color:#475569;">OFFICIAL DOCUMENT</p>
  </div>
  <p style="margin-top:20px; font-size:15px; line-height:1.7;">
    This is to certify that <strong>{{studentName}}</strong> (Admission No: <strong>{{admissionNumber}}</strong>),
    S/o or D/o <strong>{{fatherName}}</strong>, is studying in <strong>{{className}} {{section}}</strong>.
  </p>
  <div style="display:flex; justify-content:space-between; margin-top:36px; font-size:13px;">
    <span>Ref: {{certificateNumber}}<br/>Date: {{issueDate}}</span>
    <span><strong>Principal Signature</strong></span>
  </div>
</div>`;

export interface VisualEditorSavePayload {
  editingId?: string;
  name: string;
  category: TemplateCategory;
  format: TemplateFormat;
  fileName: string;
  mimeType: string;
  content: string;
  visualConfig?: VisualTemplateConfig;
  isDefault: boolean;
  notes: string;
}

export function VisualTemplateEditor({
  initialTemplate,
  initialCategory = "certificate",
  saving,
  onSave,
  onCancel,
  onError
}: {
  initialTemplate?: DocumentTemplateRecord | null;
  initialCategory?: TemplateCategory;
  saving: boolean;
  onSave: (payload: VisualEditorSavePayload) => Promise<void> | void;
  onCancel: () => void;
  onError: (title: string, detail?: string) => void;
}) {
  const startCategory = initialTemplate?.category ?? initialCategory;
  const startFormat: TemplateFormat = initialTemplate?.format ?? "visual";

  const [name, setName] = useState(initialTemplate?.name ?? "");
  const [category, setCategory] = useState<TemplateCategory>(startCategory);
  const [format, setFormat] = useState<TemplateFormat>(startFormat);
  const [fileName, setFileName] = useState(initialTemplate?.fileName ?? "");
  const [mimeType, setMimeType] = useState(initialTemplate?.mimeType ?? "application/json");
  const [content, setContent] = useState(
    initialTemplate?.content ?? (startFormat === "html" ? STARTER_HTML : "")
  );
  const [notes, setNotes] = useState(initialTemplate?.notes ?? "");
  const [isDefault, setIsDefault] = useState(initialTemplate ? Boolean(initialTemplate.isDefault) : true);
  const [visualConfig, setVisualConfig] = useState<VisualTemplateConfig>(() =>
    initialTemplate?.visualConfig
      ? sanitizeVisualConfig(initialTemplate.visualConfig, startCategory)
      : getDefaultVisualConfig(startCategory)
  );
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(
    () => visualConfig.fields[0]?.id ?? null
  );
  const [showSampleData, setShowSampleData] = useState(true);
  const [placeholderGroup, setPlaceholderGroup] = useState<string>("All");

  const canvasRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origXPct: number;
    origYPct: number;
  } | null>(null);

  const selectedField = visualConfig.fields.find((f) => f.id === selectedFieldId) ?? null;
  const presetSpec = PAGE_PRESET_SPECS[visualConfig.pagePreset];
  const aspectRatio = `${presetSpec.widthMm} / ${presetSpec.heightMm}`;

  const handleCategoryChange = (nextCategory: TemplateCategory) => {
    setCategory(nextCategory);
    if (!initialTemplate) {
      const fresh = getDefaultVisualConfig(nextCategory);
      setVisualConfig(fresh);
      setSelectedFieldId(fresh.fields[0]?.id ?? null);
    }
  };

  const handleModeSwitch = (nextFormat: TemplateFormat) => {
    setFormat(nextFormat);
    if (nextFormat === "html" && (!content || content.startsWith("data:"))) {
      setContent(STARTER_HTML);
      setMimeType("text/html");
    } else if (nextFormat === "visual") {
      setMimeType("application/json");
    }
  };

  const handleFilePick = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 430 * 1024) {
      onError(
        "File too large",
        "Keep uploaded template files under 430 KB (resize/compress PNG or JPG slightly) so Firestore Spark stays fast."
      );
      event.target.value = "";
      return;
    }

    const lower = file.name.toLowerCase();
    setFileName(file.name);
    if (!name.trim()) setName(file.name.replace(/\.[^.]+$/, ""));

    if (lower.endsWith(".html") || lower.endsWith(".htm")) {
      const text = await file.text();
      setFormat("html");
      setMimeType("text/html");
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
      setContent(dataUrl);
      return;
    }

    if (!isSafeTemplateImageDataUrl(dataUrl)) {
      onError("Unsupported file type", "For Image Overlay, upload a PNG, JPG, or WEBP image (SVG scripts are blocked).");
      event.target.value = "";
      return;
    }

    setFormat("image");
    setMimeType(file.type || "image/png");
    setContent(dataUrl);
  };

  const addOverlayField = (token: string, kind: "text" | "photo" | "qr" = "text") => {
    const id = `fld-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const nextField: VisualFieldPlacement = {
      id,
      token,
      xPct: 14,
      yPct: Math.min(82, 22 + ((visualConfig.fields.length * 7) % 55)),
      widthPct: kind === "photo" ? 18 : kind === "qr" ? 14 : 38,
      fontSizePt: visualConfig.pagePreset === "cr80_portrait" ? 8 : 11,
      fontWeight: "bold",
      align: kind === "text" ? "left" : "center",
      color: visualConfig.accentColor || "#111827",
      kind
    };
    setVisualConfig((prev) => ({ ...prev, fields: [...prev.fields, nextField] }));
    setSelectedFieldId(id);
  };

  const updateField = (id: string, patch: Partial<VisualFieldPlacement>) => {
    setVisualConfig((prev) => ({
      ...prev,
      fields: prev.fields.map((f) => (f.id === id ? { ...f, ...patch } : f))
    }));
  };

  const removeField = (id: string) => {
    setVisualConfig((prev) => ({
      ...prev,
      fields: prev.fields.filter((f) => f.id !== id)
    }));
    if (selectedFieldId === id) setSelectedFieldId(null);
  };

  const onFieldPointerDown = (e: React.PointerEvent<HTMLDivElement>, field: VisualFieldPlacement) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setSelectedFieldId(field.id);
    dragStateRef.current = {
      id: field.id,
      startX: e.clientX,
      startY: e.clientY,
      origXPct: field.xPct,
      origYPct: field.yPct
    };
  };

  const onFieldPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    const box = canvasRef.current;
    if (!drag || !box) return;
    const rect = box.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const dxPct = ((e.clientX - drag.startX) / rect.width) * 100;
    const dyPct = ((e.clientY - drag.startY) / rect.height) * 100;
    const nextX = Math.max(0, Math.min(92, Math.round((drag.origXPct + dxPct) * 10) / 10));
    const nextY = Math.max(0, Math.min(92, Math.round((drag.origYPct + dyPct) * 10) / 10));
    updateField(drag.id, { xPct: nextX, yPct: nextY });
  };

  const onFieldPointerUp = () => {
    dragStateRef.current = null;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      onError("Missing name", "Please enter a template name.");
      return;
    }
    if (format === "image" && !isSafeTemplateImageDataUrl(content)) {
      onError("Background image missing", "Please upload a PNG, JPG, or WEBP background template image.");
      return;
    }
    if ((format === "html" || format === "docx") && !content.trim()) {
      onError("Content required", "Please provide HTML or upload a DOCX file.");
      return;
    }

    await onSave({
      editingId: initialTemplate?.id,
      name: name.trim(),
      category,
      format,
      fileName: fileName.trim(),
      mimeType,
      content: format === "visual" ? "" : content,
      visualConfig: format === "visual" || format === "image" ? visualConfig : undefined,
      isDefault,
      notes: notes.trim()
    });
  };

  const visiblePlaceholders =
    placeholderGroup === "All"
      ? TEMPLATE_PLACEHOLDERS
      : TEMPLATE_PLACEHOLDERS.filter((p) => p.group === placeholderGroup);

  const editorIsVisual = format === "visual" || format === "image";

  return (
    <form onSubmit={handleSubmit} className="card space-y-5 p-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div>
          <h2 className="text-base font-extrabold text-foreground">
            {initialTemplate ? `Edit Template — ${initialTemplate.name}` : "No-Code Visual Template Builder"}
          </h2>
          <p className="text-xs text-muted-foreground">
            Build from a preset layout OR upload your blank school scan (PNG/JPG) and drag data fields onto the lines.
          </p>
        </div>
        <button type="button" onClick={onCancel} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted">
          <X size={18} />
        </button>
      </div>

      {/* Mode Switcher */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => handleModeSwitch("visual")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
            format === "visual"
              ? "bg-primary text-primary-foreground shadow-sm"
              : "bg-muted text-muted-foreground hover:text-foreground"
          }`}
        >
          <LayoutTemplate size={14} /> Visual Designer (No Code)
        </button>
        <button
          type="button"
          onClick={() => handleModeSwitch("image")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
            format === "image"
              ? "bg-primary text-primary-foreground shadow-sm"
              : "bg-muted text-muted-foreground hover:text-foreground"
          }`}
        >
          <ImageIcon size={14} /> Blank Scan / Image Overlay
        </button>
        <button
          type="button"
          onClick={() => handleModeSwitch("html")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
            format === "html" || format === "docx"
              ? "bg-primary text-primary-foreground shadow-sm"
              : "bg-muted text-muted-foreground hover:text-foreground"
          }`}
        >
          <FileCode2 size={14} /> Advanced HTML / DOCX Upload
        </button>
      </div>

      {/* Name, Category, Upload */}
      <div className="grid gap-4 md:grid-cols-3">
        <div>
          <label className="mb-1 block text-xs font-bold text-muted-foreground">Template Name *</label>
          <input
            className="field"
            required
            placeholder="e.g., Bonafide Certificate 2026"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-bold text-muted-foreground">Module Category</label>
          <select
            className="field"
            value={category}
            disabled={Boolean(initialTemplate)}
            onChange={(e) => handleCategoryChange(e.target.value as TemplateCategory)}
          >
            {CATEGORY_LABELS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-bold text-muted-foreground">
            {format === "image" ? "Upload Background Scan (PNG / JPG / WEBP)" : "Upload Template File (Optional)"}
          </label>
          <label className="field flex cursor-pointer items-center gap-2 text-xs font-bold text-primary">
            <Upload size={15} />
            <span className="truncate">{fileName || "Choose image, HTML, or DOCX…"}</span>
            <input
              type="file"
              accept=".png,.jpg,.jpeg,.webp,.html,.htm,.docx"
              className="hidden"
              onChange={handleFilePick}
            />
          </label>
        </div>
      </div>

      {editorIsVisual ? (
        <div className="grid gap-5 xl:grid-cols-[340px_1fr]">
          {/* Left Controls */}
          <div className="space-y-4 rounded-2xl border border-border bg-muted/20 p-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-muted-foreground">Paper Size</label>
                <select
                  className="field !py-1.5 text-xs"
                  value={visualConfig.pagePreset}
                  onChange={(e) =>
                    setVisualConfig((prev) => ({ ...prev, pagePreset: e.target.value as TemplatePagePreset }))
                  }
                >
                  {Object.entries(PAGE_PRESET_SPECS).map(([key, spec]) => (
                    <option key={key} value={key}>
                      {spec.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-muted-foreground">Border Style</label>
                <select
                  className="field !py-1.5 text-xs"
                  value={visualConfig.borderStyle}
                  onChange={(e) =>
                    setVisualConfig((prev) => ({
                      ...prev,
                      borderStyle: e.target.value as VisualTemplateConfig["borderStyle"]
                    }))
                  }
                >
                  <option value="classic">Classic</option>
                  <option value="double">Double Frame</option>
                  <option value="simple">Simple Border</option>
                  <option value="none">No Border</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="text-[11px] font-bold text-muted-foreground">
                Accent Color
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="color"
                    value={visualConfig.accentColor}
                    onChange={(e) => setVisualConfig((p) => ({ ...p, accentColor: e.target.value }))}
                    className="h-8 w-10 cursor-pointer rounded border border-border bg-white"
                  />
                  <span className="font-mono text-xs text-foreground">{visualConfig.accentColor}</span>
                </div>
              </label>
              <label className="text-[11px] font-bold text-muted-foreground">
                Paper Background
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="color"
                    value={visualConfig.backgroundColor}
                    onChange={(e) => setVisualConfig((p) => ({ ...p, backgroundColor: e.target.value }))}
                    className="h-8 w-10 cursor-pointer rounded border border-border bg-white"
                  />
                  <span className="font-mono text-xs text-foreground">{visualConfig.backgroundColor}</span>
                </div>
              </label>
            </div>

            {format === "image" ? (
              <label className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs font-bold text-foreground">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-primary"
                  checked={visualConfig.printBackground}
                  onChange={(e) => setVisualConfig((p) => ({ ...p, printBackground: e.target.checked }))}
                />
                Print background image (uncheck for pre-printed paper)
              </label>
            ) : (
              <div className="space-y-2.5">
                <div className="flex flex-wrap gap-3 text-xs font-bold">
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={visualConfig.showHeader}
                      onChange={(e) => setVisualConfig((p) => ({ ...p, showHeader: e.target.checked }))}
                    />
                    Header
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={visualConfig.showLogo}
                      onChange={(e) => setVisualConfig((p) => ({ ...p, showLogo: e.target.checked }))}
                    />
                    Logo
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={visualConfig.showQr}
                      onChange={(e) => setVisualConfig((p) => ({ ...p, showQr: e.target.checked }))}
                    />
                    Verify QR
                  </label>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-muted-foreground">Document Heading</label>
                  <input
                    className="field !py-1.5 text-xs"
                    value={visualConfig.title}
                    onChange={(e) => setVisualConfig((p) => ({ ...p, title: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-muted-foreground">Body Text (use {"{{tokens}}"})</label>
                  <textarea
                    rows={3}
                    className="field text-xs"
                    value={visualConfig.bodyText}
                    onChange={(e) => setVisualConfig((p) => ({ ...p, bodyText: e.target.value }))}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    className="field !py-1.5 text-xs"
                    placeholder="Left signature"
                    value={visualConfig.footerLeft}
                    onChange={(e) => setVisualConfig((p) => ({ ...p, footerLeft: e.target.value }))}
                  />
                  <input
                    className="field !py-1.5 text-xs"
                    placeholder="Right signature"
                    value={visualConfig.footerRight}
                    onChange={(e) => setVisualConfig((p) => ({ ...p, footerRight: e.target.value }))}
                  />
                </div>
              </div>
            )}

            {/* Add Floating Data Fields */}
            <div className="space-y-2 border-t border-border pt-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-foreground">Click to Drop Field on Canvas</span>
                <select
                  className="rounded-lg border border-border bg-card px-2 py-1 text-[11px] font-bold"
                  value={placeholderGroup}
                  onChange={(e) => setPlaceholderGroup(e.target.value)}
                >
                  <option value="All">All Fields</option>
                  <option value="Student">Student</option>
                  <option value="School & Document">School</option>
                  <option value="Fee Receipt">Fees</option>
                  <option value="Exam & Staff">Exam & Staff</option>
                </select>
              </div>

              <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto pr-1">
                {visiblePlaceholders.map((item) => (
                  <button
                    key={item.token}
                    type="button"
                    onClick={() => addOverlayField(item.token, "text")}
                    className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2 py-1 text-[11px] font-bold text-foreground hover:border-primary hover:text-primary"
                    title={`Add ${item.label} (${item.token})`}
                  >
                    <Plus size={11} /> {item.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => addOverlayField("{{studentPhoto}}", "photo")}
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-bold text-indigo-700"
                >
                  <Plus size={11} /> Photo Box
                </button>
                <button
                  type="button"
                  onClick={() => addOverlayField("{{qrCodeImage}}", "qr")}
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-bold text-indigo-700"
                >
                  <Plus size={11} /> QR Box
                </button>
              </div>
            </div>

            {/* Selected Field Properties */}
            {selectedField && (
              <div className="space-y-2.5 rounded-xl border border-primary/30 bg-primary/5 p-3">
                <div className="flex items-center justify-between">
                  <span className="truncate text-xs font-extrabold text-primary">
                    Selected: {selectedField.token}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeField(selectedField.id)}
                    className="rounded p-1 text-destructive hover:bg-destructive/10"
                    title="Remove field"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[10px] font-bold text-muted-foreground">
                    Label Prefix
                    <input
                      className="field mt-0.5 !py-1 text-xs"
                      value={selectedField.label ?? ""}
                      placeholder="e.g. Name:"
                      onChange={(e) => updateField(selectedField.id, { label: e.target.value })}
                    />
                  </label>
                  <label className="text-[10px] font-bold text-muted-foreground">
                    Font Size (pt)
                    <input
                      type="number"
                      min={6}
                      max={42}
                      step={0.5}
                      className="field mt-0.5 !py-1 text-xs"
                      value={selectedField.fontSizePt}
                      onChange={(e) => updateField(selectedField.id, { fontSizePt: Number(e.target.value) || 10 })}
                    />
                  </label>
                  <label className="text-[10px] font-bold text-muted-foreground">
                    X Position (%)
                    <input
                      type="number"
                      min={0}
                      max={95}
                      step={0.5}
                      className="field mt-0.5 !py-1 text-xs"
                      value={selectedField.xPct}
                      onChange={(e) => updateField(selectedField.id, { xPct: Number(e.target.value) || 0 })}
                    />
                  </label>
                  <label className="text-[10px] font-bold text-muted-foreground">
                    Y Position (%)
                    <input
                      type="number"
                      min={0}
                      max={95}
                      step={0.5}
                      className="field mt-0.5 !py-1 text-xs"
                      value={selectedField.yPct}
                      onChange={(e) => updateField(selectedField.id, { yPct: Number(e.target.value) || 0 })}
                    />
                  </label>
                  <label className="text-[10px] font-bold text-muted-foreground">
                    Width (%)
                    <input
                      type="number"
                      min={5}
                      max={100}
                      className="field mt-0.5 !py-1 text-xs"
                      value={selectedField.widthPct}
                      onChange={(e) => updateField(selectedField.id, { widthPct: Number(e.target.value) || 30 })}
                    />
                  </label>
                  <label className="text-[10px] font-bold text-muted-foreground">
                    Align
                    <select
                      className="field mt-0.5 !py-1 text-xs"
                      value={selectedField.align}
                      onChange={(e) =>
                        updateField(selectedField.id, { align: e.target.value as "left" | "center" | "right" })
                      }
                    >
                      <option value="left">Left</option>
                      <option value="center">Center</option>
                      <option value="right">Right</option>
                    </select>
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] font-bold">
                  <input
                    type="color"
                    value={selectedField.color}
                    onChange={(e) => updateField(selectedField.id, { color: e.target.value })}
                    className="h-6 w-8 cursor-pointer rounded border border-border"
                    title="Text Color"
                  />
                  <label className="flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={selectedField.fontWeight === "bold"}
                      onChange={(e) =>
                        updateField(selectedField.id, { fontWeight: e.target.checked ? "bold" : "normal" })
                      }
                    />
                    Bold
                  </label>
                  <label className="flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedField.uppercase)}
                      onChange={(e) => updateField(selectedField.id, { uppercase: e.target.checked })}
                    />
                    Caps
                  </label>
                  <label className="flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedField.underline)}
                      onChange={(e) => updateField(selectedField.id, { underline: e.target.checked })}
                    />
                    Underline
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* Right Live Drag & Drop Canvas */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/30 px-3 py-2">
              <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                <Move size={14} className="text-primary" />
                Drag any field directly on the sheet · Paper: {presetSpec.widthMm} × {presetSpec.heightMm} mm
              </div>
              <button
                type="button"
                onClick={() => setShowSampleData((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-extrabold text-foreground hover:bg-muted"
              >
                <Eye size={12} /> {showSampleData ? "Showing Sample Data" : "Showing Token Keys"}
              </button>
            </div>

            <div className="overflow-auto rounded-2xl border border-border bg-slate-200/70 p-4 dark:bg-slate-900/60">
              <div
                ref={canvasRef}
                onClick={() => setSelectedFieldId(null)}
                className="relative mx-auto w-full select-none shadow-lg"
                style={{
                  maxWidth: visualConfig.pagePreset === "cr80_portrait" ? "320px" : "680px",
                  aspectRatio,
                  backgroundColor: visualConfig.backgroundColor,
                  border:
                    visualConfig.borderStyle === "double"
                      ? `4px double ${visualConfig.accentColor}`
                      : visualConfig.borderStyle === "classic"
                        ? `2px solid ${visualConfig.accentColor}`
                        : visualConfig.borderStyle === "simple"
                          ? `1.5px solid ${visualConfig.accentColor}`
                          : "1px dashed #cbd5e1",
                  overflow: "hidden"
                }}
              >
                {format === "image" && isSafeTemplateImageDataUrl(content) ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={content}
                    alt="Uploaded template background"
                    className="pointer-events-none absolute inset-0 h-full w-full object-fill"
                  />
                ) : format === "image" ? (
                  <div className="flex h-full items-center justify-center p-6 text-center text-xs font-bold text-slate-500">
                    Upload a PNG / JPG scan on the top-right, then drag fields onto your blank spaces.
                  </div>
                ) : (
                  <div className="pointer-events-none flex h-full flex-col justify-between p-[4%]">
                    {visualConfig.showHeader && (
                      <div
                        className="flex items-center gap-2 border-b-2 pb-2 text-center"
                        style={{ borderColor: visualConfig.accentColor }}
                      >
                        {visualConfig.showLogo && (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img src="/certificate-logo.png" alt="" className="h-9 w-9 object-contain" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="font-extrabold uppercase leading-tight" style={{ color: visualConfig.accentColor }}>
                            {TEMPLATE_SAMPLE_VALUES["{{schoolName}}"]}
                          </div>
                          <div className="text-[10px] text-slate-500">{TEMPLATE_SAMPLE_VALUES["{{schoolAddress}}"]}</div>
                        </div>
                      </div>
                    )}
                    <div className="my-auto space-y-2 py-2 text-center">
                      {visualConfig.title && (
                        <div
                          className="mx-auto inline-block rounded px-3 py-1 text-xs font-extrabold uppercase text-white"
                          style={{ backgroundColor: visualConfig.accentColor }}
                        >
                          {resolvePlainPlaceholders(visualConfig.title, TEMPLATE_SAMPLE_VALUES)}
                        </div>
                      )}
                      {visualConfig.bodyText && (
                        <p className="whitespace-pre-line text-left text-[11px] leading-relaxed text-slate-800">
                          {showSampleData
                            ? resolvePlainPlaceholders(visualConfig.bodyText, TEMPLATE_SAMPLE_VALUES)
                            : visualConfig.bodyText}
                        </p>
                      )}
                    </div>
                    <div className="flex justify-between pt-2 text-[10px] font-bold text-slate-700">
                      <span className="border-t border-slate-500 px-3 pt-0.5">{visualConfig.footerLeft}</span>
                      <span className="border-t border-slate-500 px-3 pt-0.5">{visualConfig.footerRight}</span>
                    </div>
                  </div>
                )}

                {/* Draggable Positioned Overlay Fields */}
                {visualConfig.fields.map((field) => {
                  const selected = field.id === selectedFieldId;
                  const sampleVal =
                    field.kind === "photo"
                      ? "[Student Photo]"
                      : field.kind === "qr"
                        ? "[QR Code]"
                        : `${field.label ? `${field.label} ` : ""}${
                            showSampleData
                              ? resolvePlainPlaceholders(field.text?.trim() || field.token, TEMPLATE_SAMPLE_VALUES)
                              : field.token
                          }`;
                  return (
                    <div
                      key={field.id}
                      onPointerDown={(e) => onFieldPointerDown(e, field)}
                      onPointerMove={onFieldPointerMove}
                      onPointerUp={onFieldPointerUp}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedFieldId(field.id);
                      }}
                      className={`absolute z-20 cursor-grab rounded px-1 py-0.5 transition-shadow active:cursor-grabbing ${
                        selected
                          ? "bg-primary/15 ring-2 ring-primary"
                          : "bg-white/75 ring-1 ring-slate-400/50 hover:ring-primary"
                      }`}
                      style={{
                        left: `${field.xPct}%`,
                        top: `${field.yPct}%`,
                        width: `${field.widthPct}%`,
                        fontSize: `${Math.max(9, field.fontSizePt * 1.1)}px`,
                        fontWeight: field.fontWeight === "bold" ? 700 : 400,
                        textAlign: field.align,
                        color: field.color,
                        textTransform: field.uppercase ? "uppercase" : undefined,
                        textDecoration: field.underline ? "underline" : undefined
                      }}
                    >
                      {sampleVal}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      ) : format === "html" ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold text-muted-foreground">Insert placeholder:</span>
            {TEMPLATE_PLACEHOLDERS.slice(0, 18).map((item) => (
              <button
                key={item.token}
                type="button"
                onClick={() => setContent((prev) => `${prev}\n${item.token}`)}
                className="rounded-md border border-border bg-muted px-2 py-1 font-mono text-[11px] font-bold text-foreground hover:border-primary"
              >
                {item.token}
              </button>
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <textarea
              className="field min-h-[260px] font-mono text-xs"
              value={content}
              onChange={(e) => setContent(e.target.value)}
            />
            <div className="overflow-auto rounded-xl border border-border bg-white p-4 text-slate-900">
              <div className="mb-2 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Live Sample Preview</div>
              <div dangerouslySetInnerHTML={{ __html: applyTemplatePlaceholders(content, TEMPLATE_SAMPLE_VALUES) }} />
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-muted/40 p-4 text-xs font-semibold text-foreground">
          Loaded DOCX template: <span className="font-mono">{fileName || "template.docx"}</span> ({Math.round(content.length / 1024)} KB)
        </div>
      )}

      {/* Notes + Default + Actions */}
      <div className="grid gap-4 border-t border-border pt-4 md:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-bold text-muted-foreground">Notes (optional)</label>
          <input
            className="field"
            placeholder="e.g., Pre-printed school bond paper alignment / A5"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
        <label className="flex items-center gap-2 self-end pb-2 text-sm font-bold text-foreground">
          <input
            type="checkbox"
            className="h-4 w-4 accent-primary"
            checked={isDefault}
            onChange={(e) => setIsDefault(e.target.checked)}
          />
          <CheckSquare size={15} className="text-primary" />
          Set as active default for {CATEGORY_LABELS.find((c) => c.id === category)?.label}
        </label>
      </div>

      <div className="flex justify-end gap-2">
        <button type="button" className="btn-secondary" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn-primary" disabled={saving}>
          {saving ? "Saving…" : initialTemplate ? "Save Changes" : "Save Template"}
        </button>
      </div>
    </form>
  );
}
