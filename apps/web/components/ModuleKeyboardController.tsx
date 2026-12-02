"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Keyboard } from "lucide-react";
import { printCurrentPage } from "@/lib/desktopBridge";

export type KeyboardTarget = {
  key: string;
  label: string;
  href: string;
};

type SurfaceKind = "admin" | "portal" | "teacher";

const ADMIN_G_TARGETS: KeyboardTarget[] = [
  { key: "d", label: "Dashboard", href: "/admin/dashboard" },
  { key: "e", label: "ERP Explorer", href: "/admin/explore" },
  { key: "s", label: "Students", href: "/admin/students" },
  { key: "a", label: "Student Attendance", href: "/admin/student-attendance" },
  { key: "t", label: "Staff Attendance", href: "/admin/attendance" },
  { key: "f", label: "Collect Fee", href: "/admin/payments" },
  { key: "o", label: "Finance Overview", href: "/admin/finance" },
  { key: "u", label: "Dues & Slips", href: "/admin/finance/dues" },
  { key: "p", label: "Salary & Payroll", href: "/admin/salary" },
  { key: "k", label: "Exams", href: "/admin/exams" },
  { key: "r", label: "Reports", href: "/admin/reports" },
  { key: "n", label: "Notices", href: "/admin/notices" },
  { key: "m", label: "SMS & WhatsApp", href: "/admin/communications" },
  { key: "b", label: "Transport", href: "/admin/transport" },
  { key: "x", label: "Setup & Masters", href: "/admin/masters" },
  { key: ",", label: "Settings", href: "/admin/settings" }
];

const PORTAL_G_TARGETS: KeyboardTarget[] = [
  { key: "d", label: "Dashboard", href: "/portal" },
  { key: "a", label: "Attendance", href: "/portal/attendance" },
  { key: "h", label: "Homework", href: "/portal/homework" },
  { key: "f", label: "Fees", href: "/portal/fees" },
  { key: "e", label: "Exams", href: "/portal/exams" },
  { key: "n", label: "Notices", href: "/portal/notices" },
  { key: "b", label: "Transport", href: "/portal/transport" }
];

const TEACHER_G_TARGETS: KeyboardTarget[] = [
  { key: "d", label: "Dashboard", href: "/teacher/dashboard" },
  { key: "h", label: "Homework", href: "/teacher/homework" },
  { key: "c", label: "My Classes", href: "/teacher/assignments" },
  { key: "a", label: "Attendance", href: "/teacher/attendance" },
  { key: "l", label: "Lesson Plans", href: "/teacher/lesson-plans" },
  { key: "p", label: "Salary", href: "/teacher/salary" }
];

export const ZEN_MODE_EVENT = "snhs-toggle-zen-mode";
export const OPEN_SHORTCUTS_HELP_EVENT = "snhs-open-shortcuts-help";

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

function isVisibleElement(el: HTMLElement | null): el is HTMLElement {
  if (!el) return false;
  if (el.offsetParent === null && window.getComputedStyle(el).position !== "fixed") return false;
  if (el instanceof HTMLButtonElement || el instanceof HTMLInputElement || el instanceof HTMLSelectElement) {
    if (el.disabled) return false;
  }
  return true;
}

function topDialog(): HTMLElement | null {
  const dialogs = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).filter(isVisibleElement);
  return dialogs.length > 0 ? dialogs[dialogs.length - 1] : null;
}

function activeScopeRoot(): HTMLElement | null {
  return topDialog() ?? document.querySelector<HTMLElement>("#main-content") ?? document.querySelector<HTMLElement>("main") ?? document.body;
}

function normalizedLabel(el: HTMLElement): string {
  return (el.innerText || el.getAttribute("aria-label") || el.getAttribute("title") || "").replace(/\s+/g, " ").trim();
}

