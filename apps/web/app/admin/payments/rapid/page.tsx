"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Banknote,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Keyboard,
  Printer,
  RotateCcw,
  Send,
  Sparkles,
  Zap
} from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { usePopup } from "@/components/CenterPopup";
import { useAcademicYears } from "@/components/AcademicYearContext";
import { useAdminSession } from "@/components/AdminSessionContext";
import { StudentSearchPicker, type StudentPickerOption } from "@/components/StudentSearchPicker";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";
import { buildCollectFeeRows, type CollectFeeRow, type SafeFeeHead } from "@/lib/feeLedgerHelpers";
import { openInternalRoute } from "@/lib/desktopBridge";
import { localIsoDate } from "@/lib/utils/localDate";

type PaymentMethod = "cash" | "upi" | "bank_transfer" | "card" | "cheque";
type BankAccountOption = { id: string; name?: string; accountName?: string; bankName?: string; currentBalance?: number };
type LedgerResponse = {
  student?: Record<string, unknown>;
  payments?: Array<Record<string, unknown>>;
  summary?: {
    totalFeeAmount?: number;
    totalFeesPaid?: number;
    totalFeesDue?: number;
    feeStatus?: string;
    totalConcessionAmount?: number;
    concessionsTotal?: number;
    concessionAmount?: number;
    feeHeads?: SafeFeeHead[];
  };
};

type RapidReceipt = {
  paymentId: string;
  receiptId: string;
  receiptNumber: string;
  amount: number;
  balanceDue: number;
  studentName: string;
  className: string;
  section: string;
  admissionNumber: string;
  parentName: string;
  mobile: string;
  method: PaymentMethod;
};

const METHODS: Array<{ id: PaymentMethod; label: string }> = [
  { id: "cash", label: "Cash" },
  { id: "upi", label: "UPI" },
  { id: "bank_transfer", label: "Bank Transfer" },
  { id: "card", label: "Card" },
  { id: "cheque", label: "Cheque" }
];

function inr(value: number): string {
  return `₹${Math.round(Number(value) || 0).toLocaleString("en-IN")}`;
}

