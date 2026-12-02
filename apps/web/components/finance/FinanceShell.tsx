"use client";

import type { ReactNode } from "react";
import { Building2 } from "lucide-react";
import { useOptionalActiveSchool } from "@/components/ActiveSchoolContext";

export function FinanceShell({
  children,
  title,
  description,
  action
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const { activeBranch, activeSchool } = useOptionalActiveSchool();
  const scopeName = activeBranch?.name || activeSchool?.name || "";

  return (
    <section className="mx-auto w-full max-w-[1480px] min-w-0 space-y-5 overflow-hidden px-4 py-5 pb-24 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card/85 p-4 shadow-sm backdrop-blur sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="truncate text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">{title}</h1>
            {scopeName && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-2.5 py-0.5 text-[11px] font-extrabold text-primary">
                <Building2 size={12} />
                {scopeName}
              </span>
            )}
          </div>
          {description && <p className="mt-1 text-sm font-medium text-muted-foreground">{description}</p>}
        </div>
        {action && <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div>}
      </div>
      {children}
    </section>
  );
}
