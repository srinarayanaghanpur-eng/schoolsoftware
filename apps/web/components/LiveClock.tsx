"use client";

import { Clock3 } from "lucide-react";
import { useEffect, useState } from "react";

/**
 * Live wall-clock that ticks every second (IST). Renders nothing until mounted
 * so server and client markup match (avoids hydration mismatch).
 */
export function LiveClock({ className = "", tone = "light" }: { className?: string; tone?: "light" | "dark" }) {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const time = now
    ? now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true })
    : "--:--:--";

  const wrap =
    tone === "dark"
      ? "border-white/15 bg-white/10 text-white"
      : "border-border bg-card text-foreground";
  const iconTone = tone === "dark" ? "bg-[#f7c548] text-[#282a79]" : "bg-accent text-accent-foreground";

  return (
    <div className={`inline-flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-xl border px-3 py-1.5 ${wrap} ${className}`}>
      <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg ${iconTone}`}>
        <Clock3 size={15} />
      </span>
      <span className="whitespace-nowrap font-mono text-sm font-extrabold tabular-nums tracking-tight">{time}</span>
    </div>
  );
}
