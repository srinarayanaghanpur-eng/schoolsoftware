"use client";

import { useState } from "react";
import { CheckCircle2, Download, Eye, FileSpreadsheet, Upload, XCircle } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { usePopup } from "@/components/CenterPopup";
import { useAcademicYears } from "@/components/AcademicYearContext";
import { useAdminSession } from "@/components/AdminSessionContext";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";

type Track = "opening_balances" | "fee_collections" | "concessions";

type ImportRowInput = {
  admissionNumber: string;
  amount: number;
  method?: string;
  paymentDate?: string;
  reason?: string;
  reference?: string;
};

type PreviewItem = {
  index: number;
  admissionNumber: string;
  studentId: string;
  studentName: string;
  className: string;
  amount: number;
  status: "ready" | "error" | "imported";
  message: string;
};

const TRACK_LABELS: Record<Track, { title: string; subtitle: string; templateHeaders: string[]; sample: string[] }> = {
  opening_balances: {
    title: "Track 1: Opening / Previous Dues",
    subtitle: "Import brought-forward balances by Admission No. without overwriting active tuition.",
    templateHeaders: ["admissionNumber", "amount", "reason"],
    sample: ["SNHS555", "5000", "2025-26 Balance B/F"]
  },
  fee_collections: {
    title: "Track 2: Historical Fee Collections",
    subtitle: "Bulk import cash/bank collections and auto-generate receipts + recalculated ledgers.",
    templateHeaders: ["admissionNumber", "amount", "method", "paymentDate", "reference", "reason"],
    sample: ["SNHS555", "2500", "cash", "2026-06-15", "REG-101", "Term 1 Register Entry"]
  },
  concessions: {
    title: "Track 3: Bulk Fee Concessions",
    subtitle: "Apply approved scholarships or sibling discounts in batch across students.",
    templateHeaders: ["admissionNumber", "amount", "reason"],
    sample: ["SNHS555", "1500", "Sibling Concession"]
  }
};

function parseCsvText(csv: string): ImportRowInput[] {
  const lines = csv
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0]!.split(",").map((h) => h.trim().replace(/^"|"$/g, "").toLowerCase());
  const idx = (name: string) => headers.findIndex((h) => h === name.toLowerCase());
  const admIdx = idx("admissionnumber") >= 0 ? idx("admissionnumber") : 0;
  const amtIdx = idx("amount") >= 0 ? idx("amount") : 1;

  return lines.slice(1).map((line) => {
    const cols = line.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
    return {
      admissionNumber: cols[admIdx] || "",
      amount: Number(cols[amtIdx] || 0) || 0,
      method: idx("method") >= 0 ? cols[idx("method")] : undefined,
      paymentDate: idx("paymentdate") >= 0 ? cols[idx("paymentdate")] : undefined,
      reference: idx("reference") >= 0 ? cols[idx("reference")] : undefined,
      reason: idx("reason") >= 0 ? cols[idx("reason")] : undefined
    };
  });
}