function findPrimaryNewButton(root: HTMLElement): HTMLElement | null {
  const candidates = Array.from(root.querySelectorAll<HTMLElement>("button, a[href]")).filter(isVisibleElement);
  const newPattern = /^(?:\+\s*)?(add|new|create|collect|issue|declare|record|compose|generate)\b/i;
  const explicitMatch = candidates.find((el) => newPattern.test(normalizedLabel(el)));
  if (explicitMatch) return explicitMatch;
  return candidates.find((el) => el.classList.contains("btn-primary")) ?? null;
}

function findPageSearchInput(root: HTMLElement): HTMLInputElement | null {
  const inputs = Array.from(root.querySelectorAll<HTMLInputElement>("input")).filter((input) => {
    if (!isVisibleElement(input)) return false;
    if (["hidden", "checkbox", "radio", "date", "time", "month", "file", "number"].includes(input.type)) return false;
    const hint = `${input.type} ${input.placeholder} ${input.getAttribute("aria-label") ?? ""}`.toLowerCase();
    return input.type === "search" || hint.includes("search") || hint.includes("filter") || hint.includes("admission");
  });
  return inputs[0] ?? null;
}

function triggerFormSave(): string | null {
  const dialog = topDialog();
  const activeEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const activeForm = activeEl?.closest("form");
  if (activeForm && isVisibleElement(activeForm)) {
    activeForm.requestSubmit();
    return "Form submitted";
  }

  const root = dialog ?? activeScopeRoot();
  if (!root) return null;

  const visibleForms = Array.from(root.querySelectorAll<HTMLFormElement>("form")).filter(isVisibleElement);
  if (visibleForms.length === 1) {
    visibleForms[0].requestSubmit();
    return "Form saved";
  }

  const savePattern = /\b(save|submit|update|record|generate|create|apply|post|send|confirm)\b/i;
  const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>("button")).filter(isVisibleElement);
  const primary =
    buttons.find((b) => b.classList.contains("btn-primary") && savePattern.test(normalizedLabel(b))) ??
    buttons.find((b) => savePattern.test(normalizedLabel(b)));
  if (primary) {
    primary.click();
    return normalizedLabel(primary) || "Saved";
  }
  return null;
}

function cycleModuleTab(direction: 1 | -1): string | null {
  const main = document.querySelector<HTMLElement>("#main-content") ?? document.querySelector<HTMLElement>("main");
  if (main) {
    const tabContainers = Array.from(
      main.querySelectorAll<HTMLElement>('[role="tablist"], nav[aria-label*="navigation" i], .border-b')
    ).filter(isVisibleElement);
    for (const container of tabContainers) {
      const tabs = Array.from(container.querySelectorAll<HTMLElement>('a[href], button, [role="tab"]')).filter(isVisibleElement);
      if (tabs.length < 2) continue;
      const activeIdx = tabs.findIndex(
        (tab) =>
          tab.getAttribute("aria-current") === "page" ||
          tab.getAttribute("aria-selected") === "true" ||
          tab.className.includes("bg-primary") ||
          tab.className.includes("bg-[#3033a1]") ||
          tab.className.includes("border-[#4748a9]") ||
          tab.className.includes("border-[#2563eb]")
      );
      if (activeIdx !== -1) {
        const nextIdx = (activeIdx + direction + tabs.length) % tabs.length;
        const target = tabs[nextIdx];
        target.click();
        target.focus();
        return normalizedLabel(target) || "Switched tab";
      }
    }
  }

  // Fallback: cycle visible Contextual Subnav items in the left sub-sidebar
  const subnav = document.querySelector<HTMLElement>('aside:not([aria-hidden="true"]) nav[aria-label$="navigation"]');
  if (subnav) {
    const links = Array.from(subnav.querySelectorAll<HTMLAnchorElement>("a[href]")).filter(isVisibleElement);
    if (links.length >= 2) {
      const currentIdx = links.findIndex((link) => link.getAttribute("aria-current") === "page");
      const baseIdx = currentIdx === -1 ? 0 : currentIdx;
      const next = links[(baseIdx + direction + links.length) % links.length];
      next.click();
      return normalizedLabel(next) || "Switched screen";
    }
  }
  return null;
}

