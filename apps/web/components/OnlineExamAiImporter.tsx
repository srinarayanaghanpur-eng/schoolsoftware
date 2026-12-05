"use client";

import { useState, type ChangeEvent } from "react";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";
import type { ParsedExamQuestion, ParsedExamSummary } from "@/lib/onlineExamAiParser";
import { parseOnlineExamInput } from "@/lib/onlineExamSmartParser";
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X
} from "lucide-react";

type ImportedExamQuestion = {
  prompt: string;
  options: string[];
  correctIndex: number;
  marks: string;
};

type ReviewQuestion = ParsedExamQuestion & {
  included: boolean;
};

type AttachedBinaryFile = {
  name: string;
  mimeType: string;
  dataBase64: string;
  sizeBytes: number;
};

type Props = {
  className: string;
  subject: string;
  existingQuestionCount: number;
  hasOnlyBlankPlaceholder: boolean;
  onImport: (questions: ImportedExamQuestion[], mode: "replace" | "append") => void;
  onClose: () => void;
};

const MAX_FILE_BYTES = 3 * 1024 * 1024;
const BINARY_MIME_BY_EXT: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp"
};
const TEXT_EXTS = new Set(["txt", "md", "csv", "json"]);
const EXCEL_EXTS = new Set(["xlsx", "xls"]);

const STATUS_BADGE: Record<
  ParsedExamQuestion["answerStatus"],
  { label: string; className: string }
> = {
  verified: {
    label: "Verified",
    className: "bg-[#e6f8ef] text-[#14a762]"
  },
  missing_in_input: {
    label: "Missing Answer — Check",
    className: "bg-[#fff4df] text-[#b8791a]"
  },
  mismatch: {
    label: "Mismatch — Check",
    className: "bg-[#ffebed] text-[#ed515d]"
  },
  uncertain: {
    label: "Needs Check",
    className: "bg-[#fff4df] text-[#b8791a]"
  }
};

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read file."));
    reader.onload = () => {
      const result = String(reader.result ?? "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.readAsDataURL(file);
  });
}

