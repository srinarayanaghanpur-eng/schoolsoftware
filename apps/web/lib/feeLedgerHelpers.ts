export type PaymentStatsInput = {
  status?: string;
  amountPaid?: number;
};

export type PaymentsPageStats = {
  activeCount: number;
  completedTotal: number;
  pendingCancelCount: number;
  cancelledTotal: number;
  averageCompleted: number;
};

export type SafeFeeHead = {
  name: string;
  original: number;
  committed: number;
};

export type CollectFeeRow = {
  key: string;
  name: string;
  paymentType: string;
  assigned: number;
  concession: number;
  committed: number;
  paid: number;
  balance: number;
  status: "paid" | "partial" | "unpaid";
};

export type SafeLedgerSummary = {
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
  feeHeads: SafeFeeHead[];
  activePaymentsCount: number;
  pendingCancelCount: number;
  concessionsTotal: number;
};

function toNumber(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function toText(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

export function computePaymentsPageStats(payments: Array<PaymentStatsInput>): PaymentsPageStats {
  let activeCount = 0;
  let completedTotal = 0;
  let pendingCancelCount = 0;
  let cancelledTotal = 0;

  for (const payment of payments) {
    const status = payment?.status;

    if (status === "completed") {
      activeCount += 1;
      completedTotal += toNumber(payment.amountPaid);
    } else if (status === "cancellation_requested") {
      activeCount += 1;
      pendingCancelCount += 1;
    } else if (status === "cancelled") {
      cancelledTotal += toNumber(payment.amountPaid);
    }
  }

  return {
    activeCount,
    completedTotal,
    pendingCancelCount,
    cancelledTotal,
    averageCompleted: activeCount > 0 ? completedTotal / activeCount : 0,
  };
}

export function buildSafeLedgerSummary(
  student: Record<string, unknown>,
  payments: Array<Record<string, unknown>>,
  concessions: Array<Record<string, unknown>>
): SafeLedgerSummary {
  const stats = computePaymentsPageStats(payments);
  const totalFeeAmount = toNumber(student.totalFeeAmount);
  const rawCommittedPayableFee = student.committedPayableFee;

  const feeHeads: SafeFeeHead[] = Array.isArray(student.feeHeads)
    ? student.feeHeads
        .filter((head): head is Record<string, unknown> => Boolean(head) && typeof head === "object")
        .map((head) => ({
          name: toText(head.name),
          original: toNumber(head.original),
          committed: toNumber(head.committed),
        }))
    : [];

  let concessionsTotal = 0;
  for (const concession of concessions) {
    if (!concession || typeof concession !== "object") continue;

    const status = toText(concession.status).toLowerCase();
    if (status === "rejected" || status === "cancelled") continue;

    const isActive = concession.isActive === true;
    if (status !== "approved" && !isActive) continue;

    concessionsTotal += toNumber(concession.concessionAmount ?? concession.amount);
  }

  return {
    studentId: toText(student.id ?? student.studentId),
    studentName: toText(student.studentName),
    admissionNumber: toText(student.admissionNumber),
    className: toText(student.className ?? student.class),
    section: toText(student.section),
    academicYearId: toText(student.academicYearId),
    totalFeeAmount,
    committedPayableFee:
      rawCommittedPayableFee == null ? totalFeeAmount : toNumber(rawCommittedPayableFee),
    totalConcessionAmount: toNumber(student.totalConcessionAmount),
    totalFeesPaid: toNumber(student.totalFeesPaid),
    totalFeesDue: toNumber(student.totalFeesDue),
    feeStatus: toText(student.feeStatus),
    feeHeads,
    activePaymentsCount: stats.activeCount,
    pendingCancelCount: stats.pendingCancelCount,
    concessionsTotal,
  };
}

function normalizeHeadKey(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

/**
 * Build per-fee-head rows for the Collect Fee desk so cashiers see Assigned,
 * Concession, Paid, and Balance Due per head while guaranteeing that the sum of
 * row balances matches `totalFeesDue`.
 */
export function buildCollectFeeRows(params: {
  feeHeads: Array<SafeFeeHead>;
  totalFeeAmount: number;
  totalFeesPaid: number;
  totalFeesDue: number;
  concessionAmount?: number;
  payments?: Array<Record<string, unknown>>;
}): CollectFeeRow[] {
  const totalFee = Math.max(0, toNumber(params.totalFeeAmount));
  const totalPaid = Math.max(0, toNumber(params.totalFeesPaid));
  const totalDue = Math.max(0, toNumber(params.totalFeesDue));
  const concessionFallback = Math.max(0, toNumber(params.concessionAmount));
  const payments = Array.isArray(params.payments) ? params.payments : [];

  const sourceHeads: SafeFeeHead[] =
    params.feeHeads.length > 0
      ? params.feeHeads
      : [
          {
            name: "Annual School Fee",
            original: totalFee > 0 ? totalFee : totalPaid + totalDue,
            committed: Math.max(0, (totalFee > 0 ? totalFee : totalPaid + totalDue) - concessionFallback)
          }
        ];

  const rows = sourceHeads.map((head, index) => {
    const slug = normalizeHeadKey(head.name) || `fee_${index + 1}`;
    const assigned = Math.max(0, toNumber(head.original));
    const committed = Math.max(0, toNumber(head.committed) || assigned);
    return {
      key: `${slug}-${index}`,
      name: head.name || `Fee Head ${index + 1}`,
      paymentType: slug,
      assigned: Math.max(assigned, committed),
      concession: Math.max(0, assigned - committed),
      committed,
      paid: 0,
      balance: committed
    };
  });

  // Credit completed payments directly to matching fee heads first.
  let unattributedPaid = 0;
  for (const p of payments) {
    if (!p || p.status !== "completed") continue;
    const amt = Math.max(0, toNumber(p.amountPaid));
    if (amt <= 0) continue;
    const rawType = normalizeHeadKey(toText(p.feeType || p.paymentType));
    const matched = rows.find(
      (r) => r.paymentType === rawType || (rawType && r.paymentType.includes(rawType))
    );
    if (matched && matched.balance > 0) {
      const credit = Math.min(amt, matched.balance);
      matched.paid += credit;
      matched.balance = Math.max(0, matched.committed - matched.paid);
      unattributedPaid += amt - credit;
    } else {
      unattributedPaid += amt;
    }
  }

  // If payment docs don't sum up to `totalPaid` (or vice versa), reconcile with authoritative `totalPaid`.
  const creditedSum = rows.reduce((s, r) => s + r.paid, 0);
  let remainingPaidToAllocate = Math.max(0, totalPaid - creditedSum);
  if (remainingPaidToAllocate === 0 && creditedSum < totalPaid) {
    remainingPaidToAllocate = unattributedPaid;
  }

  for (const row of rows) {
    if (remainingPaidToAllocate <= 0) break;
    if (row.balance <= 0) continue;
    const credit = Math.min(remainingPaidToAllocate, row.balance);
    row.paid += credit;
    row.balance = Math.max(0, row.committed - row.paid);
    remainingPaidToAllocate -= credit;
  }

  // Ensure displayed row balances reconcile to authoritative `totalDue` (e.g. carry-forward dues or extra concessions).
  const rowDueSum = rows.reduce((s, r) => s + r.balance, 0);
  if (totalDue > rowDueSum) {
    const extraDue = Math.round((totalDue - rowDueSum) * 100) / 100;
    rows.push({
      key: "other-pending-balance",
      name: "Other / Previous Balance",
      paymentType: "tuition_fee",
      assigned: extraDue,
      concession: 0,
      committed: extraDue,
      paid: 0,
      balance: extraDue
    });
  } else if (rowDueSum > totalDue && rowDueSum > 0) {
    let excess = rowDueSum - totalDue;
    for (let i = rows.length - 1; i >= 0 && excess > 0; i -= 1) {
      const row = rows[i]!;
      const trim = Math.min(excess, row.balance);
      row.balance -= trim;
      excess -= trim;
    }
  }

  return rows.map((row) => ({
    ...row,
    status: row.balance <= 0 ? "paid" : row.paid > 0 ? "partial" : "unpaid"
  }));
}
