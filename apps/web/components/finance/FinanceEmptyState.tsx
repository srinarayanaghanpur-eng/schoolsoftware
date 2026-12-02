"use client";

import type { ReactNode } from "react";

export function FinanceEmptyState({
  icon,
  title,
  description,
  action
}: {
  icon: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border bg-card p-10 text-center shadow-sm">
      <span className="grid h-14 w-14 place-items-center rounded-2xl bg-muted/70 text-muted-foreground">{icon}</span>
      <h3 className="text-base font-extrabold text-foreground">{title}</h3>
      {description && <p className="max-w-md text-sm font-medium text-muted-foreground">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
