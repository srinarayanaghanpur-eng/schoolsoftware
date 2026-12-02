"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { BrandLoader } from "@/components/BrandLoader";
import { isPortalPathEnabled } from "@/lib/portalConfig";
import { usePortalConfig } from "@/lib/usePortalConfig";

export function TeacherPortalGuard({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { config, loaded } = usePortalConfig();

  if (!loaded) {
    return <BrandLoader message="Checking teacher portal access…" />;
  }

  if (!isPortalPathEnabled(pathname, config)) {
    return (
      <section className="mx-auto max-w-2xl p-6 md:p-10">
        <div className="card flex items-start gap-4 p-5">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#ffebed] text-[#d84d5b] dark:bg-red-950/50 dark:text-red-400">
            <ShieldAlert size={22} />
          </span>
          <div>
            <h2 className="text-lg font-extrabold text-foreground">Teacher portal feature disabled</h2>
            <p className="mt-1 text-sm font-medium text-muted-foreground">
              This portal or tab has been turned off by the school administration.
            </p>
          </div>
        </div>
      </section>
    );
  }

  return <>{children}</>;
}
