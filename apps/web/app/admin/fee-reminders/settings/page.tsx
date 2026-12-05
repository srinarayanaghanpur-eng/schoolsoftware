"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

export default function AutoReminderSettingsRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/admin/communications?tab=openwa");
  }, [router]);

  return (
    <div className="p-8 text-center text-sm font-semibold text-muted-foreground">
      Redirecting to Unified Messaging &amp; Gateway Config…
    </div>
  );
}
