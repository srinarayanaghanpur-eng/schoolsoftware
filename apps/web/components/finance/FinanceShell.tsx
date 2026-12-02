"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2 } from "lucide-react";
import { useOptionalActiveSchool } from "@/components/ActiveSchoolContext";
import { useAdminSession } from "@/components/AdminSessionContext";
import { isAdminHrefEnabled } from "@/lib/portalConfig";
import { isRoleAllowedForPath } from "@/lib/routeAccess";
import { usePortalConfig } from "@/lib/usePortalConfig";

const SHELL_NAV_LINKS = [
  { href: "/admin/finance", label: "Overview" },
  { href: "/admin/payments", label: "Collect & Receipts" },
  { href: "/admin/finance/dues", label: "Dues" },
  { href: "/admin/finance/defaulters", label: "Defaulters" },
  { href: "/admin/fee-concessions", label: "Concessions" },
  { href: "/admin/finance/banking", label: "Bank Book" },
  { href: "/admin/finance/cash-book", label: "Cash Book" },
  { href: "/admin/finance/ledger", label: "Ledger" },
  { href: "/admin/finance/expenses", label: "Expenses" },
  { href: "/admin/finance/branch-accounts", label: "Branches" }
] as const;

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
  const pathname = usePathname();
  const { role, permissions } = useAdminSession();
  const { config: portalConfig } = usePortalConfig(Boolean(role));
  const { activeBranch, activeSchool } = useOptionalActiveSchool();
  const scopeName = activeBranch?.name || activeSchool?.name || "";

  const visibleLinks = SHELL_NAV_LINKS.filter(
    (item) => isAdminHrefEnabled(item.href, portalConfig) && isRoleAllowedForPath(item.href, role, permissions)
  );

  return (
    <section className="mx-auto w-full max-w-[1480px] min-w-0 space-y-5 overflow-hidden px-4 py-5 pb-24 sm:px-6 lg:px-8">
      <div className="rounded-2xl border border-border bg-card/90 shadow-sm backdrop-blur">
        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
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

        {/* Persistent Finance Sub-Nav Strip */}
        {visibleLinks.length > 0 && (
          <nav
            aria-label="Finance workspaces"
            className="flex items-center gap-1.5 overflow-x-auto border-t border-border/80 bg-muted/30 px-4 py-2 sm:px-5"
            style={{ scrollbarWidth: "none" }}
          >
            {visibleLinks.map((link) => {
              const active =
                link.href === "/admin/finance"
                  ? pathname === "/admin/finance"
                  : pathname?.startsWith(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-extrabold transition ${
                    active
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:bg-card hover:text-foreground"
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>
        )}
      </div>
      {children}
    </section>
  );
}
