"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

export default function FinanceRemindersRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/admin/finance/dues");
  }, [router]);

  return (
    <div className="p-8 text-center text-sm font-semibold text-muted-foreground">
      Redirecting to Unified Dues &amp; Reminders…
    </div>
  );
}
