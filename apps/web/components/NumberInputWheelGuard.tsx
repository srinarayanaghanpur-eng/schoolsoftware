"use client";

import { useEffect } from "react";

/**
 * Prevents mouse-wheel scrolling over a focused `<input type="number">` from
 * incrementing/decrementing its value across the entire web application.
 */
export function NumberInputWheelGuard() {
  useEffect(() => {
    const handleWheel = (event: WheelEvent) => {
      const active = document.activeElement;
      if (active instanceof HTMLInputElement && active.type === "number" && event.target === active) {
        active.blur();
      }
    };

    window.addEventListener("wheel", handleWheel, { passive: true, capture: true });
    return () => {
      window.removeEventListener("wheel", handleWheel, { capture: true });
    };
  }, []);

  return null;
}
