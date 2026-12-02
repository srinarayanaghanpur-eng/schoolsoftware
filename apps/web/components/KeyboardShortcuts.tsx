"use client";

import clsx from "clsx";
import { CornerDownLeft, Search, UserRound, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { adminApiRequest } from "@/lib/adminApiClient";
import { printCurrentPage } from "@/lib/desktopBridge";

export type ShortcutItem = {
  href: string;
  label: string;
  group: string;
  keywords?: string;
};

type DialogKind = "palette" | "help" | null;

type StudentSearchResult = {
  id: string;
  studentName?: string;
  admissionNumber?: string;
  class?: string;
  section?: string;
};

const RECENT_NAV_KEY = "snhs-recent-nav-v1";
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function isEditableTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

function normalize(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function trapTab(event: KeyboardEvent, container: HTMLElement | null) {
  if (event.key !== "Tab" || !container) return;
  const focusable = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) => element.offsetParent !== null
  );
  if (focusable.length === 0) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

function isVisibleElement(el: HTMLElement | null): el is HTMLElement {
  if (!el) return false;
  return el.offsetParent !== null && !el.hasAttribute("disabled");
}

function focusPageFilterInput() {
  const main = document.getElementById("main-content");
  if (!main) return false;
  const candidate = main.querySelector<HTMLElement>(
    'input[type="search"]:not([disabled]), input[placeholder*="Search" i]:not([disabled]), input[placeholder*="Filter" i]:not([disabled]), select:not([disabled])'
  );
  if (!isVisibleElement(candidate)) return false;
  candidate.focus();
  if (candidate instanceof HTMLInputElement) candidate.select();
  return true;
}

function triggerPrimaryActionButton() {
  const main = document.getElementById("main-content");
  if (!main) return false;
  const buttons = Array.from(main.querySelectorAll<HTMLButtonElement>("button:not([disabled])")).filter(isVisibleElement);
  const preferred =
    buttons.find((btn) => btn.classList.contains("btn-primary") && /\b(add|new|create|assign|issue|post|record|collect)\b/i.test(btn.textContent ?? "")) ??
    buttons.find((btn) => btn.classList.contains("btn-primary")) ??
    buttons.find((btn) => /\b(add|new|create)\b/i.test(btn.textContent ?? ""));
  if (!preferred) return false;
  preferred.click();
  return true;
}

function submitActiveModuleForm() {
  const main = document.getElementById("main-content");
  if (!main) return false;
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const form = active?.closest("form") ?? main.querySelector<HTMLFormElement>("form");
  if (!form || !isVisibleElement(form)) return false;
  const submitBtn = Array.from(form.querySelectorAll<HTMLButtonElement>('button[type="submit"]:not([disabled]), button.btn-primary:not([disabled])')).find(
    isVisibleElement
  );
  if (submitBtn) {
    submitBtn.click();
    return true;
  }
  form.requestSubmit();
  return true;
}

export function KeyboardShortcuts({
  items,
  variant = "bar",
  canSearchStudents = false,
  wide = false,
  onToggleSidebar
}: {
  items: ShortcutItem[];
  variant?: "icon" | "bar";
  canSearchStudents?: boolean;
  wide?: boolean;
  onToggleSidebar?: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [recentHrefs, setRecentHrefs] = useState<string[]>([]);
  const [studentHits, setStudentHits] = useState<ShortcutItem[]>([]);
  const [searchingStudents, setSearchingStudents] = useState(false);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(RECENT_NAV_KEY) || "[]");
      if (Array.isArray(saved)) setRecentHrefs(saved.filter((x) => typeof x === "string"));
    } catch {
      // ignore storage blocks
    }
  }, []);

  useEffect(() => {
    if (!pathname) return;
    setRecentHrefs((prev) => {
      const next = [pathname, ...prev.filter((p) => p !== pathname)].slice(0, 6);
      try {
        window.localStorage.setItem(RECENT_NAV_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, [pathname]);

  useEffect(() => {
    if (dialog !== "palette" || !canSearchStudents) {
      setStudentHits([]);
      setSearchingStudents(false);
      return;
    }
    const clean = query.trim();
    if (clean.length < 2) {
      setStudentHits([]);
      setSearchingStudents(false);
      return;
    }

    let cancelled = false;
    setSearchingStudents(true);
    const timer = window.setTimeout(() => {
      void adminApiRequest<{ students?: StudentSearchResult[] }>(
        `/api/admin/students?q=${encodeURIComponent(clean)}&pageSize=6`
      )
        .then((res) => {
          if (cancelled) return;
          const rows = Array.isArray(res?.students) ? res.students : [];
          setStudentHits(
            rows.slice(0, 6).map((s) => ({
              href: `/admin/student/${s.id}`,
              label: String(s.studentName || "Student"),
              group: "Students",
              keywords: `Class ${s.class || "--"}${s.section || ""} · ${s.admissionNumber || s.id}`
            }))
          );
        })
        .catch(() => {
          if (!cancelled) setStudentHits([]);
        })
        .finally(() => {
          if (!cancelled) setSearchingStudents(false);
        });
    }, 240);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [canSearchStudents, dialog, query]);

  const defaultSuggestions = useMemo(() => {
    const byHref = new Map<string, ShortcutItem>();
    for (const item of items) {
      if (!byHref.has(item.href)) byHref.set(item.href, item);
    }
    const recent: ShortcutItem[] = [];
    for (const href of recentHrefs) {
      const matched = byHref.get(href);
      if (matched && recent.length < 4) {
        recent.push({ ...matched, group: "Recent" });
      }
    }
    const recentSet = new Set(recent.map((r) => r.href));
    const quick = items
      .filter((item) => !recentSet.has(item.href))
      .slice(0, 8)
      .map((item) => ({ ...item, group: "Quick access" }));
    return [...recent, ...quick];
  }, [items, recentHrefs]);

  const filteredItems = useMemo(() => {
    const normalizedQuery = normalize(query);
    if (!normalizedQuery) return defaultSuggestions;
    const terms = normalizedQuery.split(" ").filter(Boolean);
    const pageMatches = items.filter((item) => {
      const haystack = normalize(`${item.label} ${item.group} ${item.keywords ?? ""} ${item.href}`);
      return terms.every((term) => haystack.includes(term));
    });
    return [...studentHits, ...pageMatches];
  }, [defaultSuggestions, items, query, studentHits]);

  const openDialog = (kind: Exclude<DialogKind, null>) => {
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : triggerRef.current;
    setQuery("");
    setActiveIndex(0);
    setDialog(kind);
  };

  const closeDialog = (restoreFocus = true) => {
    setDialog(null);
    if (!restoreFocus) return;
    const target = previousFocusRef.current ?? triggerRef.current;
    window.setTimeout(() => target?.focus(), 0);
  };

  const goTo = (item: ShortcutItem) => {
    closeDialog(false);
    router.push(item.href);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const modifier = event.metaKey || event.ctrlKey;
      const lowerKey = event.key.toLowerCase();

      if (modifier && !event.altKey && lowerKey === "k") {
        event.preventDefault();
        if (dialog) closeDialog();
        else openDialog("palette");
        return;
      }

      if (modifier && !event.altKey && lowerKey === "s" && !dialog) {
        if (submitActiveModuleForm()) {
          event.preventDefault();
        }
        return;
      }

      if (event.altKey && !modifier && lowerKey === "f" && !dialog) {
        if (focusPageFilterInput()) {
          event.preventDefault();
        }
        return;
      }

      if (event.altKey && !modifier && lowerKey === "n" && !dialog) {
        if (triggerPrimaryActionButton()) {
          event.preventDefault();
        }
        return;
      }

      if (event.altKey && !modifier && lowerKey === "p" && !dialog) {
        event.preventDefault();
        void printCurrentPage();
        return;
      }

      if (event.key === "Escape" && dialog) {
        event.preventDefault();
        closeDialog();
        return;
      }

      if (dialog) return;
      if (isEditableTarget(event.target)) return;

      if (!event.altKey && !modifier && event.key === "/") {
        event.preventDefault();
        openDialog("palette");
        return;
      }

      if (!event.altKey && !modifier && event.key === "[" && onToggleSidebar) {
        event.preventDefault();
        onToggleSidebar();
        return;
      }

      if (event.altKey && !modifier && /^[1-9]$/.test(event.key)) {
        const item = items[Number(event.key) - 1];
        if (item) {
          event.preventDefault();
          router.push(item.href);
        }
        return;
      }

      if (!event.altKey && !modifier && event.key === "?") {
        event.preventDefault();
        openDialog("help");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dialog, items, onToggleSidebar, router]);

  useEffect(() => {
    if (!dialog) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const frame = window.requestAnimationFrame(() => {
      if (dialog === "palette") inputRef.current?.focus();
      else dialogRef.current?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR)?.focus();
    });
    const onKeyDown = (event: KeyboardEvent) => trapTab(event, dialogRef.current);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [dialog]);

  useEffect(() => {
    if (activeIndex < filteredItems.length) return;
    setActiveIndex(Math.max(0, filteredItems.length - 1));
  }, [activeIndex, filteredItems.length]);

  useEffect(() => {
    if (!dialog) return;
    const active = listRef.current?.querySelector<HTMLElement>(`[data-shortcut-index="${activeIndex}"]`);
    active?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, dialog]);

  const handleSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => (filteredItems.length ? (index + 1) % filteredItems.length : 0));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => (filteredItems.length ? (index - 1 + filteredItems.length) % filteredItems.length : 0));
    } else if (event.key === "Enter" && filteredItems[activeIndex]) {
      event.preventDefault();
      goTo(filteredItems[activeIndex]);
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        data-testid="keyboard-shortcuts-trigger"
        onClick={() => openDialog("palette")}
        aria-haspopup="dialog"
        aria-label="Search modules, pages, and students (Ctrl+K or /)"
        title="Search modules, pages, and students (Ctrl+K or /)"
        className={
          variant === "bar"
            ? clsx(
                "flex h-10 shrink-0 items-center gap-2 rounded-xl border border-border bg-card px-2.5 text-left text-muted-foreground shadow-sm transition hover:border-primary/40 hover:text-foreground md:h-10 md:px-3",
                wide ? "min-w-[220px] flex-1 max-w-md justify-between" : ""
              )
            : "grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground transition hover:bg-muted md:h-11 md:w-11"
        }
      >
        {variant === "bar" ? (
          <>
            <span className="flex min-w-0 items-center gap-2">
              <Search size={16} className="shrink-0 text-primary" />
              <span className={clsx("truncate text-[13px] font-semibold", wide ? "inline" : "hidden lg:inline")}>
                {canSearchStudents ? "Search pages, masters, students…" : "Search pages & modules…"}
              </span>
            </span>
            <kbd className="hidden rounded-md border border-border bg-muted px-1.5 py-0.5 text-[10px] font-bold text-muted-foreground sm:inline">
              Ctrl K
            </kbd>
          </>
        ) : (
          <Search size={19} />
        )}
      </button>

      {dialog &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[200] flex items-start justify-center overflow-y-auto bg-slate-950/55 p-3 pt-[8vh] backdrop-blur-sm sm:p-6 sm:pt-[10vh]"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) closeDialog();
            }}
          >
            <div
              ref={dialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="keyboard-dialog-title"
              className="w-full max-w-2xl overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-2xl"
            >
              <h2 id="keyboard-dialog-title" className="sr-only">
                {dialog === "palette" ? "Quick navigation" : "Keyboard shortcuts"}
              </h2>

              {dialog === "palette" ? (
                <>
                  <div className="flex items-center gap-3 border-b border-border px-4 py-3">
                    <Search size={19} className="shrink-0 text-primary" />
                    <input
                      ref={inputRef}
                      type="search"
                      value={query}
                      onChange={(event) => {
                        setQuery(event.target.value);
                        setActiveIndex(0);
                      }}
                      onKeyDown={handleSearchKeyDown}
                      placeholder={
                        canSearchStudents
                          ? "Search pages, masters (tc, ptm, fees…), or student name…"
                          : "Type a page, module or keyword…"
                      }
                      aria-label="Search pages, modules, and students"
                      className="h-10 min-w-0 flex-1 bg-transparent text-base font-semibold text-foreground outline-none placeholder:text-muted-foreground"
                    />
                    <button
                      type="button"
                      onClick={() => closeDialog()}
                      aria-label="Close quick navigation"
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  <div ref={listRef} className="max-h-[58vh] overflow-y-auto p-2">
                    {searchingStudents && query.trim().length >= 2 && (
                      <p className="px-3 py-1.5 text-xs font-semibold text-muted-foreground">
                        Searching students…
                      </p>
                    )}
                    {filteredItems.length === 0 ? (
                      <p className="px-4 py-10 text-center text-sm font-semibold text-muted-foreground">
                        {normalize(query) ? `No pages or students match “${query}”.` : "No quick navigation items available."}
                      </p>
                    ) : (
                      filteredItems.map((item, index) => {
                        const showGroup = index === 0 || filteredItems[index - 1].group !== item.group;
                        const active = index === activeIndex;
                        const isStudent = item.group === "Students" && item.href.startsWith("/admin/student/");
                        return (
                          <Fragment key={`${item.group}-${item.href}-${item.label}`}>
                            {showGroup && (
                              <p className="px-3 pb-1 pt-3 text-[10px] font-extrabold uppercase tracking-[0.14em] text-muted-foreground">
                                {item.group}
                              </p>
                            )}
                            <button
                              type="button"
                              data-shortcut-index={index}
                              aria-current={active ? "true" : undefined}
                              onMouseEnter={() => setActiveIndex(index)}
                              onClick={() => goTo(item)}
                              className={clsx(
                                "flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition",
                                active ? "bg-accent text-accent-foreground" : "text-foreground hover:bg-muted"
                              )}
                            >
                              <span className="flex min-w-0 items-center gap-2.5">
                                {isStudent && (
                                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                                    <UserRound size={14} />
                                  </span>
                                )}
                                <span className="min-w-0">
                                  <span className="block truncate text-sm font-bold">{item.label}</span>
                                  <span className="block truncate text-xs font-medium text-muted-foreground">
                                    {isStudent && item.keywords ? item.keywords : item.href}
                                  </span>
                                </span>
                              </span>
                              {active && <CornerDownLeft size={16} className="shrink-0" />}
                            </button>
                          </Fragment>
                        );
                      })
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border px-4 py-2.5 text-[11px] font-semibold text-muted-foreground">
                    <span><kbd className="shortcut-key">↑</kbd><kbd className="shortcut-key">↓</kbd> move</span>
                    <span><kbd className="shortcut-key">Enter</kbd> open</span>
                    <span><kbd className="shortcut-key">/</kbd> or <kbd className="shortcut-key">Ctrl+K</kbd> search</span>
                    <span><kbd className="shortcut-key">?</kbd> shortcuts</span>
                    <span className="ml-auto">{filteredItems.length} result{filteredItems.length === 1 ? "" : "s"}</span>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
                    <div>
                      <h2 className="text-lg font-extrabold tracking-tight text-foreground">Keyboard shortcuts</h2>
                      <p className="mt-0.5 text-sm font-medium text-muted-foreground">
                        Navigate web &amp; desktop ERP without leaving the keyboard.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => closeDialog()}
                      aria-label="Close keyboard shortcuts"
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  <div className="grid gap-5 p-5 sm:grid-cols-2">
                    <section>
                      <h3 className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-muted-foreground">Navigation &amp; Sidebar</h3>
                      <dl className="mt-2 space-y-2.5">
                        {[
                          ["Ctrl+K or /", "Global Search (pages, masters, students)"],
                          ["Alt + 1–9", "Jump to pinned module"],
                          ["[", "Toggle sidebar collapse"],
                          ["Alt + ← / →", "Back / Forward history"],
                          ["?", "Show keyboard guide"]
                        ].map(([keys, action]) => (
                          <div key={keys} className="flex items-start justify-between gap-3 text-sm">
                            <dt className="font-semibold text-foreground">{action}</dt>
                            <dd className="shrink-0"><kbd className="shortcut-key">{keys}</kbd></dd>
                          </div>
                        ))}
                      </dl>
                    </section>

                    <section>
                      <h3 className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-muted-foreground">Module Workflow Keys</h3>
                      <dl className="mt-2 space-y-2.5">
                        {[
                          ["Alt + N", "Open primary Add / New / Create action"],
                          ["Alt + F", "Focus module search or filter input"],
                          ["Ctrl + S", "Save / submit active form"],
                          ["Alt + P", "Print current screen / receipt"],
                          ["Ctrl + Shift + M", "Open SMS / WhatsApp Agent (Desktop)"],
                          ["Tab / Esc", "Move across fields / close overlay"]
                        ].map(([keys, action]) => (
                          <div key={keys} className="flex items-start justify-between gap-3 text-sm">
                            <dt className="font-semibold text-foreground">{action}</dt>
                            <dd className="shrink-0"><kbd className="shortcut-key">{keys}</kbd></dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                  </div>

                  <div className="border-t border-border px-5 py-3 text-xs font-medium text-muted-foreground">
                    Single-key shortcuts (/, [, ?) pause while typing inside a field; Ctrl/Alt shortcuts work anywhere inside modules.
                  </div>
                </>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
