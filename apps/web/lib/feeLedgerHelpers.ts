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
