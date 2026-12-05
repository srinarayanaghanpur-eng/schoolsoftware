"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw, ShieldCheck, Wrench } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { DataExportBar, type ExportColumn } from "@/components/DataExportBar";
import { usePopup } from "@/components/CenterPopup";
import { useAcademicYears } from "@/components/AcademicYearContext";
import { useAdminSession } from "@/components/AdminSessionContext";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";

type AuditIssue = {
  id: string;
  kind: "missing_receipt" | "summary_mismatch" | "receipt_amount_mismatch";
  severity: "high" | "medium";
  studentId: string;
  studentName: string;
  admissionNumber: string;
  className: string;
  paymentId?: string;
  receiptNumber?: string;
  expectedValue: number;
  actualValue: number;
  detail: string;
};

type AuditStats = {
  studentsScanned: number;
  paymentsChecked: number;
  receiptsChecked: number;
  issueCount: number;
};

function inr(v: number): string {
  return `₹${Math.round(Number(v) || 0).toLocaleString("en-IN")}`;
}

export default function FeeAuditPage() {
  const { hasPermission } = useAdminSession();
  const { selectedYear } = useAcademicYears();
  const popup = usePopup();

  const canView = hasPermission("fees.view");
  const canCreate = hasPermission("fees.create");

  const [loading, setLoading] = useState(false);
  const [repairing, setRepairing] = useState<string | null>(null);
  const [issues, setIssues] = useState<AuditIssue[]>([]);
  const [stats, setStats] = useState<AuditStats | null>(null);
  const [error, setError] = useState("");

  const runAudit = useCallback(async () => {
    if (!selectedYear?.id) {
      setIssues([]);
      setStats(null);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await adminApiRequest<{ stats: AuditStats; issues: AuditIssue[] }>(
        `/api/admin/finance/fee-audit?academicYearId=${encodeURIComponent(selectedYear.id)}`,
        undefined,
        { fresh: true }
      );
      setStats(res.stats);
      setIssues(res.issues ?? []);
    } catch (err) {
      setError(err instanceof AdminApiError ? err.message : "Failed to run fee integrity scan");
    } finally {
      setLoading(false);
    }
  }, [selectedYear?.id]);

  useEffect(() => {
    setStats(null);
  }, [selectedYear?.id]);

  const repairIssue = async (issue: AuditIssue) => {
    if (!selectedYear?.id) return;
    setRepairing(issue.id);
    try {
      if (issue.kind === "missing_receipt" && issue.paymentId) {
        await adminApiRequest("/api/admin/finance/fee-audit", {
          method: "POST",
          body: JSON.stringify({
            action: "repair_missing_receipt",
            paymentId: issue.paymentId,
            academicYearId: selectedYear.id
          })
        });
      } else {
        await adminApiRequest("/api/admin/finance/fee-audit", {
          method: "POST",
          body: JSON.stringify({
            action: "recalc_summary",
            studentId: issue.studentId,
            academicYearId: selectedYear.id
          })
        });
      }
      popup.success("Repaired", `Resolved issue for ${issue.studentName}.`);
      await runAudit();
    } catch (err) {
      popup.error("Repair Failed", err instanceof AdminApiError ? err.message : "Unable to repair record.");
    } finally {
      setRepairing(null);
    }
  };

  const repairAll = async () => {
    if (!selectedYear?.id || issues.length === 0) return;
    setRepairing("ALL");
    try {
      const paymentIds = Array.from(
        new Set(issues.filter((i) => i.kind === "missing_receipt" && i.paymentId).map((i) => i.paymentId!))
      );
      const studentIds = Array.from(
        new Set(issues.filter((i) => i.kind === "summary_mismatch").map((i) => i.studentId))
      );
      const res = await adminApiRequest<{ repairedReceipts: number; recalculated: number }>(
        "/api/admin/finance/fee-audit",
        {
          method: "POST",
          body: JSON.stringify({
            action: "repair_all",
            academicYearId: selectedYear.id,
            paymentIds,
            studentIds
          })
        }
      );
      popup.success(
        "Batch Repair Complete",
        `Created ${res.repairedReceipts} receipt(s) · Recalculated ${res.recalculated} student summary record(s).`
      );
      await runAudit();
    } catch (err) {
      popup.error("Batch Repair Failed", err instanceof AdminApiError ? err.message : "Unable to repair.");
    } finally {
      setRepairing(null);
    }
  };

  const exportColumns: ExportColumn<AuditIssue>[] = [
    { header: "Kind", accessor: (r) => r.kind },
    { header: "Severity", accessor: (r) => r.severity },
    { header: "Admission #", accessor: (r) => r.admissionNumber },
    { header: "Student Name", accessor: (r) => r.studentName },
    { header: "Class", accessor: (r) => r.className },
    { header: "Expected (INR)", accessor: (r) => r.expectedValue },
    { header: "Actual (INR)", accessor: (r) => r.actualValue },
    { header: "Detail", accessor: (r) => r.detail }
  ];

  if (!canView) {
    return (
      <section className="p-7">
        <div className="card p-5 font-semibold text-rose-600">Access denied.</div>
      </section>
    );
  }

  return (
    <>
      <PageHeader
        title="Fee Data Integrity Audit"
        description="Cross-check payments, receipts, and student fee summaries to catch and repair ledger drift."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <DataExportBar rows={issues} columns={exportColumns} filename="fee-integrity-audit" sheetName="Audit" />
            <button
              type="button"
              onClick={() => void runAudit()}
              disabled={loading || !selectedYear?.id}
              className="btn-secondary inline-flex items-center gap-1.5 text-xs"
            >
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> {stats ? "Rescan" : "Run Integrity Scan"}
            </button>
            {canCreate && issues.some((i) => i.kind !== "receipt_amount_mismatch") && (
              <button
                type="button"
                onClick={() => void repairAll()}
                disabled={repairing !== null}
                className="btn-primary inline-flex items-center gap-1.5 text-xs"
              >
                <Wrench size={14} /> {repairing === "ALL" ? "Repairing…" : "Auto-Repair Eligible"}
              </button>
            )}
          </div>
        }
      />

      <section className="space-y-4 p-4 md:p-6">
        {!selectedYear?.id && (
          <div className="card p-5 text-sm font-semibold text-muted-foreground">
            Select an academic year in the top bar to scan fee ledgers.
          </div>
        )}
        {error && (
          <div className="card border-l-4 border-l-rose-500 p-4 text-sm font-semibold text-rose-600">{error}</div>
        )}

        {stats && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="card p-4">
              <p className="text-xs font-bold uppercase text-muted-foreground">Students Scanned</p>
              <p className="mt-1.5 text-2xl font-extrabold text-foreground">{stats.studentsScanned}</p>
            </div>
            <div className="card p-4">
              <p className="text-xs font-bold uppercase text-muted-foreground">Payments Verified</p>
              <p className="mt-1.5 text-2xl font-extrabold text-foreground">{stats.paymentsChecked}</p>
            </div>
            <div className="card p-4">
              <p className="text-xs font-bold uppercase text-muted-foreground">Receipts Checked</p>
              <p className="mt-1.5 text-2xl font-extrabold text-foreground">{stats.receiptsChecked}</p>
            </div>
            <div className="card p-4">
              <p className="text-xs font-bold uppercase text-muted-foreground">Anomalies Found</p>
              <p
                className={`mt-1.5 text-2xl font-extrabold ${
                  stats.issueCount > 0 ? "text-amber-600" : "text-emerald-600"
                }`}
              >
                {stats.issueCount}
              </p>
            </div>
          </div>
        )}

        <div className="card overflow-hidden">
          {loading ? (
            <div className="p-10 text-center text-sm text-muted-foreground">Scanning fee records…</div>
          ) : !stats ? (
            <div className="flex flex-col items-center justify-center gap-2 p-10 text-center">
              <ShieldCheck size={28} className="text-primary" />
              <p className="text-base font-extrabold text-foreground">Ready to Scan Fee Ledgers</p>
              <p className="text-xs text-muted-foreground">
                Click <b>Run Integrity Scan</b> above to check payments, receipts, and student summaries without consuming automatic reads on page open.
              </p>
            </div>
          ) : issues.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 p-10 text-center">
              <CheckCircle2 size={28} className="text-emerald-600" />
              <p className="text-base font-extrabold text-foreground">All Ledgers Reconciled</p>
              <p className="text-xs text-muted-foreground">
                Every completed payment has a matching receipt and synchronized student fee summary.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-left text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-3">Issue</th>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Class</th>
                    <th className="px-4 py-3 text-right">Expected</th>
                    <th className="px-4 py-3 text-right">Actual</th>
                    <th className="px-4 py-3">Details</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {issues.map((issue) => (
                    <tr key={issue.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                            issue.severity === "high"
                              ? "bg-rose-500/10 text-rose-600"
                              : "bg-amber-500/10 text-amber-600"
                          }`}
                        >
                          <AlertTriangle size={12} />
                          {issue.kind === "missing_receipt"
                            ? "Missing Receipt"
                            : issue.kind === "summary_mismatch"
                              ? "Summary Drift"
                              : "Receipt Mismatch"}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-bold text-foreground">{issue.studentName}</p>
                        <p className="text-xs text-muted-foreground">{issue.admissionNumber || issue.studentId}</p>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{issue.className || "—"}</td>
                      <td className="px-4 py-3 text-right font-semibold">{inr(issue.expectedValue)}</td>
                      <td className="px-4 py-3 text-right font-semibold text-rose-600">{inr(issue.actualValue)}</td>
                      <td className="max-w-sm px-4 py-3 text-xs text-muted-foreground">{issue.detail}</td>
                      <td className="px-4 py-3 text-right">
                        {canCreate && issue.kind !== "receipt_amount_mismatch" ? (
                          <button
                            type="button"
                            disabled={repairing !== null}
                            onClick={() => void repairIssue(issue)}
                            className="inline-flex items-center gap-1 rounded-lg bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary hover:bg-primary/20 disabled:opacity-50"
                          >
                            <ShieldCheck size={13} />
                            {repairing === issue.id ? "Repairing…" : "Repair"}
                          </button>
                        ) : (
                          <span className="text-xs text-muted-foreground">Review Manually</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
