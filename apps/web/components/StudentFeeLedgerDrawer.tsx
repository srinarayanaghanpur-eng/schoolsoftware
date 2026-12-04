"use client";

import { useCallback, useEffect, useState } from "react";
import { IndianRupee, Loader2, Plus, Printer, Receipt, Wallet, X, XCircle } from "lucide-react";
import OverlayPortal from "@/components/OverlayPortal";
import { FeeStatusBadge, PaymentMethodBadge } from "@/components/FeeComponents";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";
import type { Concession, Payment } from "@/types/fee.types";

export interface LedgerStudentSummary {
  studentId: string;
  studentName: string;
  admissionNumber: string;
  className: string;
  section: string;
  academicYearId: string;
  totalFeeAmount: number;
  committedPayableFee: number;
  totalConcessionAmount: number;
  totalFeesPaid: number;
  totalFeesDue: number;
  feeStatus: string;
  feeHeads: Array<{ name: string; original: number; committed: number }>;
  activePaymentsCount: number;
  pendingCancelCount: number;
  concessionsTotal: number;
}

interface StudentLedgerResponse {
  ok: boolean;
  summary: LedgerStudentSummary;
  payments: Payment[];
  concessions: Concession[];
}

function formatDate(raw: unknown): string {
  if (!raw) return "—";
  if (typeof raw === "object" && raw !== null && "_seconds" in raw) {
    return new Date(Number((raw as { _seconds: number })._seconds) * 1000).toLocaleDateString("en-IN");
  }
  const date = new Date(String(raw));
  return Number.isNaN(date.getTime()) ? String(raw) : date.toLocaleDateString("en-IN");
}

function inr(n: number): string {
  return `₹${Number(n || 0).toLocaleString("en-IN")}`;
}