function getVisibleTableRows(): HTMLTableRowElement[] {
  const root = activeScopeRoot();
  if (!root) return [];
  return Array.from(root.querySelectorAll<HTMLTableRowElement>("tbody tr")).filter((row) => {
    if (!isVisibleElement(row)) return false;
    const text = (row.innerText || "").trim().toLowerCase();
    if (!text) return false;
    if (row.cells.length === 1 && (text.includes("loading") || text.startsWith("no ") || text.includes("nothing "))) {
      return false;
    }
    return true;
  });
}

function clearRowHighlights() {
  document.querySelectorAll<HTMLElement>('[data-kbd-active="true"]').forEach((el) => {
    el.removeAttribute("data-kbd-active");
  });
}

function activateSelectedRow(row: HTMLTableRowElement): string | null {
  const link = row.querySelector<HTMLAnchorElement>("a[href]");
  if (link && isVisibleElement(link)) {
    link.click();
    return normalizedLabel(link) || "Opened";
  }
  const btn = row.querySelector<HTMLButtonElement>("button:not([disabled])");
  if (btn && isVisibleElement(btn)) {
    btn.click();
    return normalizedLabel(btn) || "Action triggered";
  }
  row.click();
  return row.hasAttribute("tabindex") ? "Opened row" : null;
}

