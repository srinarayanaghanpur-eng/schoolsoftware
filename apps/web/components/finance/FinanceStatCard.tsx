"use client";

import type { ReactNode } from "react";

export function FinanceStatCard({
  icon,
  label,
  value,
  subtext,
  bgClass = "bg-card",
  borderClass = "border-border"
}: {
  icon: ReactNode;
  label: string;
  value: string;
  subtext?: string;
  bgClass?: string;
  borderClass?: string;
}) {
  return (
    <div
      className={`rounded-2xl border ${borderClass} ${bgClass} p-4 shadow-sm transition-shadow hover:shadow-md dark:border-border dark:bg-card`}
    >
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-border/60 bg-background text-primary shadow-sm">
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">{label}</p>
          <p className="mt-1 text-xl font-extrabold leading-tight tracking-tight text-foreground tabular-nums [overflow-wrap:anywhere]">
            {value}
          </p>
          {subtext && <p className="mt-0.5 text-xs font-medium text-muted-foreground">{subtext}</p>}
        </div>
      </div>
    </div>
  );
}
