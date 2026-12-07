"use client";

import { SCHOOL_CONTACT, type SalaryReport } from "@sri-narayana/shared";
import { numberToIndianWords } from "@/lib/amountInWords";
import { Printer, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";

function amount(value?: number): string {
  return (value ?? 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function slipStatusLabel(report: SalaryReport): string {
  if (report.paid) return "Paid";
  if (report.salaryStatus === "Attendance Missing") return "Draft (Attendance Missing)";
  if (report.salaryStatus === "Invalid") return "Hold (Invalid Calc)";
  if (report.salaryDeduction > 0 || report.bonus > 0) return "Pending Approval";
  return "Pending Payment";
}

function formatSlipDate(value: unknown): string {
  if (!value) return new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  if (typeof value === "string") {
    const dt = new Date(value);
    if (!Number.isNaN(dt.getTime())) {
      return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
    }
  }
  return new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export function SalarySlipPrint({
  report,
  monthLabel,
  onClose,
  hideSalaryFigures = false
}: {
  report: SalaryReport;
  monthLabel: string;
  onClose: () => void;
  hideSalaryFigures?: boolean;
}) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const figures = useMemo(() => {
    const basic = report.baseSalary || 0;
    const allowances = report.bonus || 0;
    const gross = basic + allowances;
    const net = Math.max(0, report.netPayable || 0);
    const leave = report.salaryDeduction || 0;
    const advance = Number((report as SalaryReport & { advanceDeduction?: number }).advanceDeduction ?? report.manualDeduction ?? 0);
    const explicitTotal = leave + advance;
    const derivedTotal = Math.max(0, gross - net);
    const deduction = Math.max(explicitTotal, derivedTotal);
    const other = Math.max(0, deduction - leave - advance);
    return { basic, allowances, leave, advance, other, gross, deduction, net };
  }, [report]);

  if (!mounted) return null;

  const workingDays = report.totalWorkingDaysInMonth ?? report.workingDays;
  const paidCL = Number(report.approvedPaidCLDays ?? report.paidCLDays ?? report.clDays ?? 0);
  const unpaidAbsent = Number(report.unpaidAbsentDays ?? report.absentDays ?? 0);
  const unmarkedDays = Number(report.unmarkedDays ?? 0);
  const perDayRate = Number(
    report.perDaySalary || (workingDays > 0 ? (report.baseSalary || 0) / workingDays : 0)
  );
  const paymentModeText = report.paymentNotes?.trim() || (report.paid ? "Bank Transfer / Cash" : "Pending Disbursement");
  const dateLabel = report.paid && report.paidAt ? `Paid On: ${formatSlipDate(report.paidAt)}` : `Generated On: ${formatSlipDate(report.generatedAt)}`;

  return createPortal(
    <div className="slip-overlay">
      <div className="slip-bar">
        <button type="button" className="slip-btn slip-btn-ghost" onClick={onClose}>
          <X size={14} /> Close
        </button>
        <span className="slip-bar-info">Payslip · {monthLabel}</span>
        <button type="button" className="slip-btn" onClick={() => window.print()}>
          <Printer size={14} /> Print
        </button>
      </div>

      <div className="slip-wrap">
        <div className="slip-page">
          {!report.paid && <div className="slip-watermark">DRAFT</div>}
          <div className="slip-head">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/sri-narayana-high-school-logo.jpg" alt={`${SCHOOL_CONTACT.name} logo`} />
            <div className="slip-head-text">
              <h1>{SCHOOL_CONTACT.name.toUpperCase()}</h1>
              <p>{SCHOOL_CONTACT.address}</p>
            </div>
          </div>

          <h3>
            PAYSLIP – <span>{monthLabel}</span>
          </h3>

          <div className="slip-grid">
            <div>
              Name: <b>{report.teacherName || "—"}</b>
            </div>
            <div>
              Employee ID: <b>{report.employeeId || "—"}</b>
            </div>
            <div>
              Designation: <b>{report.subject || "Staff"}</b>
            </div>
            <div>
              Status: <b>{slipStatusLabel(report)}</b>
            </div>
            <div>
              Payment Mode: <b>{paymentModeText}</b>
            </div>
            <div>
              {dateLabel}
            </div>
            <div className="slip-grid-full">
              Working Days: <b>{workingDays}</b> | Present: <b>{report.presentDays}</b> | Paid Leave (CL): <b>{paidCL}</b> | Unpaid Absent (LOP): <b>{unpaidAbsent}</b>
              {unmarkedDays > 0 ? (
                <>
                  {" "}| Unmarked: <b>{unmarkedDays}</b>
                </>
              ) : null}
            </div>
          </div>

          <table>
            <thead>
              <tr>
                <th>Earnings</th>
                <th className="r">Amount (₹)</th>
                <th>Deductions</th>
                <th className="r">Amount (₹)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Basic Salary</td>
                <td className="r">{hideSalaryFigures ? "Restricted" : amount(figures.basic)}</td>
                <td>
                  Leave Deduction ({unpaidAbsent} {unpaidAbsent === 1 ? "Day" : "Days"} @ ₹{amount(perDayRate)}/day
                  {(report.lateDeductionDays ?? 0) > 0 ? ` + ${report.lateDeductionDays} Late` : ""})
                </td>
                <td className="r">{amount(figures.leave)}</td>
              </tr>
              <tr>
                <td>Allowances</td>
                <td className="r">{amount(figures.allowances)}</td>
                <td>Advance / Manual Deduction</td>
                <td className="r">{amount(figures.advance)}</td>
              </tr>
              <tr>
                <td>&nbsp;</td>
                <td />
                <td>Other Deductions</td>
                <td className="r">{amount(figures.other)}</td>
              </tr>
              <tr className="b">
                <td>Gross Salary</td>
                <td className="r">{hideSalaryFigures ? "Restricted" : amount(figures.gross)}</td>
                <td>Total Deductions</td>
                <td className="r">{amount(figures.deduction)}</td>
              </tr>
              <tr className="b">
                <td colSpan={3}>NET SALARY</td>
                <td className="r">{hideSalaryFigures ? "Restricted" : amount(figures.net)}</td>
              </tr>
            </tbody>
          </table>

          <p className="slip-words">
            Amount in words: <b>{hideSalaryFigures ? "Restricted" : numberToIndianWords(figures.net)}</b>
          </p>

          <div className="slip-sign">
            <div>Employee Signature</div>
            <div>Authorised Signatory</div>
          </div>
        </div>
      </div>

      <style>{`
        .slip-overlay { position: fixed; inset: 0; z-index: 100; background: #e9ecf3; overflow: auto; font-family: Arial, Helvetica, sans-serif; color: #000; }
        .slip-bar { display: flex; align-items: center; justify-content: center; gap: 12px; flex-wrap: wrap; padding: 12px; background: #fff; color: #222; font: 14px system-ui, sans-serif; position: sticky; top: 0; z-index: 2; box-shadow: 0 1px 4px rgba(0,0,0,.08); }
        .slip-bar-info { font-weight: 700; }
        .slip-btn { display: inline-flex; align-items: center; gap: 6px; font-size: 14px; padding: 8px 14px; border-radius: 8px; border: 0; background: #222; color: #fff; cursor: pointer; }
        .slip-btn-ghost { background: #eef0f7; color: #222; }
        .slip-wrap { overflow-x: auto; padding: 20px 12px; }
        .slip-page { position: relative; overflow: hidden; width: 100%; max-width: 190mm; margin: 0 auto; background: #fff; padding: 12mm 14mm; font-size: 11.5pt; box-sizing: border-box; box-shadow: 0 4px 20px rgba(0,0,0,0.08); }
        .slip-watermark { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%) rotate(-28deg); font-size: 64pt; font-weight: 800; letter-spacing: 6pt; color: rgba(148, 163, 184, 0.16); pointer-events: none; user-select: none; }
        .slip-head { display: flex; align-items: center; gap: 6mm; border-bottom: 2px solid #000; padding-bottom: 3mm; }
        .slip-head img { width: 18mm; height: 18mm; object-fit: contain; }
        .slip-head-text { flex: 1; text-align: center; }
        .slip-head-text h1 { margin: 0; font-size: 17pt; letter-spacing: .5pt; }
        .slip-head-text p { margin: 1mm 0 0; font-size: 11pt; }
        .slip-page h3 { text-align: center; margin: 4mm 0 3mm; font-size: 13pt; }
        .slip-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 1.5mm 8mm; margin-bottom: 4mm; }
        .slip-grid-full { grid-column: 1 / -1; border-top: 1px dashed #cbd5e1; padding-top: 1.5mm; margin-top: 0.5mm; }
        .slip-page table { width: 100%; border-collapse: collapse; }
        .slip-page th, .slip-page td { border: 1px solid #000; padding: 2mm 3mm; text-align: left; }
        .slip-page .r { text-align: right; }
        .slip-page .b td, .slip-page .b th { font-weight: 700; }
        .slip-words { margin: 3mm 0 0; }
        .slip-sign { margin-top: 18mm; display: flex; justify-content: space-between; }
        .slip-sign div { text-align: center; min-width: 55mm; border-top: 1px solid #000; padding-top: 1.5mm; }
        @page { size: A4 portrait; margin: 10mm; }
        @media print {
          html, body { width: auto !important; height: auto !important; min-height: 0 !important; margin: 0 !important; padding: 0 !important; background: #fff !important; overflow: visible !important; }
          body > *:not(.slip-overlay) { display: none !important; }
          body * { visibility: hidden; }
          .slip-overlay { position: static !important; inset: auto !important; width: auto !important; height: auto !important; overflow: visible !important; background: #fff !important; }
          .slip-overlay, .slip-overlay * { visibility: visible; }
          .slip-bar { display: none !important; }
          .slip-wrap { padding: 0 !important; margin: 0 !important; overflow: visible !important; }
          .slip-page { position: static !important; left: auto !important; top: auto !important; margin: 0 auto !important; box-shadow: none !important; max-width: none !important; break-inside: avoid; page-break-inside: avoid; }
        }
      `}</style>
    </div>,
    document.body
  );
}
