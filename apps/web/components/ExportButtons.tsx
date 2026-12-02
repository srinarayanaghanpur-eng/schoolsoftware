"use client";

import {
  type AttendanceRecord,
  type BiometricLog,
  type SalaryReport,
  type Teacher
} from "@sri-narayana/shared";
import {
  buildBiometricLogRows,
  buildDailyAttendanceRows,
  buildMonthlyAttendanceRows,
  buildSalaryRows
} from "@sri-narayana/shared/services/reports";
import { Download, FileDown, FileText } from "lucide-react";
import { useState } from "react";
import { downloadCsv, printReport } from "@/components/reports/reportUtils";

async function downloadRows(rows: Record<string, unknown>[], sheetName: string, fileName: string) {
  if (!rows || rows.length === 0) return;
  const XLSX = await import("xlsx");
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  XLSX.writeFile(workbook, fileName);
}

function openPrintableReport(title: string, rows: Record<string, unknown>[]) {
  if (!rows || rows.length === 0) return;
  printReport(title, rows);
}

export function ExportButtons({
  attendance,
  teachers,
  salaryReports,
  biometricLogs = [],
  showSalary = true
}: {
  attendance: AttendanceRecord[];
  teachers: Teacher[];
  salaryReports: SalaryReport[];
  biometricLogs?: BiometricLog[];
  /** Salary exports are restricted to super_admin — pass false to hide them. */
  showSalary?: boolean;
}) {
  const [downloading, setDownloading] = useState<string | null>(null);
  const dailyRows = buildDailyAttendanceRows(attendance, teachers);
  const monthlyRows = buildMonthlyAttendanceRows(attendance, teachers);
  const salaryRows = showSalary ? buildSalaryRows(salaryReports) : [];
  const biometricRows = buildBiometricLogRows(biometricLogs);

  const runDownload = async (key: string, rows: Record<string, unknown>[], sheetName: string, fileName: string) => {
    if (!rows || rows.length === 0) return;
    setDownloading(key);
    try {
      await downloadRows(rows, sheetName, fileName);
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div className="flex flex-wrap gap-2">
      <button className="btn-secondary" disabled={Boolean(downloading) || dailyRows.length === 0} onClick={() => runDownload("daily", dailyRows, "Daily", "daily-attendance.xlsx")}>
        <Download size={16} /> {downloading === "daily" ? "Preparing..." : "Daily"}
      </button>
      <button className="btn-secondary" disabled={dailyRows.length === 0} onClick={() => downloadCsv(dailyRows, "daily-attendance")}>
        <FileDown size={16} /> Daily CSV
      </button>
      <button className="btn-secondary" disabled={dailyRows.length === 0} onClick={() => openPrintableReport("Daily attendance report", dailyRows)}>
        <FileText size={16} /> Daily PDF
      </button>
      <button className="btn-secondary" disabled={Boolean(downloading) || monthlyRows.length === 0} onClick={() => runDownload("monthly", monthlyRows, "Monthly", "monthly-attendance.xlsx")}>
        <Download size={16} /> {downloading === "monthly" ? "Preparing..." : "Monthly"}
      </button>
      <button className="btn-secondary" disabled={monthlyRows.length === 0} onClick={() => downloadCsv(monthlyRows, "monthly-attendance")}>
        <FileDown size={16} /> Monthly CSV
      </button>
      <button className="btn-secondary" disabled={monthlyRows.length === 0} onClick={() => openPrintableReport("Monthly attendance report", monthlyRows)}>
        <FileText size={16} /> Monthly PDF
      </button>
      {showSalary && (
        <>
          <button className="btn-secondary" disabled={Boolean(downloading) || salaryRows.length === 0} onClick={() => runDownload("salary", salaryRows, "Salary", "salary-report.xlsx")}>
            <Download size={16} /> {downloading === "salary" ? "Preparing..." : "Salary"}
          </button>
          <button className="btn-secondary" disabled={salaryRows.length === 0} onClick={() => downloadCsv(salaryRows, "salary-report")}>
            <FileDown size={16} /> Salary CSV
          </button>
          <button className="btn-secondary" disabled={salaryRows.length === 0} onClick={() => openPrintableReport("Salary report", salaryRows)}>
            <FileText size={16} /> Salary PDF
          </button>
        </>
      )}
      <button className="btn-secondary" disabled={Boolean(downloading) || biometricRows.length === 0} onClick={() => runDownload("biometric", biometricRows, "Biometric", "biometric-logs.xlsx")}>
        <Download size={16} /> {downloading === "biometric" ? "Preparing..." : "Biometric"}
      </button>
      <button className="btn-secondary" disabled={biometricRows.length === 0} onClick={() => downloadCsv(biometricRows, "biometric-logs")}>
        <FileDown size={16} /> Biometric CSV
      </button>
      <button className="btn-secondary" disabled={biometricRows.length === 0} onClick={() => openPrintableReport("Biometric log report", biometricRows)}>
        <FileText size={16} /> Biometric PDF
      </button>
    </div>
  );
}
