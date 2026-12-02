"use client";

import { useEffect, useState } from "react";
import { SCHOOL_CONTACT } from "@sri-narayana/shared";

export default function AppLoader({ message = "Loading your dashboard..." }: { message?: string }) {
  const [showFallback, setShowFallback] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setShowFallback(true), 8000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4 text-foreground">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-xl bg-primary text-lg font-extrabold text-primary-foreground">
          {SCHOOL_CONTACT.name.trim().charAt(0).toUpperCase() || "N"}
        </div>

        <h1 className="text-xl font-bold text-foreground">
          NarayanaOS
        </h1>
        <p className="mt-1 text-xs font-semibold text-muted-foreground">
          {SCHOOL_CONTACT.name}
        </p>

        <p className="mt-2 text-sm font-medium text-muted-foreground">
          {message}
        </p>

        <div className="mt-6 flex items-center justify-center gap-2">
          <span className="h-2.5 w-2.5 animate-bounce rounded-full bg-primary"></span>
          <span className="h-2.5 w-2.5 animate-bounce rounded-full bg-primary [animation-delay:150ms]"></span>
          <span className="h-2.5 w-2.5 animate-bounce rounded-full bg-primary [animation-delay:300ms]"></span>
        </div>

        {showFallback && (
          <p className="mt-6 text-xs text-amber-600 dark:text-amber-400">
            Still loading? Please check your internet or refresh.
          </p>
        )}

        {!showFallback && (
          <p className="mt-6 text-xs text-muted-foreground">
            Please wait, we are preparing your workspace.
          </p>
        )}
      </div>
    </div>
  );
}
