"use client";

import type { ReactNode } from "react";

export function FinanceActionBar({
  actions
}: {
  actions: { label: string; icon: ReactNode; onClick: () => void; primary?: boolean; disabled?: boolean }[];
}) {
  return (
    <div className="flex flex-wrap gap-2.5">
      {actions.map((a) => (
        <button
          key={a.label}
          type="button"
          onClick={a.onClick}
          disabled={a.disabled}
          className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold transition-all active:scale-[0.98] sm:text-sm ${
            a.primary
              ? "bg-primary text-primary-foreground shadow-sm hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
              : "border border-border bg-card text-foreground shadow-sm hover:border-primary/40 hover:bg-muted/60 disabled:cursor-not-allowed disabled:opacity-50"
          }`}
        >
          {a.icon}
          {a.label}
        </button>
      ))}
    </div>
  );
}
