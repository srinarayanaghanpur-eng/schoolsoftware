"use client";

import { useState } from "react";
import { Check, Copy, Download, FileSpreadsheet, Printer } from "lucide-react";

export type ExportColumn<T> = {
  header: string;
  accessor: (row: T) => string | number | boolean | null | undefined;
};

type Props<T> = {
  rows: T[];
  columns: ExportColumn<T>[];
  filename?: string;
  sheetName?: string;
  onPrint?: () => void;
  className?: string;
};

const FORMULA_PREFIX = /^[=+\-@\t\r]/;

function sanitizeCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "";
  const raw = String(value);
  return FORMULA_PREFIX.test(raw) ? `'${raw}` : raw;
}

function escapeCsvCell(text: string): string {
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function DataExportBar<T>({
  rows,
  columns,
  filename = "export",
  sheetName = "Report",
  onPrint,
  className = ""
}: Props<T>) {
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  const disabled = rows.length === 0;

  const handleCopy = async () => {
    if (disabled) return;
    const header = columns.map((c) => sanitizeCell(c.header)).join("\t");
    const body = rows.map((row) => columns.map((c) => sanitizeCell(c.accessor(row))).join("\t")).join("\n");
    try {
      await navigator.clipboard.writeText(`${header}\n${body}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be unavailable on non-HTTPS origins.
    }
  };

  const handleCsv = () => {
    if (disabled) return;
    const lines = [
      columns.map((c) => escapeCsvCell(sanitizeCell(c.header))).join(","),
      ...rows.map((row) => columns.map((c) => escapeCsvCell(sanitizeCell(c.accessor(row)))).join(","))
    ];
    const blob = new Blob([`\uFEFF${lines.join("\r\n")}`], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${filename}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExcel = async () => {
    if (disabled || busy) return;
    setBusy(true);
    try {
      const XLSX = await import("xlsx");
      const aoa = [
        columns.map((c) => sanitizeCell(c.header)),
        ...rows.map((row) =>
          columns.map((c) => {
            const val = c.accessor(row);
            if (typeof val === "number" && Number.isFinite(val)) return val;
            return sanitizeCell(val);
          })
        )
      ];
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31) || "Sheet1");
      XLSX.writeFile(wb, `${filename}.xlsx`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`inline-flex flex-wrap items-center gap-1.5 print:hidden ${className}`}>
      <button
        type="button"
        onClick={() => void handleCopy()}
        disabled={disabled}
        title="Copy table for Excel / Sheets"
        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-bold text-foreground transition hover:bg-muted disabled:opacity-45"
      >
        {copied ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
        {copied ? "Copied" : "Copy"}
      </button>
      <button
        type="button"
        onClick={handleCsv}
        disabled={disabled}
        title="Download CSV"
        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-bold text-foreground transition hover:bg-muted disabled:opacity-45"
      >
        <Download size={13} /> CSV
      </button>
      <button
        type="button"
        onClick={() => void handleExcel()}
        disabled={disabled || busy}
        title="Download Excel (.xlsx)"
        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-bold text-emerald-700 transition hover:bg-emerald-50 disabled:opacity-45 dark:text-emerald-400"
      >
        <FileSpreadsheet size={13} /> {busy ? "Exporting…" : "Excel"}
      </button>
      <button
        type="button"
        onClick={onPrint ?? (() => window.print())}
        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-bold text-foreground transition hover:bg-muted"
        title="Print view"
      >
        <Printer size={13} /> Print
      </button>
    </div>
  );
}