export default function RapidFeePosPage() {
  const { hasPermission } = useAdminSession();
  const { selectedYear } = useAcademicYears();
  const popup = usePopup();

  const canCreate = hasPermission("fees.create");
  const canView = hasPermission("fees.view");

  const searchContainerRef = useRef<HTMLDivElement>(null);
  const lumpSumInputRef = useRef<HTMLInputElement>(null);

  const [selectedStudent, setSelectedStudent] = useState<StudentPickerOption | null>(null);
  const [studentId, setStudentId] = useState("");
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [feeRows, setFeeRows] = useState<CollectFeeRow[]>([]);
  const [selectedKeys, setSelectedKeys] = useState<Record<string, boolean>>({});
  const [rowAmounts, setRowAmounts] = useState<Record<string, string>>({});
  const [showSettled, setShowSettled] = useState(false);

  const [totals, setTotals] = useState({ totalFee: 0, totalPaid: 0, concession: 0, due: 0 });
  const [bankAccounts, setBankAccounts] = useState<BankAccountOption[]>([]);
  const [accountId, setAccountId] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [voucherDate, setVoucherDate] = useState(localIsoDate());
  const [refNumber, setRefNumber] = useState("");
  const [remarks, setRemarks] = useState("");
  const [lumpSum, setLumpSum] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [sendingWa, setSendingWa] = useState(false);
  const [lastReceipt, setLastReceipt] = useState<RapidReceipt | null>(null);

  useEffect(() => {
    adminApiRequest<{ accounts?: BankAccountOption[] }>("/api/admin/finance/bank-accounts")
      .then((res) => {
        const list = res.accounts ?? [];
        setBankAccounts(list);
        if (list.length > 0 && !accountId) {
          setAccountId(list[0]!.id);
        }
      })
      .catch(() => setBankAccounts([]));
  }, [accountId]);

  const loadLedger = useCallback(
    async (sid: string) => {
      if (!sid) {
        setFeeRows([]);
        setSelectedKeys({});
        setRowAmounts({});
        setTotals({ totalFee: 0, totalPaid: 0, concession: 0, due: 0 });
        return;
      }
      setLedgerLoading(true);
      try {
        const qs = selectedYear?.id ? `?academicYearId=${encodeURIComponent(selectedYear.id)}` : "";
        const res = await adminApiRequest<LedgerResponse>(
          `/api/admin/finance/student-ledger/${encodeURIComponent(sid)}${qs}`,
          undefined,
          { fresh: true }
        );
        const s = res.summary;
        const stu = res.student;
        const hist = Array.isArray(res.payments) ? res.payments : [];
        if (stu) {
          setSelectedStudent((prev) => ({
            id: sid,
            studentName: String(stu.studentName ?? prev?.studentName ?? "Student"),
            admissionNumber: String(stu.admissionNumber ?? prev?.admissionNumber ?? ""),
            class: String(stu.class ?? stu.classId ?? prev?.class ?? ""),
            section: String(stu.section ?? prev?.section ?? ""),
            fatherName: String(stu.fatherName ?? prev?.fatherName ?? ""),
            fatherPhone: String(stu.fatherPhone ?? stu.phone ?? prev?.fatherPhone ?? ""),
            phone: String(stu.phone ?? prev?.phone ?? "")
          }));
        }

        const totalFee = Number(s?.totalFeeAmount ?? stu?.totalFeeAmount ?? 0);
        const totalPaid = Number(s?.totalFeesPaid ?? stu?.totalFeesPaid ?? 0);
        const due = Math.max(0, Number(s?.totalFeesDue ?? stu?.totalFeesDue ?? 0));
        const concession = Math.max(0, Number(s?.totalConcessionAmount ?? s?.concessionsTotal ?? s?.concessionAmount ?? 0));
        setTotals({ totalFee, totalPaid, concession, due });

        const heads = Array.isArray(s?.feeHeads) ? s.feeHeads : [];
        const rows = buildCollectFeeRows({
          feeHeads: heads,
          totalFeeAmount: totalFee,
          totalFeesPaid: totalPaid,
          totalFeesDue: due,
          concessionAmount: concession,
          payments: hist
        });
        setFeeRows(rows);
        const nextSel: Record<string, boolean> = {};
        const nextAmt: Record<string, string> = {};
        for (const r of rows) {
          if (r.balance > 0) {
            nextSel[r.key] = true;
            nextAmt[r.key] = String(Math.round(r.balance));
          } else {
            nextSel[r.key] = false;
            nextAmt[r.key] = "";
          }
        }
        setSelectedKeys(nextSel);
        setRowAmounts(nextAmt);
        setLumpSum(due > 0 ? String(Math.round(due)) : "");
      } catch (err) {
        popup.error("Unable to load ledger", err instanceof AdminApiError ? err.message : "Try again.");
      } finally {
        setLedgerLoading(false);
      }
    },
    [popup, selectedYear?.id]
  );

  useEffect(() => {
    void loadLedger(studentId);
  }, [studentId, loadLedger]);

  const unpaidRows = useMemo(() => feeRows.filter((r) => r.balance > 0), [feeRows]);
  const settledRows = useMemo(() => feeRows.filter((r) => r.balance <= 0), [feeRows]);

  const totalPaying = useMemo(() => {
    let sum = 0;
    for (const row of unpaidRows) {
      if (!selectedKeys[row.key]) continue;
      const val = Number(rowAmounts[row.key] || 0);
      if (Number.isFinite(val) && val > 0) sum += val;
    }
    return Math.min(totals.due, Math.round(sum));
  }, [unpaidRows, selectedKeys, rowAmounts, totals.due]);

  const autoAllocateOldestFirst = useCallback(
    (targetAmount?: number) => {
      const budget = Math.min(
        totals.due,
        Math.max(0, Math.round(targetAmount ?? Number(lumpSum || totals.due)))
      );
      let remaining = budget;
      const nextSel: Record<string, boolean> = {};
      const nextAmt: Record<string, string> = {};
      for (const row of unpaidRows) {
        if (remaining <= 0) {
          nextSel[row.key] = false;
          nextAmt[row.key] = "";
        } else {
          const take = Math.min(Math.round(row.balance), remaining);
          nextSel[row.key] = take > 0;
          nextAmt[row.key] = take > 0 ? String(take) : "";
          remaining -= take;
        }
      }
      setSelectedKeys(nextSel);
      setRowAmounts(nextAmt);
      setLumpSum(String(budget));
    },
    [lumpSum, totals.due, unpaidRows]
  );

  const resetPos = useCallback(() => {
    setSelectedStudent(null);
    setStudentId("");
    setFeeRows([]);
    setSelectedKeys({});
    setRowAmounts({});
    setTotals({ totalFee: 0, totalPaid: 0, concession: 0, due: 0 });
    setLumpSum("");
    setRefNumber("");
    setRemarks("");
    setLastReceipt(null);
    window.setTimeout(() => {
      const input = searchContainerRef.current?.querySelector("input");
      input?.focus();
    }, 30);
  }, []);

  const handleConfirmAndPrint = useCallback(async () => {
    if (submitting || !canCreate) return;
    if (!studentId || !selectedStudent) {
      popup.error("Select a student first (F2).");
      return;
    }
    if (totals.due <= 0) {
      popup.error("No pending dues", "This student has already settled all fees.");
      return;
    }
    if (totalPaying <= 0) {
      popup.error("Enter collection amount", "Amount must be greater than ₹0.");
      return;
    }

    const activeHeads = unpaidRows.filter((r) => selectedKeys[r.key] && Number(rowAmounts[r.key] || 0) > 0);
    const primaryType =
      activeHeads.length === 1
        ? activeHeads[0]!.paymentType
        : activeHeads.length > 1
          ? "consolidated_fee"
          : unpaidRows[0]?.paymentType || "tuition_fee";

    const selectedAccount = bankAccounts.find((a) => a.id === accountId);
    const noteParts = [
      selectedAccount ? `Account: ${selectedAccount.accountName || selectedAccount.bankName || selectedAccount.id}` : "",
      `Voucher Date: ${voucherDate}`,
      refNumber.trim() ? `Ref: ${refNumber.trim()}` : "",
      remarks.trim(),
      activeHeads.length > 0
        ? `Heads: ${activeHeads.map((h) => `${h.name} (${inr(Number(rowAmounts[h.key]))})`).join(", ")}`
        : ""
    ].filter(Boolean);

    setSubmitting(true);
    try {
      const order = await adminApiRequest<{ ok: true; orderId: string }>("/api/fees/order", {
        method: "POST",
        body: JSON.stringify({
          studentId,
          amount: totalPaying,
          paymentType: primaryType,
          feeType: primaryType,
          note: noteParts.join(" | "),
          bankAccountId: accountId
        })
      });

      const txnId = refNumber.trim() || `${method.slice(0, 3).toUpperCase()}-${Date.now()}`;
      const conf = await adminApiRequest<{
        ok: true;
        paymentId: string;
        receiptId: string;
        receiptNumber: string;
        amount: number;
      }>("/api/fees/confirm", {
        method: "POST",
        body: JSON.stringify({
          orderId: order.orderId,
          transactionId: txnId,
          method,
          bankAccountId: accountId
        })
      });

      const nextBalance = Math.max(0, totals.due - (conf.amount || totalPaying));
      setLastReceipt({
        paymentId: conf.paymentId,
        receiptId: conf.receiptId || conf.paymentId,
        receiptNumber: conf.receiptNumber,
        amount: conf.amount || totalPaying,
        balanceDue: nextBalance,
        studentName: selectedStudent.studentName,
        className: selectedStudent.class || "",
        section: selectedStudent.section || "",
        admissionNumber: selectedStudent.admissionNumber || "",
        parentName: selectedStudent.fatherName || "",
        mobile: selectedStudent.fatherPhone || selectedStudent.phone || "",
        method
      });

      popup.success("Receipt Issued", `Receipt #${conf.receiptNumber} · ${inr(conf.amount || totalPaying)}`);
      void loadLedger(studentId);
    } catch (err) {
      popup.error("Collection Failed", err instanceof AdminApiError ? err.message : "Could not record payment.");
    } finally {
      setSubmitting(false);
    }
  }, [
    accountId,
    bankAccounts,
    canCreate,
    loadLedger,
    method,
    popup,
    refNumber,
    remarks,
    rowAmounts,
    selectedKeys,
    selectedStudent,
    studentId,
    submitting,
    totalPaying,
    totals.due,
    unpaidRows,
    voucherDate
  ]);

  const sendOpenWaReceipt = async () => {
    if (!lastReceipt) return;
    if (!lastReceipt.mobile) {
      popup.error("Missing mobile number", "No parent mobile number found on student record.");
      return;
    }
    setSendingWa(true);
    try {
      const res = await adminApiRequest<{ sentCount: number; failedCount: number }>("/api/admin/openwa/send", {
        method: "POST",
        body: JSON.stringify({
          message: `Dear ${lastReceipt.parentName || "Parent"}, thank you for fee payment of ₹${lastReceipt.amount.toLocaleString("en-IN")} for ${lastReceipt.studentName}. Receipt No: ${lastReceipt.receiptNumber}. Remaining Balance: ₹${lastReceipt.balanceDue.toLocaleString("en-IN")}. - Sri Narayana High School`,
          recipients: [
            {
              studentId,
              name: lastReceipt.studentName,
              parentName: lastReceipt.parentName || "Parent",
              admissionNumber: lastReceipt.admissionNumber,
              className: lastReceipt.className,
              section: lastReceipt.section,
              dueAmount: lastReceipt.balanceDue,
              phone: lastReceipt.mobile
            }
          ]
        })
      });
      popup.success("OpenWA Receipt Sent", `Delivered: ${res.sentCount ?? 0} · Failed: ${res.failedCount ?? 0}`);
    } catch (err) {
      popup.error("OpenWA Failed", err instanceof AdminApiError ? err.message : "Gateway unreachable.");
    } finally {
      setSendingWa(false);
    }
  };

  // Global keyboard shortcuts (F2, F4, F5, F6, F7, F8, Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F2") {
        e.preventDefault();
        searchContainerRef.current?.querySelector("input")?.focus();
      } else if (e.key === "F4") {
        e.preventDefault();
        const idx = METHODS.findIndex((m) => m.id === method);
        setMethod(METHODS[(idx + 1) % METHODS.length]!.id);
      } else if (e.key === "F5") {
        e.preventDefault();
        autoAllocateOldestFirst(totals.due);
      } else if (e.key === "F6") {
        e.preventDefault();
        lumpSumInputRef.current?.focus();
        lumpSumInputRef.current?.select();
      } else if (e.key === "F7") {
        e.preventDefault();
        autoAllocateOldestFirst();
      } else if (e.key === "F8") {
        e.preventDefault();
        void handleConfirmAndPrint();
      } else if (e.key === "Escape" && !submitting) {
        if (lastReceipt) resetPos();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [autoAllocateOldestFirst, handleConfirmAndPrint, lastReceipt, method, resetPos, submitting, totals.due]);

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
        title="Rapid Fee POS"
        description="Tally-style keyboard counter with oldest-first auto-allocation and instant receipt dispatch."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/admin/payments" className="btn-secondary inline-flex items-center gap-1.5 text-xs">
              <ArrowLeft size={14} /> Standard Desk
            </Link>
            <button type="button" onClick={resetPos} className="btn-secondary inline-flex items-center gap-1.5 text-xs">
              <RotateCcw size={14} /> Clear (Esc)
            </button>
          </div>
        }
      />

      <section className="space-y-4 p-4 md:p-6">
        {/* Sticky Keyboard Legend */}
        <div className="card flex flex-wrap items-center justify-between gap-2 bg-muted/40 px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2 font-bold text-foreground">
            <Keyboard size={15} className="text-primary" />
            <span>POS Shortcuts</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 font-semibold text-muted-foreground">
            <span className="rounded border border-border bg-card px-2 py-0.5 text-foreground">F2 Search</span>
            <span className="rounded border border-border bg-card px-2 py-0.5 text-foreground">F4 Mode ({method})</span>
            <span className="rounded border border-border bg-card px-2 py-0.5 text-foreground">F5 Full Due</span>
            <span className="rounded border border-border bg-card px-2 py-0.5 text-foreground">F6 Lump-Sum</span>
            <span className="rounded border border-border bg-card px-2 py-0.5 text-foreground">F7 Allocate</span>
            <span className="rounded border border-primary/40 bg-primary/10 px-2 py-0.5 font-extrabold text-primary">F8 Save Receipt</span>
          </div>
        </div>

        {lastReceipt && (
          <div className="card flex flex-wrap items-center justify-between gap-3 border-l-4 border-l-emerald-500 bg-emerald-500/5 p-4">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="shrink-0 text-emerald-600" size={22} />
              <div>
                <p className="text-sm font-extrabold text-foreground">
                  Receipt #{lastReceipt.receiptNumber} · {lastReceipt.studentName} · {inr(lastReceipt.amount)}
                </p>
                <p className="text-xs text-muted-foreground">
                  Balance Remaining: {inr(lastReceipt.balanceDue)} · Mode: {lastReceipt.method.toUpperCase()}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openInternalRoute(`/receipts/print/${lastReceipt.receiptId}`)}
                className="btn-primary inline-flex items-center gap-1.5 text-xs"
              >
                <Printer size={14} /> Print / PDF
              </button>
              <button
                type="button"
                disabled={sendingWa}
                onClick={() => void sendOpenWaReceipt()}
                className="btn-secondary inline-flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400"
              >
                <Send size={14} /> {sendingWa ? "Sending…" : "Auto-Send OpenWA"}
              </button>
              <button type="button" onClick={resetPos} className="btn-secondary text-xs">
                Next Student
              </button>
            </div>
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-12">
          {/* Left Voucher Panel */}
          <div className="space-y-4 lg:col-span-5">
            <div ref={searchContainerRef} className="card space-y-3 p-4">
              <StudentSearchPicker
                academicYearId={selectedYear?.id ?? ""}
                value={studentId}
                selectedStudent={selectedStudent}
                label="1. Student (F2)"
                placeholder="Admission No, Student Name, or Mobile..."
                showClassFilter
                onSelect={(stu) => {
                  setSelectedStudent(stu);
                  setStudentId(stu?.id ?? "");
                }}
              />

              {selectedStudent && (
                <div className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-muted/35 p-3 text-xs sm:grid-cols-4">
                  <div>
                    <span className="text-muted-foreground">Net Fee</span>
                    <p className="font-extrabold text-foreground">{inr(totals.totalFee)}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Paid</span>
                    <p className="font-extrabold text-emerald-600">{inr(totals.totalPaid)}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Concession</span>
                    <p className="font-extrabold text-foreground">{inr(totals.concession)}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Pending Due</span>
                    <p className="font-extrabold text-amber-600">{inr(totals.due)}</p>
                  </div>
                </div>
              )}
            </div>

            <div className="card space-y-3 p-4">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-foreground">
                  <Banknote size={15} className="text-primary" /> 2. Voucher &amp; Mode
                </h2>
                <button
                  type="button"
                  onClick={() => autoAllocateOldestFirst(totals.due)}
                  disabled={totals.due <= 0}
                  className="text-xs font-bold text-primary hover:underline disabled:opacity-40"
                >
                  Pay Full {totals.due > 0 ? inr(totals.due) : ""} (F5)
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold text-muted-foreground">
                  Lump-Sum Amount (F6)
                  <input
                    ref={lumpSumInputRef}
                    type="number"
                    min={0}
                    max={totals.due || undefined}
                    className="field mt-1 text-base font-extrabold"
                    placeholder="0"
                    value={lumpSum}
                    onChange={(e) => setLumpSum(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        autoAllocateOldestFirst();
                      }
                    }}
                  />
                </label>
                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() => autoAllocateOldestFirst()}
                    disabled={unpaidRows.length === 0}
                    className="btn-secondary inline-flex w-full items-center justify-center gap-1.5 text-xs"
                  >
                    <Sparkles size={14} /> Auto-Allocate (F7)
                  </button>
                </div>
              </div>

              <div>
                <span className="text-xs font-semibold text-muted-foreground">Payment Mode (F4)</span>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {METHODS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMethod(m.id)}
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                        method === m.id
                          ? "bg-primary text-primary-foreground shadow-xs"
                          : "border border-border bg-card text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold text-muted-foreground">
                  Deposit Account
                  <select className="field mt-1" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                    <option value="">Default Counter</option>
                    {bankAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name || acc.accountName || acc.bankName || acc.id} (₹{Math.round(Number(acc.currentBalance ?? 0)).toLocaleString("en-IN")})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-semibold text-muted-foreground">
                  Voucher Date
                  <input
                    type="date"
                    className="field mt-1"
                    value={voucherDate}
                    onChange={(e) => setVoucherDate(e.target.value)}
                  />
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold text-muted-foreground">
                  UPI / Cheque / Ref #
                  <input
                    className="field mt-1"
                    placeholder="Optional ref number"
                    value={refNumber}
                    onChange={(e) => setRefNumber(e.target.value)}
                  />
                </label>
                <label className="text-xs font-semibold text-muted-foreground">
                  Remarks
                  <input
                    className="field mt-1"
                    placeholder="Counter note"
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                  />
                </label>
              </div>

              {canCreate && (
                <button
                  type="button"
                  disabled={submitting || !studentId || totalPaying <= 0 || totals.due <= 0}
                  onClick={() => void handleConfirmAndPrint()}
                  className="btn-primary inline-flex w-full items-center justify-center gap-2 py-2.5 text-sm font-extrabold"
                >
                  <Zap size={16} />
                  {submitting
                    ? "Issuing Receipt…"
                    : totalPaying > 0
                      ? `Collect ${inr(totalPaying)} & Issue Receipt (F8)`
                      : "Enter Amount to Collect (F8)"}
                </button>
              )}
            </div>
          </div>

          {/* Right Head-wise Allocation Grid */}
          <div className="card overflow-hidden lg:col-span-7">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div>
                <h2 className="text-sm font-extrabold text-foreground">3. Unpaid &amp; Partial Fee Heads</h2>
                <p className="text-xs text-muted-foreground">
                  Edit individual head amounts or press F7 to cascade oldest-first from Lump-Sum.
                </p>
              </div>
              <span className="rounded-lg bg-primary/10 px-3 py-1 text-xs font-extrabold text-primary">
                Paying: {inr(totalPaying)}
              </span>
            </div>

            {ledgerLoading ? (
              <div className="p-8 text-center text-sm text-muted-foreground">Loading student fee ledger…</div>
            ) : !studentId ? (
              <div className="p-10 text-center text-sm text-muted-foreground">
                Press <kbd className="rounded border border-border px-1.5 py-0.5 font-mono text-xs">F2</kbd> and search any
                student to begin rapid fee collection.
              </div>
            ) : unpaidRows.length === 0 ? (
              <div className="p-10 text-center text-sm font-semibold text-emerald-600">
                All fee heads are fully settled! Zero balance due.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/35 text-left text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      <th className="px-3 py-2.5">Use</th>
                      <th className="px-3 py-2.5">Fee Head</th>
                      <th className="px-3 py-2.5 text-right">Committed</th>
                      <th className="px-3 py-2.5 text-right">Paid</th>
                      <th className="px-3 py-2.5 text-right">Balance</th>
                      <th className="px-3 py-2.5 text-right">Pay Now (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {unpaidRows.map((row) => (
                      <tr key={row.key} className="hover:bg-muted/20">
                        <td className="px-3 py-2.5">
                          <input
                            type="checkbox"
                            className="h-4 w-4 accent-primary"
                            checked={Boolean(selectedKeys[row.key])}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setSelectedKeys((prev) => ({ ...prev, [row.key]: checked }));
                              setRowAmounts((prev) => ({
                                ...prev,
                                [row.key]: checked ? prev[row.key] || String(Math.round(row.balance)) : ""
                              }));
                            }}
                          />
                        </td>
                        <td className="px-3 py-2.5 font-semibold text-foreground">{row.name}</td>
                        <td className="px-3 py-2.5 text-right text-muted-foreground">{inr(row.committed)}</td>
                        <td className="px-3 py-2.5 text-right text-emerald-600">{inr(row.paid)}</td>
                        <td className="px-3 py-2.5 text-right font-bold text-amber-600">{inr(row.balance)}</td>
                        <td className="px-3 py-2.5 text-right">
                          <input
                            type="number"
                            min={0}
                            max={Math.round(row.balance)}
                            className="field w-28 text-right font-bold"
                            value={rowAmounts[row.key] ?? ""}
                            onChange={(e) => {
                              const val = e.target.value;
                              setRowAmounts((prev) => ({ ...prev, [row.key]: val }));
                              setSelectedKeys((prev) => ({ ...prev, [row.key]: Number(val) > 0 }));
                            }}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {settledRows.length > 0 && (
              <div className="border-t border-border">
                <button
                  type="button"
                  onClick={() => setShowSettled((prev) => !prev)}
                  className="flex w-full items-center justify-between bg-muted/25 px-4 py-2.5 text-xs font-bold text-muted-foreground hover:text-foreground"
                >
                  <span className="flex items-center gap-1.5">
                    {showSettled ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    Settled Fee Heads ({settledRows.length})
                  </span>
                  <span>Fully Paid</span>
                </button>
                {showSettled && (
                  <div className="divide-y divide-border/50 px-4 py-2 text-xs">
                    {settledRows.map((row) => (
                      <div key={row.key} className="flex items-center justify-between py-1.5 text-muted-foreground">
                        <span>{row.name}</span>
                        <span className="font-semibold text-emerald-600">Paid {inr(row.committed)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
