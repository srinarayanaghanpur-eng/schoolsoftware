export type ReportRow = Record<string, unknown>;

const AMOUNT_KEY = /amount|paid|due|fee|total|collected|outstanding|balance|loan|emi|profit|income|expense|salary|deduction|bonus|net|pending|overdue|receivable|payable|advance/i;
const COUNT_KEY = /count|students|transactions|days|emis|loans/i;
const SKIP_ID_KEY = /(?:^id$|Id$|^id_|_id$)/;
const SKIP_TOTAL_KEY = /percentage|percent|share|number|month|year|date|status|mode|class|section|name|company|vehicle|average/i;

export function prettifyKey(key: string) {
  return key
    .replace(/([A-Z])/g, " $1")
    .replace(/^./, (character) => character.toUpperCase())
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

export function isAmountColumn(key: string) {
  return AMOUNT_KEY.test(key) && !/percentage|percent|share|number|count|emis|loans|students|transactions|days|by/i.test(key);
}

export function isCountColumn(key: string) {
  return COUNT_KEY.test(key) && !SKIP_ID_KEY.test(key) && !/percentage|percent|share|number/i.test(key);
}

export function isSummableColumn(key: string) {
  if (SKIP_ID_KEY.test(key) || SKIP_TOTAL_KEY.test(key)) return false;
  return isAmountColumn(key) || isCountColumn(key);
}

function dateValue(value: unknown) {
  if (value && typeof value === "object" && typeof (value as { toDate?: () => Date }).toDate === "function") {
    return (value as { toDate: () => Date }).toDate().toISOString().slice(0, 10);
  }
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return null;
}

export function normalizeRows(rows: ReportRow[]): ReportRow[] {
  return rows.map((row) => {
    const next: ReportRow = {};
    for (const [key, value] of Object.entries(row)) {
      if (value === null || value === undefined) {
        next[key] = "";
        continue;
      }
      if (Array.isArray(value) || typeof value === "object") {
        const date = dateValue(value);
        if (date) next[key] = date;
        continue;
      }
      next[key] = value;
    }
    return next;
  });
}

export function columnsFor(rows: ReportRow[]) {
  return rows.length > 0 ? Object.keys(rows[0]) : [];
}

export function displayValue(value: unknown, key: string) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "number") {
    if (isAmountColumn(key)) return `₹${value.toLocaleString("en-IN")}`;
    if (/percentage|percent|share/i.test(key)) return `${value.toLocaleString("en-IN")}%`;
    return value.toLocaleString("en-IN");
  }
  if (typeof value === "string" && /percentage|percent|share/i.test(key) && value.trim() !== "") {
    return `${value}%`;
  }
  return String(value);
}

function csvCell(value: unknown) {
  if (value === null || value === undefined) return "";
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function downloadCsv(rows: ReportRow[], fileName: string): boolean {
  const normalized = normalizeRows(rows);
  if (normalized.length === 0) return false;
  const columns = columnsFor(normalized);
  if (columns.length === 0) return false;
  const csv = [
    columns.map((column) => csvCell(prettifyKey(column))).join(","),
    ...normalized.map((row) => columns.map((column) => csvCell(row[column])).join(","))
  ].join("\n");
  const blob = new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${fileName}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
  return true;
}

export async function downloadExcel(rows: ReportRow[], fileName: string, sheetName = "Report"): Promise<boolean> {
  const normalized = normalizeRows(rows);
  if (normalized.length === 0) return false;
  const columns = columnsFor(normalized);
  if (columns.length === 0) return false;
  const XLSX = await import("xlsx");
  const exportRows = normalized.map((row) =>
    Object.fromEntries(columns.map((column) => [prettifyKey(column), row[column]]))
  );
  const worksheet = XLSX.utils.json_to_sheet(exportRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  XLSX.writeFile(workbook, `${fileName}.xlsx`);
  return true;
}

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

const REPORT_PRINT_CSS = `
  @page { size: A4; margin: 12mm; }
  * { box-sizing: border-box; }
  body.print-report-body {
    font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    color: #0f172a;
    margin: 0;
    padding: 16px;
    background: #ffffff;
    font-size: 12px;
    line-height: 1.45;
  }
  .print-report-title {
    margin: 0 0 4px;
    font-size: 18px;
    font-weight: 800;
    color: #0f172a;
  }
  .print-report-meta {
    margin: 0 0 14px;
    font-size: 11px;
    color: #475569;
  }
  .print-report-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 11px;
  }
  .print-report-table th,
  .print-report-table td {
    border: 1px solid #cbd5e1;
    padding: 6px 8px;
    text-align: left;
    vertical-align: top;
  }
  .print-report-table th {
    background: #f1f5f9;
    font-weight: 700;
    color: #0f172a;
  }
  .print-report-table tbody tr:nth-child(even) {
    background: #f8fafc;
  }
`;

/**
 * Prints an arbitrary HTML document via a hidden iframe so neither Electron Desktop's
 * popup blocker (`setWindowOpenHandler`) nor browser popup blockers break printing.
 */
export function printHtmlDocument(html: string): boolean {
  if (typeof document === "undefined") return false;
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.style.opacity = "0";
  iframe.style.pointerEvents = "none";

  const cleanup = () => {
    window.setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 1000);
  };

  document.body.appendChild(iframe);
  const frameDoc = iframe.contentDocument || iframe.contentWindow?.document;
  const frameWin = iframe.contentWindow;
  if (!frameDoc || !frameWin) {
    cleanup();
    return false;
  }

  frameDoc.open();
  frameDoc.write(html);
  frameDoc.close();

  let printed = false;
  const triggerPrint = () => {
    if (printed) return;
    printed = true;
    try {
      frameWin.focus();
      frameWin.addEventListener("afterprint", cleanup, { once: true });
      frameWin.print();
    } finally {
      window.setTimeout(cleanup, 60_000);
    }
  };

  if (frameDoc.readyState === "complete") {
    window.setTimeout(triggerPrint, 80);
  } else {
    iframe.addEventListener("load", () => window.setTimeout(triggerPrint, 80), { once: true });
    window.setTimeout(triggerPrint, 600);
  }
  return true;
}

export function printReport(title: string, rows: ReportRow[], meta = ""): boolean {
  const normalized = normalizeRows(rows);
  if (normalized.length === 0) return false;
  const columns = columnsFor(normalized);
  if (columns.length === 0) return false;
  const tableRows = normalized
    .map((row) => `<tr>${columns.map((column) => `<td>${escapeHtml(displayValue(row[column], column))}</td>`).join("")}</tr>`)
    .join("");
  const html = `<!doctype html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(title)}</title>
        <style>${REPORT_PRINT_CSS}</style>
      </head>
      <body class="print-report-body">
        <h1 class="print-report-title">${escapeHtml(title)}</h1>
        <p class="print-report-meta">Sri Narayana High School · Powered by NarayanaOS · Generated ${escapeHtml(new Date().toLocaleString())}${meta ? ` · ${escapeHtml(meta)}` : ""}</p>
        <table class="print-report-table">
          <thead><tr>${columns.map((column) => `<th>${escapeHtml(prettifyKey(column))}</th>`).join("")}</tr></thead>
          <tbody>${tableRows}</tbody>
        </table>
      </body>
    </html>`;
  return printHtmlDocument(html);
}