export default function FeeImportsPage() {
  const { hasPermission } = useAdminSession();
  const { selectedYear } = useAcademicYears();
  const popup = usePopup();

  const canCreate = hasPermission("fees.create");

  const [track, setTrack] = useState<Track>("opening_balances");
  const [csvInput, setCsvInput] = useState("");
  const [parsedRows, setParsedRows] = useState<ImportRowInput[]>([]);
  const [previews, setPreviews] = useState<PreviewItem[]>([]);
  const [summary, setSummary] = useState<{ ready: number; errors: number; imported: number } | null>(null);
  const [busy, setBusy] = useState(false);

  const downloadTemplate = () => {
    const meta = TRACK_LABELS[track];
    const csv = `${meta.templateHeaders.join(",")}\r\n${meta.sample.join(",")}\r\n`;
    const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fee-import-${track}-template.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    if (file.name.endsWith(".xlsx") || file.name.endsWith(".xls")) {
      const XLSX = await import("xlsx");
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf);
      const ws = wb.Sheets[wb.SheetNames[0]!];
      const csv = ws ? XLSX.utils.sheet_to_csv(ws) : "";
      setCsvInput(csv);
      setParsedRows(parseCsvText(csv));
      setPreviews([]);
      setSummary(null);
      return;
    }
    const text = await file.text();
    setCsvInput(text);
    setParsedRows(parseCsvText(text));
    setPreviews([]);
    setSummary(null);
  };

  const runDryOrCommit = async (dryRun: boolean) => {
    if (!selectedYear?.id) {
      popup.error("Select an academic year first.");
      return;
    }
    const rowsToSend = parsedRows.length > 0 ? parsedRows : parseCsvText(csvInput);
    if (rowsToSend.length === 0) {
      popup.error("No rows parsed", "Upload a CSV/Excel file or paste CSV rows with header row.");
      return;
    }
    setParsedRows(rowsToSend);
    setBusy(true);
    try {
      const res = await adminApiRequest<{
        previews: PreviewItem[];
        readyCount: number;
        errorCount: number;
        importedCount: number;
      }>("/api/admin/finance/fee-imports", {
        method: "POST",
        body: JSON.stringify({
          academicYearId: selectedYear.id,
          track,
          dryRun,
          rows: rowsToSend
        })
      });
      setPreviews(res.previews ?? []);
      setSummary({ ready: res.readyCount, errors: res.errorCount, imported: res.importedCount });
      if (!dryRun) {
        popup.success("Import Complete", `Imported ${res.importedCount} row(s), skipped ${res.errorCount}.`);
      }
    } catch (err) {
      popup.error("Import Failed", err instanceof AdminApiError ? err.message : "Could not process import.");
    } finally {
      setBusy(false);
    }
  };

  if (!canCreate) {
    return (
      <section className="p-7">
        <div className="card p-5 font-semibold text-rose-600">Access denied (requires fees.create permission).</div>
      </section>
    );
  }

  return (
    <>
      <PageHeader
        title="Fee Import Hub"
        description="Three-track CSV / Excel importer with dry-run validation before committing to fee ledgers."
        action={
          <button type="button" onClick={downloadTemplate} className="btn-secondary inline-flex items-center gap-1.5 text-xs">
            <Download size={14} /> Download {track.replace("_", " ")} Template
          </button>
        }
      />

      <section className="space-y-5 p-4 md:p-6">
        <div className="grid gap-3 md:grid-cols-3">
          {(Object.keys(TRACK_LABELS) as Track[]).map((key) => {
            const meta = TRACK_LABELS[key];
            const active = track === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setTrack(key);
                  setPreviews([]);
                  setSummary(null);
                }}
                className={`card p-4 text-left transition ${
                  active ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "hover:bg-muted/30"
                }`}
              >
                <p className="text-sm font-extrabold text-foreground">{meta.title}</p>
                <p className="mt-1 text-xs text-muted-foreground">{meta.subtitle}</p>
              </button>
            );
          })}
        </div>

        <div className="card space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-extrabold text-foreground">{TRACK_LABELS[track].title}</h2>
              <p className="text-xs text-muted-foreground">
                Columns: <code>{TRACK_LABELS[track].templateHeaders.join(", ")}</code>
              </p>
            </div>
            <label className="btn-secondary inline-flex cursor-pointer items-center gap-1.5 text-xs">
              <FileSpreadsheet size={14} /> Upload CSV / Excel
              <input
                type="file"
                accept=".csv,.xlsx,.xls"
                className="hidden"
                onChange={(e) => void handleFileUpload(e.target.files?.[0])}
              />
            </label>
          </div>

          <textarea
            rows={6}
            className="field font-mono text-xs"
            placeholder={`${TRACK_LABELS[track].templateHeaders.join(",")}\n${TRACK_LABELS[track].sample.join(",")}`}
            value={csvInput}
            onChange={(e) => {
              setCsvInput(e.target.value);
              setParsedRows(parseCsvText(e.target.value));
            }}
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-semibold text-muted-foreground">
              Parsed rows: <strong className="text-foreground">{parsedRows.length}</strong>
              {summary && (
                <>
                  {" "}
                  · Ready: <strong className="text-emerald-600">{summary.ready}</strong> · Errors:{" "}
                  <strong className="text-rose-600">{summary.errors}</strong> · Imported:{" "}
                  <strong className="text-primary">{summary.imported}</strong>
                </>
              )}
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy || !selectedYear?.id}
                onClick={() => void runDryOrCommit(true)}
                className="btn-secondary inline-flex items-center gap-1.5 text-xs"
              >
                <Eye size={14} /> {busy ? "Validating…" : "1. Dry-Run Validate"}
              </button>
              <button
                type="button"
                disabled={busy || !selectedYear?.id || (summary !== null && summary.ready === 0 && summary.imported === 0)}
                onClick={() => void runDryOrCommit(false)}
                className="btn-primary inline-flex items-center gap-1.5 text-xs"
              >
                <Upload size={14} /> {busy ? "Importing…" : "2. Commit Import"}
              </button>
            </div>
          </div>
        </div>

        {previews.length > 0 && (
          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-left text-xs font-bold uppercase text-muted-foreground">
                    <th className="px-4 py-2.5">#</th>
                    <th className="px-4 py-2.5">Admission #</th>
                    <th className="px-4 py-2.5">Student</th>
                    <th className="px-4 py-2.5">Class</th>
                    <th className="px-4 py-2.5 text-right">Amount</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Validation Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {previews.map((row) => (
                    <tr key={row.index} className="hover:bg-muted/20">
                      <td className="px-4 py-2.5 text-muted-foreground">{row.index}</td>
                      <td className="px-4 py-2.5 font-mono text-xs font-bold">{row.admissionNumber || "—"}</td>
                      <td className="px-4 py-2.5 font-semibold">{row.studentName}</td>
                      <td className="px-4 py-2.5 text-muted-foreground">{row.className}</td>
                      <td className="px-4 py-2.5 text-right font-bold">₹{row.amount.toLocaleString("en-IN")}</td>
                      <td className="px-4 py-2.5">
                        {row.status === "error" ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/10 px-2 py-0.5 text-xs font-bold text-rose-600">
                            <XCircle size={12} /> Error
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-bold text-emerald-600">
                            <CheckCircle2 size={12} /> {row.status === "imported" ? "Imported" : "Ready"}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground">{row.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </>
  );
}
