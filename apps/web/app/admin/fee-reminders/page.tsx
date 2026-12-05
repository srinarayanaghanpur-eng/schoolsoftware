"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

export default function AutoRemindersRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/admin/finance/dues?tab=auto");
  }, [router]);

  return (
    <div className="p-8 text-center text-sm font-semibold text-muted-foreground">
      Redirecting to Unified Dues &amp; Auto-Reminder Queue…
    </div>
  );
}