export function ModuleKeyboardController({
  surface,
  isTargetAllowed
}: {
  surface: SurfaceKind;
  isTargetAllowed?: (href: string) => boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [chordOpen, setChordOpen] = useState(false);
  const [hudNotice, setHudNotice] = useState<string | null>(null);
  const chordTimerRef = useRef<number | null>(null);
  const hudTimerRef = useRef<number | null>(null);
  const rowIndexRef = useRef<number>(-1);

  const gTargets = useMemo(() => {
    const base = surface === "teacher" ? TEACHER_G_TARGETS : surface === "portal" ? PORTAL_G_TARGETS : ADMIN_G_TARGETS;
    return isTargetAllowed ? base.filter((t) => isTargetAllowed(t.href)) : base;
  }, [isTargetAllowed, surface]);

  const showHud = (message: string) => {
    setHudNotice(message);
    if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    hudTimerRef.current = window.setTimeout(() => setHudNotice(null), 1600);
  };

  useEffect(() => {
    rowIndexRef.current = -1;
    clearRowHighlights();
    setChordOpen(false);
  }, [pathname]);

  useEffect(() => {
    const closeChord = () => {
      setChordOpen(false);
      if (chordTimerRef.current) {
        window.clearTimeout(chordTimerRef.current);
        chordTimerRef.current = null;
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      const modifier = event.ctrlKey || event.metaKey;
      const lowerKey = event.key.toLowerCase();

      // Ctrl+S / Cmd+S / Alt+S works even while typing inside inputs/selects/textareas.
      if ((modifier || event.altKey) && !event.shiftKey && lowerKey === "s") {
        event.preventDefault();
        closeChord();
        const label = triggerFormSave();
        if (label) showHud(`Ctrl+S · ${label}`);
        return;
      }

      // Alt+P triggers on-page print or desktop/browser print anywhere.
      if (event.altKey && !modifier && !event.shiftKey && lowerKey === "p") {
        event.preventDefault();
        closeChord();
        const root = activeScopeRoot();
        const printBtn = root
          ? Array.from(root.querySelectorAll<HTMLButtonElement>("button")).find(
              (btn) => isVisibleElement(btn) && /^print\b/i.test(normalizedLabel(btn))
            )
          : undefined;
        if (printBtn) {
          printBtn.click();
          showHud("Alt+P · Print");
        } else {
          void printCurrentPage();
        }
        return;
      }

      // Allow Alt+N and Alt+F even when cursor sits in an input field.
      if (event.altKey && !modifier && !event.shiftKey && lowerKey === "n") {
        if (topDialog()) return;
        const root = activeScopeRoot();
        const btn = root ? findPrimaryNewButton(root) : null;
        if (btn) {
          event.preventDefault();
          closeChord();
          btn.click();
          showHud(`Alt+N · ${normalizedLabel(btn) || "New"}`);
        }
        return;
      }

      if (event.altKey && !modifier && !event.shiftKey && lowerKey === "f") {
        const root = activeScopeRoot();
        const searchInput = root ? findPageSearchInput(root) : null;
        if (searchInput) {
          event.preventDefault();
          closeChord();
          searchInput.focus();
          searchInput.select();
          showHud("Alt+F · Filter focused");
        }
        return;
      }

      if (event.altKey && !modifier && (event.key === "[" || event.key === "]")) {
        event.preventDefault();
        closeChord();
        const switched = cycleModuleTab(event.key === "]" ? 1 : -1);
        if (switched) showHud(switched);
        return;
      }

      if (event.altKey && !modifier && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
        const rows = getVisibleTableRows();
        if (rows.length > 0) {
          event.preventDefault();
          closeChord();
          const dir = event.key === "ArrowDown" ? 1 : -1;
          const nextIdx =
            rowIndexRef.current < 0
              ? dir > 0
                ? 0
                : rows.length - 1
              : (rowIndexRef.current + dir + rows.length) % rows.length;
          rowIndexRef.current = nextIdx;
          clearRowHighlights();
          const targetRow = rows[nextIdx];
          targetRow.setAttribute("data-kbd-active", "true");
          targetRow.scrollIntoView({ block: "nearest" });
          showHud(`Row ${nextIdx + 1} of ${rows.length} (Enter to open)`);
        }
        return;
      }

      // Skip all single-key module shortcuts while typing in inputs or when Ctrl/Meta is held.
      if (modifier || event.altKey) return;
      if (isEditableElement(event.target)) return;

      // Active `G` chord navigation: G then target key.
      if (chordOpen) {
        if (event.key === "Escape") {
          event.preventDefault();
          closeChord();
          return;
        }
        const match = gTargets.find((t) => t.key === lowerKey);
        closeChord();
        if (match) {
          event.preventDefault();
          router.push(match.href);
        }
        return;
      }

      if (event.key === "Escape") {
        if (rowIndexRef.current !== -1) {
          rowIndexRef.current = -1;
          clearRowHighlights();
          return;
        }
        const dialog = topDialog();
        if (dialog) {
          const closeBtn = Array.from(dialog.querySelectorAll<HTMLButtonElement>("button")).find(
            (btn) => isVisibleElement(btn) && /^(close|cancel|dismiss)$/i.test(normalizedLabel(btn))
          );
          if (closeBtn) closeBtn.click();
        }
        return;
      }

      // Never steal keys inside an open modal dialog (like Search Palette or Help).
      if (topDialog()) return;

      if (lowerKey === "g" && !event.shiftKey) {
        event.preventDefault();
        setChordOpen(true);
        if (chordTimerRef.current) window.clearTimeout(chordTimerRef.current);
        chordTimerRef.current = window.setTimeout(() => setChordOpen(false), 1800);
        return;
      }

      if (lowerKey === "n" && !event.shiftKey) {
        const root = activeScopeRoot();
        const btn = root ? findPrimaryNewButton(root) : null;
        if (btn) {
          event.preventDefault();
          btn.click();
          showHud(`N · ${normalizedLabel(btn) || "New"}`);
        }
        return;
      }

      if (lowerKey === "f" && !event.shiftKey) {
        const root = activeScopeRoot();
        const searchInput = root ? findPageSearchInput(root) : null;
        if (searchInput) {
          event.preventDefault();
          searchInput.focus();
          searchInput.select();
          showHud("F · Filter");
        }
        return;
      }

      if (lowerKey === "z" && !event.shiftKey && surface !== "teacher") {
        event.preventDefault();
        window.dispatchEvent(new Event(ZEN_MODE_EVENT));
        showHud("Z · Toggled module focus mode");
        return;
      }

      if ((event.key === "[" || event.key === "]") && !event.shiftKey) {
        const switched = cycleModuleTab(event.key === "]" ? 1 : -1);
        if (switched) {
          event.preventDefault();
          showHud(switched);
        }
        return;
      }

      if ((lowerKey === "j" || lowerKey === "k") && !event.shiftKey) {
        const rows = getVisibleTableRows();
        if (rows.length > 0) {
          event.preventDefault();
          const dir = lowerKey === "j" ? 1 : -1;
          const nextIdx =
            rowIndexRef.current < 0
              ? dir > 0
                ? 0
                : rows.length - 1
              : (rowIndexRef.current + dir + rows.length) % rows.length;
          rowIndexRef.current = nextIdx;
          clearRowHighlights();
          const targetRow = rows[nextIdx];
          targetRow.setAttribute("data-kbd-active", "true");
          targetRow.scrollIntoView({ block: "nearest" });
          showHud(`Row ${nextIdx + 1}/${rows.length} · Enter to open`);
        }
        return;
      }

      if (event.key === "Enter" && rowIndexRef.current >= 0) {
        if (event.target instanceof HTMLButtonElement || event.target instanceof HTMLAnchorElement) return;
        const activeRow = document.querySelector<HTMLTableRowElement>('tbody tr[data-kbd-active="true"]');
        if (activeRow) {
          event.preventDefault();
          const msg = activateSelectedRow(activeRow);
          if (msg) showHud(msg);
        }
        return;
      }

      if (lowerKey === "r" && !event.shiftKey) {
        const root = activeScopeRoot();
        const refreshBtn = root
          ? Array.from(root.querySelectorAll<HTMLButtonElement>("button")).find(
              (btn) => isVisibleElement(btn) && /\b(refresh|reload|retry)\b/i.test(normalizedLabel(btn))
            )
          : undefined;
        if (refreshBtn) {
          event.preventDefault();
          refreshBtn.click();
          showHud("R · Refreshed");
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (chordTimerRef.current) window.clearTimeout(chordTimerRef.current);
      if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    };
  }, [chordOpen, gTargets, router, surface]);

  if (!chordOpen && !hudNotice) return null;

  return (
    <div className="fixed bottom-16 right-4 z-[180] max-w-md print:hidden md:bottom-5">
      {chordOpen ? (
        <div className="rounded-2xl border border-border bg-popover/95 p-3 text-popover-foreground shadow-2xl backdrop-blur">
          <div className="mb-2 flex items-center justify-between gap-4 border-b border-border pb-1.5">
            <span className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-primary">
              <Keyboard size={13} /> Go to module…
            </span>
            <span className="text-[10px] font-bold text-muted-foreground">Esc to cancel</span>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1">
            {gTargets.map((target) => (
              <button
                key={target.key}
                type="button"
                onClick={() => {
                  setChordOpen(false);
                  router.push(target.href);
                }}
                className="flex items-center gap-2 rounded-lg px-1.5 py-1 text-left text-xs font-semibold text-foreground transition hover:bg-muted"
              >
                <kbd className="shortcut-key min-w-[20px] text-center uppercase">{target.key}</kbd>
                <span className="truncate">{target.label}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="inline-flex items-center gap-2 rounded-xl border border-border bg-popover/95 px-3 py-2 text-xs font-extrabold text-popover-foreground shadow-xl backdrop-blur">
          <Keyboard size={14} className="text-primary" />
          <span>{hudNotice}</span>
        </div>
      )}
    </div>
  );
}
