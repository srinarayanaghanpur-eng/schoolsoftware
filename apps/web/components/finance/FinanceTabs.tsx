"use client";

export function FinanceTabs({
  tabs,
  active,
  onChange
}: {
  tabs: { id: string; label: string }[];
  active: string;
  onChange: (id: string) => void;
}) {
  return (
    <div
      className="flex gap-1.5 overflow-x-auto rounded-2xl border border-border bg-card p-1.5 shadow-sm"
      role="tablist"
      style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
    >
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={active === tab.id}
          className={`shrink-0 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-extrabold transition sm:text-sm ${
            active === tab.id
              ? "bg-primary text-primary-foreground shadow-sm"
              : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
          }`}
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export const FINANCE_TABS = [
  { id: "overview", label: "Overview" },
  { id: "suite", label: "All Finance Modules" },
  { id: "collection", label: "Fee Collection" },
  { id: "payments", label: "Payments" },
  { id: "dues", label: "Dues" },
  { id: "expenses", label: "Expenses" },
  { id: "settlements", label: "Settlements" },
  { id: "receipts", label: "Receipts" },
  { id: "transfers", label: "Bank Transfers" }
];