export function StudentFeeLedgerDrawer({
  studentId,
  academicYearId,
  canCollect,
  canCancel,
  onClose,
  onCollectFee,
  onCancelPayment
}: {
  studentId: string | null;
  academicYearId?: string;
  canCollect?: boolean;
  canCancel?: boolean;
  onClose: () => void;
  onCollectFee?: (studentId: string) => void;
  onCancelPayment?: (payment: Payment) => void;
}) {
  const [data, setData] = useState<StudentLedgerResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!studentId) {
      setData(null);
      return;
    }
    let cancelled = false;
    setData(null);
    setLoading(true);
    setError("");
    const qs = academicYearId ? `?academicYearId=${encodeURIComponent(academicYearId)}` : "";
    adminApiRequest<StudentLedgerResponse>(
      `/api/admin/finance/student-ledger/${encodeURIComponent(studentId)}${qs}`,
      undefined,
      { fresh: true }
    )
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof AdminApiError ? err.message : "Failed to load student fee ledger");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [academicYearId, studentId]);

  if (!studentId) return null;

  const summary = data?.summary;
  const payments = data?.payments ?? [];
  const concessions = data?.concessions ?? [];

  return (
    <OverlayPortal>
      <div
        className="fixed inset-0 z-[115] flex justify-end bg-black/45 backdrop-blur-xs"
        onClick={onClose}
      >
        <aside
          className="flex h-full w-full max-w-2xl flex-col bg-background shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Drawer Header */}
          <div className="flex items-start justify-between gap-4 border-b border-border bg-card px-5 py-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Wallet size={18} className="text-primary" />
                <h2 className="truncate text-lg font-extrabold text-foreground">
                  {summary?.studentName || "Student Fee Ledger"}
                </h2>
              </div>
              {summary && (
                <p className="mt-0.5 text-xs font-semibold text-muted-foreground">
                  Adm No: {summary.admissionNumber || "—"} · Class {summary.className || "—"}
                  {summary.section ? `-${summary.section}` : ""}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              {canCollect && onCollectFee && (
                <button
                  type="button"
                  onClick={() => onCollectFee(studentId)}
                  className="btn-primary !py-1.5 text-xs"
                >
                  <Plus size={14} /> Collect Fee
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
                aria-label="Close drawer"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Drawer Body */}
          <div className="flex-1 space-y-5 overflow-y-auto p-5">
            {loading ? (
              <div className="flex items-center justify-center py-16 text-sm font-semibold text-muted-foreground">
                <Loader2 size={18} className="mr-2 animate-spin text-primary" /> Loading student fee ledger…
              </div>
            ) : error ? (
              <div className="card border-l-4 border-l-destructive p-4 text-sm font-semibold text-destructive">
                {error}
              </div>
            ) : summary ? (
              <>
                {/* 4 KPI Summary Cards */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-xl border border-border bg-card p-3.5">
                    <p className="text-[11px] font-bold uppercase text-muted-foreground">Committed</p>
                    <p className="mt-1 text-lg font-extrabold text-foreground">{inr(summary.committedPayableFee || summary.totalFeeAmount)}</p>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-3.5">
                    <p className="text-[11px] font-bold uppercase text-muted-foreground">Concession</p>
                    <p className="mt-1 text-lg font-extrabold text-indigo-600">{inr(summary.totalConcessionAmount)}</p>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-3.5">
                    <p className="text-[11px] font-bold uppercase text-muted-foreground">Total Paid</p>
                    <p className="mt-1 text-lg font-extrabold text-emerald-600">{inr(summary.totalFeesPaid)}</p>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-3.5">
                    <p className="text-[11px] font-bold uppercase text-muted-foreground">Net Due</p>
                    <p className={`mt-1 text-lg font-extrabold ${summary.totalFeesDue > 0 ? "text-rose-600" : "text-emerald-600"}`}>
                      {inr(summary.totalFeesDue)}
                    </p>
                  </div>
                </div>

                {/* Fee Heads Breakdown */}
                {summary.feeHeads.length > 0 && (
                  <div className="card overflow-hidden">
                    <div className="border-b border-border bg-muted/30 px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                      Fee Structure Breakdown
                    </div>
                    <table className="w-full text-left text-xs">
                      <thead className="bg-muted/20 text-[11px] font-bold uppercase text-muted-foreground">
                        <tr>
                          <th className="px-4 py-2">Fee Head</th>
                          <th className="px-4 py-2 text-right">Original</th>
                          <th className="px-4 py-2 text-right">Committed</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {summary.feeHeads.map((head) => (
                          <tr key={head.name}>
                            <td className="px-4 py-2 font-bold text-foreground">{head.name}</td>
                            <td className="px-4 py-2 text-right text-muted-foreground">{inr(head.original)}</td>
                            <td className="px-4 py-2 text-right font-bold text-foreground">{inr(head.committed)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Concessions */}
                {concessions.length > 0 && (
                  <div className="card p-4">
                    <p className="mb-2 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">Concessions</p>
                    <div className="space-y-2">
                      {concessions.map((c) => (
                        <div key={c.id} className="flex items-center justify-between gap-3 rounded-lg bg-muted/40 px-3 py-2 text-xs">
                          <div>
                            <span className="font-bold text-foreground">{c.reason || c.concessionType}</span>
                            <span className="ml-2 font-extrabold text-indigo-600">{inr(c.concessionAmount)}</span>
                          </div>
                          <FeeStatusBadge status={c.status} size="sm" />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Payment History */}
                <div className="card overflow-hidden">
                  <div className="flex items-center justify-between border-b border-border bg-muted/30 px-4 py-2.5">
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                      <Receipt size={13} /> Payment History ({payments.length})
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-muted-foreground">
                      <IndianRupee size={12} /> Status: <span className="uppercase text-foreground">{summary.feeStatus}</span>
                    </span>
                  </div>

                  {payments.length === 0 ? (
                    <div className="p-6 text-center text-xs font-semibold text-muted-foreground">
                      No payment receipts recorded for this student yet.
                    </div>
                  ) : (
                    <div className="divide-y divide-border">
                      {payments.map((payment) => (
                        <div key={payment.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-extrabold text-primary">
                                {payment.receiptNumber ? `#${payment.receiptNumber}` : "Receipt"}
                              </span>
                              <span className="font-extrabold text-foreground">{inr(payment.amountPaid)}</span>
                              <PaymentMethodBadge method={payment.paymentMethod} />
                              <FeeStatusBadge status={payment.status} size="sm" />
                            </div>
                            <p className="text-[11px] text-muted-foreground">
                              {formatDate(payment.paymentDate ?? payment.createdAt)} · {payment.paymentType || "Tuition Fee"}
                              {payment.cancellationReason ? ` · Cancel reason: "${payment.cancellationReason}"` : ""}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5">
                            {payment.status === "completed" && (
                              <>
                                <a
                                  href={`/receipts/print/${payment.receiptId || payment.id}`}
                                  target="_blank"
                                  className="inline-flex items-center gap-1 rounded-lg bg-primary/10 px-2.5 py-1 text-[11px] font-bold text-primary hover:bg-primary/20"
                                >
                                  <Printer size={12} /> Print
                                </a>
                                {canCancel && onCancelPayment && (
                                  <button
                                    type="button"
                                    onClick={() => onCancelPayment(payment)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-destructive/15 px-2.5 py-1 text-[11px] font-bold text-destructive hover:bg-destructive/25"
                                  >
                                    <XCircle size={12} /> Cancel
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : null}
          </div>
        </aside>
      </div>
    </OverlayPortal>
  );
}
