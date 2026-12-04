import type { Module } from "@sri-narayana/shared";

export type FinanceSuiteGroupId = "collection" | "dues" | "books" | "operations";

export type FinanceModuleEntry = {
  href: string;
  label: string;
  description: string;
  group: FinanceSuiteGroupId;
  module: Module;
  badge?: string;
  keywords: string;
};

export const FINANCE_SUITE_GROUPS: Array<{
  id: FinanceSuiteGroupId;
  title: string;
  subtitle: string;
}> = [
  {
    id: "collection",
    title: "Collection & Billing",
    subtitle: "Fee counters, receipts, challans, invoices, concessions & fee structures"
  },
  {
    id: "dues",
    title: "Dues & Reminders",
    subtitle: "Defaulters, student statements, manual nudges & scheduled auto-reminder rules"
  },
  {
    id: "books",
    title: "Accounting & Statements",
    subtitle: "Cash book, bank accounts, general ledger, trial balance & P&L"
  },
  {
    id: "operations",
    title: "Expenses, Vendors & Branches",
    subtitle: "Expenses, payables, receivables, branch accounts, carry forward & audit"
  }
];

export const FINANCE_MODULE_DIRECTORY: FinanceModuleEntry[] = [
  {
    href: "/admin/finance",
    label: "Finance Overview",
    description: "KPI summary, recent transactions, payment modes & dues snapshot",
    group: "collection",
    module: "fees",
    keywords: "finance dashboard summary overview kpi"
  },
  {
    href: "/admin/payments",
    label: "Collect Fee & Receipts",
    description: "Collect student fees, issue receipts & process cancellations",
    group: "collection",
    module: "fees",
    keywords: "collect payment receipt counter pay cancel upi cash"
  },
  {
    href: "/admin/payments/rapid",
    label: "Rapid Fee POS",
    description: "Keyboard-first Tally-style counter with oldest-first fee allocation",
    group: "collection",
    module: "fees",
    keywords: "rapid pos tally fast collect fee keyboard f2 f8"
  },
  {
    href: "/admin/finance/collections",
    label: "Day-wise Collections",
    description: "Daily fee collection register and teller totals",
    group: "collection",
    module: "fees",
    keywords: "daily collections register cashier daybook"
  },
  {
    href: "/admin/fee-challans",
    label: "Fee Challans",
    description: "Generate, print & reconcile student fee challans",
    group: "collection",
    module: "fees",
    keywords: "challan voucher print bank slip"
  },
  {
    href: "/admin/finance/invoices",
    label: "Invoices",
    description: "Manage billing invoices & itemized fee demand bills",
    group: "collection",
    module: "fees",
    keywords: "invoice billing demand note"
  },
  {
    href: "/admin/finance/installments",
    label: "Installment Plans",
    description: "Track term & installment payment schedules per student",
    group: "collection",
    module: "fees",
    keywords: "installment split term emi schedule"
  },
  {
    href: "/admin/fee-concessions",
    label: "Fee Concessions",
    description: "Discount approvals, scholarships & commitment adjustments",
    group: "collection",
    module: "fees",
    keywords: "concession discount scholarship waiver"
  },
  {
    href: "/admin/fee-structures",
    label: "Fee Structures",
    description: "Configure class-wise annual tuition, transport & annual heads",
    group: "collection",
    module: "fees",
    keywords: "fee structure tuition class setup heads"
  },
  {
    href: "/admin/fee-fine-rules",
    label: "Fine Rules",
    description: "Configure late fee penalty rules and grace periods",
    group: "collection",
    module: "fees",
    keywords: "fine late penalty rule grace"
  },
  {
    href: "/admin/finance/dues",
    label: "Dues & Due Slips",
    description: "Class-wise pending dues list and printable due slips",
    group: "dues",
    module: "fees",
    keywords: "pending dues due slips balance unpaid"
  },
  {
    href: "/admin/finance/defaulters",
    label: "Fee Defaulters",
    description: "Overdue student accounts filtered by aging & class",
    group: "dues",
    module: "fees",
    keywords: "defaulters overdue pending follow up"
  },
  {
    href: "/admin/finance/statements",
    label: "Student Fee Statements",
    description: "Per-student full fee ledger, paid history & CSV export",
    group: "dues",
    module: "fees",
    keywords: "student statement ledger history passbook"
  },
  {
    href: "/admin/finance/reminders",
    label: "Manual Due Reminders",
    description: "Select students with dues and send one-off reminders now",
    group: "dues",
    module: "fees",
    badge: "Send Now",
    keywords: "manual due reminder whatsapp sms parents send"
  },
  {
    href: "/admin/fee-reminders",
    label: "Auto Reminders (Rules)",
    description: "Automated scheduled reminder workflows, cadence & templates",
    group: "dues",
    module: "fee_reminders",
    badge: "Scheduled",
    keywords: "auto reminders schedule automation rule"
  },
  {
    href: "/admin/fee-reminders/settings",
    label: "Reminder Settings",
    description: "Configure channels, quiet hours & reminder triggers",
    group: "dues",
    module: "fee_reminders",
    keywords: "reminder settings channels whatsapp sms"
  },
  {
    href: "/admin/fee-reminders/history",
    label: "Reminder History",
    description: "Audit trail of sent automated fee reminders",
    group: "dues",
    module: "fee_reminders",
    keywords: "reminder history sent archive"
  },
  {
    href: "/admin/fee-reminders/logs",
    label: "Reminder Delivery Logs",
    description: "Per-recipient delivery status and provider responses",
    group: "dues",
    module: "fee_reminders",
    keywords: "reminder logs delivery status"
  },
  {
    href: "/admin/fee-reminders/retry-queue",
    label: "Reminder Retry Queue",
    description: "Inspect and retry failed automated fee reminders",
    group: "dues",
    module: "fee_reminders",
    keywords: "retry queue failed reminder"
  },
  {
    href: "/admin/finance/banking",
    label: "Bank Book & Accounts",
    description: "Bank accounts, deposits, withdrawals & reconciliations",
    group: "books",
    module: "fees",
    keywords: "bank account deposit withdrawal statement csv"
  },
  {
    href: "/admin/finance/cash-book",
    label: "Cash Book",
    description: "Cash inflow & outflow register by date",
    group: "books",
    module: "fees",
    keywords: "cash book petty cash hand register"
  },
  {
    href: "/admin/finance/ledger",
    label: "General Ledger",
    description: "Unified filterable debit/credit ledger across transactions",
    group: "books",
    module: "fees",
    keywords: "ledger journal entries transactions debit credit"
  },
  {
    href: "/admin/finance/trial-balance",
    label: "Trial Balance",
    description: "Account balances verification summary",
    group: "books",
    module: "fees",
    keywords: "trial balance debit credit summary"
  },
  {
    href: "/admin/finance/profit-loss",
    label: "Profit & Loss",
    description: "Income vs. expenditure performance statement",
    group: "books",
    module: "fees",
    keywords: "profit loss income statement p&l"
  },
  {
    href: "/admin/fee-reports",
    label: "Fee Reports",
    description: "Dedicated fee collection & concession analytical reports",
    group: "books",
    module: "fees",
    keywords: "fee reports class wise export analysis"
  },
  {
    href: "/admin/finance/expenses",
    label: "Expenses",
    description: "Record and track institutional vouchers & operating expenses",
    group: "operations",
    module: "fees",
    keywords: "expense voucher spend outflow bill"
  },
  {
    href: "/admin/finance/vendors",
    label: "Vendors",
    description: "Supplier directory & vendor contact management",
    group: "operations",
    module: "fees",
    keywords: "vendors supplier directory bills"
  },
  {
    href: "/admin/finance/payables",
    label: "Payables",
    description: "Pending vendor bills & outgoing payment obligations",
    group: "operations",
    module: "fees",
    keywords: "payables vendor dues bills owed"
  },
  {
    href: "/admin/finance/receivables",
    label: "Receivables",
    description: "Expected inflows & non-tuition amounts receivable",
    group: "operations",
    module: "fees",
    keywords: "receivables pending inflows recovery"
  },
  {
    href: "/admin/finance/branch-accounts",
    label: "Branch Accounts",
    description: "Branch-wise collections, expenses & campus balances",
    group: "operations",
    module: "fees",
    keywords: "branch accounts campus multi branch ledger"
  },
  {
    href: "/admin/finance/carry-forward",
    label: "Carry Forward",
    description: "Roll over prior-year unpaid balances to the new academic year",
    group: "operations",
    module: "fees",
    keywords: "carry forward rollover arrears balance"
  },
  {
    href: "/admin/finance/fee-audit",
    label: "Fee Integrity Audit",
    description: "Reconcile payments, receipts & fee summaries with 1-click repair",
    group: "operations",
    module: "fees",
    keywords: "fee audit reconciliation mismatch missing receipt ledger integrity"
  },
  {
    href: "/admin/finance/fee-imports",
    label: "Fee Import Hub",
    description: "Three-track CSV / Excel import with dry-run preview & validation",
    group: "operations",
    module: "fees",
    keywords: "fee import excel csv opening balance bulk collections concessions"
  },
  {
    href: "/admin/finance/deleted-bills",
    label: "Deleted & Cancelled Bills",
    description: "Audit log of voided receipts and cancelled financial records",
    group: "operations",
    module: "fees",
    keywords: "deleted cancelled void receipts audit"
  }
];