export function OnlineExamAiImporter({
  className,
  subject,
  existingQuestionCount,
  hasOnlyBlankPlaceholder,
  onImport,
  onClose
}: Props) {
  const [rawText, setRawText] = useState("");
  const [attachedFile, setAttachedFile] = useState<AttachedBinaryFile | null>(null);
  const [sourceNote, setSourceNote] = useState("");
  const [defaultMarks, setDefaultMarks] = useState("1");
  const [autoSolveMissing, setAutoSolveMissing] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState("");
  const [reviewList, setReviewList] = useState<ReviewQuestion[] | null>(null);
  const [summary, setSummary] = useState<ParsedExamSummary | null>(null);
  const [parseOrigin, setParseOrigin] = useState<"local" | "gemini" | "cache">("local");
  const [filterMode, setFilterMode] = useState<"all" | "needs_check">("all");

  async function handleFileSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setParseError("");
    if (file.size > MAX_FILE_BYTES) {
      setParseError("File is larger than 3 MB. Split large PDFs or paste the text directly.");
      return;
    }

    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";

    try {
      if (TEXT_EXTS.has(ext) || file.type.startsWith("text/")) {
        const text = (await file.text()).trim();
        setRawText((prev) => (prev.trim() ? `${prev.trim()}\n\n${text}` : text));
        setAttachedFile(null);
        setSourceNote(`Loaded text from ${file.name}`);
        return;
      }

      if (EXCEL_EXTS.has(ext)) {
        const buffer = await file.arrayBuffer();
        const XLSX = await import("xlsx");
        const workbook = XLSX.read(buffer, { type: "array" });
        const csvBlocks = workbook.SheetNames.map((name) => {
          const sheet = workbook.Sheets[name];
          const csv = XLSX.utils.sheet_to_csv(sheet, { blankrows: false }).trim();
          return csv ? `Sheet: ${name}\n${csv}` : "";
        }).filter(Boolean);
        if (csvBlocks.length === 0) {
          setParseError("The uploaded spreadsheet appears to be empty.");
          return;
        }
        const combined = csvBlocks.join("\n\n");
        setRawText((prev) => (prev.trim() ? `${prev.trim()}\n\n${combined}` : combined));
        setAttachedFile(null);
        setSourceNote(`Extracted ${workbook.SheetNames.length} sheet(s) from ${file.name}`);
        return;
      }

      const resolvedMime = BINARY_MIME_BY_EXT[ext] || file.type;
      if (Object.values(BINARY_MIME_BY_EXT).includes(resolvedMime)) {
        const dataBase64 = await readFileAsBase64(file);
        setAttachedFile({
          name: file.name,
          mimeType: resolvedMime,
          dataBase64,
          sizeBytes: file.size
        });
        setSourceNote(`Attached ${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB) — uses Gemini AI`);
        return;
      }

      setParseError(
        "Unsupported file format. Use TXT, CSV, MD, JSON, Excel (.xlsx/.xls), PDF, or an image (PNG/JPG/WEBP)."
      );
    } catch (err) {
      setParseError(err instanceof Error ? err.message : "Failed to read the uploaded file.");
    }
  }

  function runLocalSmartParse() {
    if (!rawText.trim()) {
      setParseError(
        attachedFile
          ? "Scanned PDF/Image files require Gemini AI below, or copy-paste the text directly for instant local parsing."
          : "Paste questions/answers or upload a TXT, CSV, Excel, or JSON file first."
      );
      return;
    }

    setParseError("");
    try {
      const parsed = parseOnlineExamInput(rawText, Number(defaultMarks) || 1);
      setReviewList(parsed.questions.map((q) => ({ ...q, included: true })));
      setSummary(parsed.summary);
      setParseOrigin("local");
      setFilterMode("all");
    } catch (err) {
      setParseError(err instanceof Error ? err.message : "Could not restructure the pasted questions.");
    }
  }

  async function runGeminiParse() {
    if (!rawText.trim() && !attachedFile) {
      setParseError("Paste questions/answers or upload a file first.");
      return;
    }

    setParsing(true);
    setParseError("");
    try {
      const response = await adminApiRequest<{
        ok: true;
        questions: ParsedExamQuestion[];
        summary: ParsedExamSummary;
        fromCache?: boolean;
      }>("/api/admin/online-exams/parse-questions", {
        method: "POST",
        body: JSON.stringify({
          rawText: rawText.trim(),
          defaultMarks: Number(defaultMarks) || 1,
          autoSolveMissing,
          className,
          subject,
          ...(attachedFile
            ? {
                file: {
                  name: attachedFile.name,
                  mimeType: attachedFile.mimeType,
                  dataBase64: attachedFile.dataBase64
                }
              }
            : {})
        })
      });

      setReviewList(
        (response.questions ?? []).map((q) => ({
          ...q,
          included: true
        }))
      );
      setSummary(response.summary ?? null);
      setParseOrigin(response.fromCache ? "cache" : "gemini");
      setFilterMode("all");
    } catch (err) {
      const msg =
        err instanceof AdminApiError || err instanceof Error
          ? err.message
          : "Gemini AI could not parse these questions.";
      const extraHint = rawText.trim()
        ? " You can click \"Restructure Instantly (No AI)\" to parse immediately without Gemini."
        : "";
      setParseError(`${msg}${extraHint}`);
    } finally {
      setParsing(false);
    }
  }

  function updateReviewItem(index: number, patch: Partial<ReviewQuestion>) {
    setReviewList((current) =>
      current ? current.map((item, i) => (i === index ? { ...item, ...patch } : item)) : current
    );
  }

  function updateReviewOption(qIndex: number, optIndex: number, value: string) {
    setReviewList((current) =>
      current
        ? current.map((item, i) => {
            if (i !== qIndex) return item;
            const nextOptions = [...item.options];
            nextOptions[optIndex] = value;
            return { ...item, options: nextOptions };
          })
        : current
    );
  }

  function applyImported(mode: "replace" | "append") {
    if (!reviewList) return;
    const selected = reviewList
      .filter((item) => item.included)
      .map((item) => {
        const cleanedOptions = item.options.map((opt) => opt.trim()).filter(Boolean);
        const safeCorrect =
          item.correctIndex >= 0 && item.correctIndex < cleanedOptions.length ? item.correctIndex : 0;
        return {
          prompt: item.prompt.trim(),
          options: cleanedOptions.length >= 2 ? cleanedOptions : [...cleanedOptions, "", ""].slice(0, 4),
          correctIndex: safeCorrect,
          marks: String(Math.max(1, Number(item.marks) || 1))
        };
      })
      .filter((item) => item.prompt);

    if (selected.length === 0) {
      setParseError("Select at least one valid question to import.");
      return;
    }

    onImport(selected, mode);
  }

  const includedCount = reviewList ? reviewList.filter((q) => q.included).length : 0;
  const needsCheckCount = reviewList
    ? reviewList.filter((q) => q.answerStatus !== "verified").length
    : 0;
  const displayedQuestions = reviewList
    ? reviewList
        .map((item, idx) => ({ item, idx }))
        .filter(({ item }) => (filterMode === "needs_check" ? item.answerStatus !== "verified" : true))
    : [];

  return (
    <div className="space-y-4 rounded-2xl border border-[#cfd5ff] bg-[#f7f8ff] p-4 dark:border-indigo-900/60 dark:bg-indigo-950/20">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#3033a1] text-white">
            <Wand2 size={16} />
          </span>
          <div>
            <h4 className="text-sm font-extrabold text-[#1f2136] dark:text-foreground">
              Smart Question Restructure &amp; Answer Check
            </h4>
            <p className="text-xs font-medium text-[#5d6690] dark:text-muted-foreground">
              Paste questions/options/answers or upload Excel, CSV, TXT, or JSON for instant local restructuring &amp; checking (no AI downtime).
            </p>
          </div>
        </div>
        <button
          type="button"
          className="rounded-lg p-1.5 text-[#7d86a8] hover:bg-white/80 dark:hover:bg-muted"
          onClick={onClose}
          title="Close Question Importer"
        >
          <X size={16} />
        </button>
      </div>

      {parseError && (
        <div className="rounded-xl border border-[#ffd7da] bg-[#fff5f6] px-3.5 py-2.5 text-xs font-semibold text-[#bf3345] dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {parseError}
        </div>
      )}

      {!reviewList ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-[#8c95d6] bg-white px-3.5 py-2 text-xs font-bold text-[#3033a1] hover:bg-[#eef0ff] dark:bg-card dark:text-indigo-300">
              <Upload size={14} />
              Upload File (Excel, CSV, TXT, JSON, PDF, Image)
              <input
                type="file"
                className="hidden"
                accept=".txt,.md,.csv,.json,.xlsx,.xls,.pdf,.png,.jpg,.jpeg,.webp"
                onChange={handleFileSelect}
              />
            </label>
            {attachedFile && (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-[#303247] shadow-sm dark:bg-card dark:text-foreground">
                <FileText size={13} className="text-[#3033a1]" />
                {attachedFile.name}
                <button
                  type="button"
                  onClick={() => {
                    setAttachedFile(null);
                    setSourceNote("");
                  }}
                  className="text-[#ed515d] hover:opacity-80"
                  aria-label="Remove attached file"
                >
                  <X size={13} />
                </button>
              </span>
            )}
            {sourceNote && !attachedFile && (
              <span className="text-xs font-semibold text-[#14a762]">{sourceNote}</span>
            )}
          </div>

          <textarea
            className="field bg-white dark:bg-card"
            rows={7}
            value={rawText}
            onChange={(event) => setRawText(event.target.value)}
            placeholder={
              "Paste all questions, options, and answers here. Supports:\n• Multi-line or single-line options:  1. SI unit of force?  A) Joule  B) Newton  C) Watt  D) Pascal  Ans: B\n• Separate Answer Key at the bottom:  Answer Key: 1-B, 2-C, 3-A\n• Inline correct markers:  *B) Newton  or  B) Newton (Correct)\n• CSV / Excel columns:  Question, Option A, Option B, Option C, Option D, Answer, Marks"
            }
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-xs font-bold text-[#303247] dark:text-foreground">
                Default Marks
                <input
                  type="number"
                  min={1}
                  max={100}
                  className="field w-20 bg-white !py-1 text-xs dark:bg-card"
                  value={defaultMarks}
                  onChange={(event) => setDefaultMarks(event.target.value)}
                />
              </label>
              {attachedFile && (
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#303247] dark:text-foreground">
                  <input
                    type="checkbox"
                    checked={autoSolveMissing}
                    onChange={(event) => setAutoSolveMissing(event.target.checked)}
                  />
                  Suggest missing answers (Gemini AI)
                </label>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {rawText.trim() && (
                <button
                  type="button"
                  className="btn-primary"
                  disabled={parsing}
                  onClick={runLocalSmartParse}
                >
                  <Wand2 size={15} />
                  Restructure Instantly (No AI)
                </button>
              )}
              {(attachedFile || !rawText.trim()) && (
                <button
                  type="button"
                  className={attachedFile ? "btn-primary" : "btn-secondary"}
                  disabled={parsing || (!rawText.trim() && !attachedFile)}
                  onClick={() => void runGeminiParse()}
                >
                  {parsing ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
                  {parsing ? "Parsing with Gemini..." : "Parse PDF / Image with Gemini"}
                </button>
              )}
              {rawText.trim() && !attachedFile && (
                <button
                  type="button"
                  className="btn-secondary text-xs"
                  disabled={parsing}
                  onClick={() => void runGeminiParse()}
                  title="Optional: use Gemini AI if formatting is irregular"
                >
                  {parsing ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                  {parsing ? "Asking Gemini..." : "Use Gemini AI (Optional)"}
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {summary && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e0e3f0] bg-white px-3.5 py-2.5 dark:border-border dark:bg-card">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                <span className="rounded-full bg-[#eef0ff] px-2.5 py-1 text-[#3033a1]">
                  Total: {summary.totalQuestions}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#e6f8ef] px-2.5 py-1 text-[#14a762]">
                  <CheckCircle2 size={13} /> Verified: {summary.verifiedCount}
                </span>
                {needsCheckCount > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#fff4df] px-2.5 py-1 text-[#b8791a]">
                    <AlertTriangle size={13} /> Needs Check: {needsCheckCount}
                  </span>
                )}
                <span className="rounded-full bg-stone-100 px-2.5 py-1 text-stone-600">
                  {parseOrigin === "local"
                    ? "Parsed Locally (Instant)"
                    : parseOrigin === "cache"
                      ? "Cached (0 Gemini tokens)"
                      : "Parsed via Gemini AI"}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setFilterMode("all")}
                  className={`rounded-lg px-2.5 py-1 font-bold ${
                    filterMode === "all"
                      ? "bg-[#3033a1] text-white"
                      : "bg-stone-100 text-stone-600 hover:bg-stone-200"
                  }`}
                >
                  All ({reviewList.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode("needs_check")}
                  className={`rounded-lg px-2.5 py-1 font-bold ${
                    filterMode === "needs_check"
                      ? "bg-[#b8791a] text-white"
                      : "bg-[#fff4df] text-[#b8791a] hover:bg-[#ffe9c2]"
                  }`}
                >
                  Needs Check ({needsCheckCount})
                </button>
              </div>
            </div>
          )}

          {summary && summary.warnings.length > 0 && (
            <div className="space-y-1 rounded-xl border border-[#ffe2a8] bg-[#fffaf0] px-3.5 py-2.5 text-xs font-semibold text-[#8f5b0d]">
              {summary.warnings.map((warning, i) => (
                <p key={i}>• {warning}</p>
              ))}
            </div>
          )}

          <div className="max-h-[460px] space-y-3 overflow-y-auto pr-1">
            {displayedQuestions.length === 0 ? (
              <div className="rounded-xl bg-white p-4 text-center text-xs font-semibold text-[#7d86a8]">
                No questions match this filter.
              </div>
            ) : (
              displayedQuestions.map(({ item, idx }) => {
                const badge = STATUS_BADGE[item.answerStatus] ?? STATUS_BADGE.uncertain;
                return (
                  <div
                    key={idx}
                    className={`rounded-xl border p-3.5 transition ${
                      item.included
                        ? "border-[#dfe3f2] bg-white dark:border-border dark:bg-card"
                        : "border-stone-200 bg-stone-50/70 opacity-60"
                    }`}
                  >
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="flex cursor-pointer items-center gap-1.5 text-xs font-extrabold text-[#1f2136] dark:text-foreground">
                          <input
                            type="checkbox"
                            checked={item.included}
                            onChange={(event) => updateReviewItem(idx, { included: event.target.checked })}
                          />
                          Q{idx + 1}
                        </label>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${badge.className}`}>
                          {badge.label}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <label className="text-[11px] font-bold text-[#5d6690]">
                          Marks
                          <input
                            type="number"
                            min={1}
                            max={100}
                            className="field ml-1 inline-block w-14 !py-0.5 text-xs"
                            value={item.marks}
                            onChange={(event) =>
                              updateReviewItem(idx, { marks: Math.max(1, Number(event.target.value) || 1) })
                            }
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => updateReviewItem(idx, { included: !item.included })}
                          className="rounded-lg p-1 text-[#ed515d] hover:bg-[#ffebed]"
                          title={item.included ? "Exclude question" : "Include question"}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    <textarea
                      className="field !py-1.5 text-xs"
                      rows={2}
                      value={item.prompt}
                      onChange={(event) => updateReviewItem(idx, { prompt: event.target.value })}
                    />

                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      {item.options.map((opt, optIdx) => (
                        <label
                          key={optIdx}
                          className={`flex items-center gap-2 rounded-lg border px-2 py-1 text-xs font-semibold ${
                            item.correctIndex === optIdx
                              ? "border-[#14a762] bg-[#f1fbf6] text-[#146c43]"
                              : "border-stone-200 bg-stone-50/50 text-[#5d6690]"
                          }`}
                        >
                          <input
                            type="radio"
                            name={`ai-correct-${idx}`}
                            checked={item.correctIndex === optIdx}
                            onChange={() =>
                              updateReviewItem(idx, { correctIndex: optIdx, answerStatus: "verified" })
                            }
                          />
                          <input
                            className="w-full bg-transparent text-xs outline-none"
                            value={opt}
                            onChange={(event) => updateReviewOption(idx, optIdx, event.target.value)}
                          />
                        </label>
                      ))}
                    </div>

                    {item.reviewNote && (
                      <p className="mt-2 text-[11px] font-medium text-[#5d6690] dark:text-muted-foreground">
                        Check Note: {item.reviewNote}
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e0e3f0] pt-3">
            <button
              type="button"
              className="btn-secondary text-xs"
              onClick={() => {
                setReviewList(null);
                setSummary(null);
                setParseError("");
              }}
            >
              Back / Edit Input
            </button>

            <div className="flex flex-wrap items-center gap-2">
              {!hasOnlyBlankPlaceholder && existingQuestionCount > 0 && (
                <button
                  type="button"
                  className="btn-secondary text-xs"
                  disabled={includedCount === 0}
                  onClick={() => applyImported("append")}
                >
                  Append (+{includedCount})
                </button>
              )}
              <button
                type="button"
                className="btn-primary text-xs"
                disabled={includedCount === 0}
                onClick={() => applyImported("replace")}
              >
                <CheckCircle2 size={14} />
                {hasOnlyBlankPlaceholder
                  ? `Apply ${includedCount} Question(s)`
                  : `Replace Questions (${includedCount})`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
