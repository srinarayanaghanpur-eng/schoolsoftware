"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Smartphone } from "lucide-react";
import { SCHOOL_CONTACT } from "@sri-narayana/shared";
import { useAuth } from "@/components/AuthProvider";
import { isDesktopApp } from "@/lib/desktopBridge";

export function UseMobileAppClient() {
  const router = useRouter();
  const { status, role, signOutAndClear } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const [driverDetected, setDriverDetected] = useState(false);
  const [desktopApp, setDesktopApp] = useState(false);
  const clearedDriverRef = useRef(false);

  useEffect(() => {
    setDesktopApp(isDesktopApp());
    const params = new URLSearchParams(window.location.search);
    if (params.get("role") === "driver") {
      setDriverDetected(true);
    }
  }, []);

  // Automatically clear any persisted Firebase driver session on desktop/web so
  // reopening the software later lands cleanly on /login instead of trapping the user here.
  useEffect(() => {
    if (status === "authenticated" && role === "driver" && !clearedDriverRef.current) {
      clearedDriverRef.current = true;
      setDriverDetected(true);
      void signOutAndClear();
    }
  }, [role, signOutAndClear, status]);

  const handleBackToLogin = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOutAndClear();
    } finally {
      router.replace("/login?loggedOut=1");
    }
  };

  return (
    <main className="grid min-h-screen place-items-center bg-background p-6 text-foreground">
      <div className="card w-full max-w-md space-y-5 p-7 shadow-xl">
        <div className="flex items-center justify-between">
          <span className="text-xs font-extrabold uppercase tracking-[0.2em] text-primary">
            NarayanaOS
          </span>
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary">
            <Smartphone size={20} />
          </span>
        </div>

        <div className="space-y-2">
          <h1 className="text-2xl font-extrabold tracking-tight text-foreground">
            {driverDetected ? "Driver portal is mobile-only" : "This dashboard is built for a computer"}
          </h1>
          <p className="text-sm font-medium leading-relaxed text-muted-foreground">
            {driverDetected
              ? `Driver trip tracking, boarding, and live GPS sharing run exclusively in the NarayanaOS mobile app${desktopApp ? " (not in the desktop software)" : ""}.`
              : `Open NarayanaOS on a desktop or laptop to manage attendance, fees, exams, and reports for ${SCHOOL_CONTACT.name}.`}
          </p>
          <p className="text-sm font-medium leading-relaxed text-muted-foreground">
            {driverDetected
              ? "Your driver session has been cleared on this device so reopening the software will return to the login screen."
              : "On a phone, please use the NarayanaOS mobile app."}
          </p>
        </div>

        <div className="border-t border-border pt-4">
          <button
            type="button"
            onClick={() => void handleBackToLogin()}
            disabled={signingOut}
            className="btn-primary flex w-full items-center justify-center gap-2"
          >
            <LogOut size={16} />
            {signingOut ? "Returning to login…" : "Sign out & switch account"}
          </button>
          <p className="mt-3 text-center text-xs font-medium text-muted-foreground">
            Received a receipt or report link on WhatsApp? Open that link directly — shared documents still work on this device.
          </p>
        </div>
      </div>
    </main>
  );
}
