"use client";

import clsx from "clsx";
import {
  Building2,
  Clock,
  Command,
  Compass,
  CornerDownLeft,
  Keyboard,
  Search,
  Sparkles,
  UserRound,
  X,
  Zap
} from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import OverlayPortal from "@/components/OverlayPortal";
import { adminApiRequest } from "@/lib/adminApiClient";
import { useOptionalActiveSchool } from "@/components/ActiveSchoolContext";
import { ZEN_MODE_EVENT } from "@/components/ModuleKeyboardController";

export type ShortcutItem = {
  href: string;
  label: string;
  group: string;
  keywords?: string;
  kind?: "page" | "action" | "student" | "recent";
  shortcutHint?: string;
  onSelect?: () => void;
};

type DialogKind = "palette" | "help" | null;
type PaletteScope = "all" | "actions" | "pages" | "students";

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

const QUICK_ACTION_SPECS: Array<{
  requiresHref: string;
  href: string;
  label: string;
  keywords: string;
  shortcutHint?: string;
}> = [
  {
    requiresHref: "/admin/payments",
    href: "/admin/payments?collect=1",
    label: "Collect Student Fee",
    keywords: "new receipt payment fee cash upi collect",
    shortcutHint: "G F"
  },
  {
    requiresHref: "/admin/finance/expenses",
    href: "/admin/finance/expenses",
    label: "Record New Expense",
    keywords: "add expense voucher bill spend",
    shortcutHint: "Finance"
  },
  {
    requiresHref: "/admin/finance/reminders",
    href: "/admin/finance/reminders",
    label: "Send Manual Due Reminder",
    keywords: "due reminder whatsapp sms notify parents",
    shortcutHint: "Dues"
  },
  {
    requiresHref: "/admin/finance",
    href: "/admin/finance",
    label: "Open Finance Suite Hub",
    keywords: "finance ledger cash book trial balance profit loss banking",
    shortcutHint: "G O"
  },
  {
    requiresHref: "/admin/students",
    href: "/admin/students",
    label: "Browse Students & Admissions",
    keywords: "add student admission directory profile",
    shortcutHint: "G S"
  },
  {
    requiresHref: "/admin/salary",
    href: "/admin/salary",
    label: "Run Monthly Salary & Payroll",
    keywords: "salary payroll generate teachers drivers slips",
    shortcutHint: "G P"
  },
  {
    requiresHref: "/admin/approvals",
    href: "/admin/approvals",
    label: "Review Pending Approvals",
    keywords: "approvals concession receipt cancel payroll",
    shortcutHint: "Admin"
  },
  {
    requiresHref: "/admin/branches",
    href: "/admin/branches",
    label: "Switch or Manage Branches",
    keywords: "branch campus switcher multi school sri adarsh",
    shortcutHint: "Branch"
  }
];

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

function itemIcon(item: ShortcutItem) {
  if (item.kind === "student" || (item.group === "Students" && item.href.startsWith("/admin/student/"))) {
    return <UserRound size={15} className="text-primary" />;
  }
  if (item.kind === "action" || item.group === "Quick Actions") {
    return <Zap size={15} className="text-amber-600 dark:text-amber-400" />;
  }
  if (item.kind === "recent" || item.group === "Recent") {
    return <Clock size={15} className="text-slate-500 dark:text-slate-400" />;
  }
  return <Compass size={15} className="text-primary/80" />;
}

export function KeyboardShortcuts({
  items,
  variant = "bar",
  canSearchStudents = false,
  wide = false
}: {
  items: ShortcutItem[];
  variant?: "icon" | "bar";
  canSearchStudents?: boolean;
  wide?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { activeBranch, activeSchool } = useOptionalActiveSchool();
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [scope, setScope] = useState<PaletteScope>("all");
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
    if (dialog !== "palette" || !canSearchStudents || (scope !== "all" && scope !== "students")) {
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
      void adminApiRequest<{ data?: StudentSearchResult[]; students?: StudentSearchResult[] }>(
        `/api/admin/students?q=${encodeURIComponent(clean)}&pageSize=6`
      )
        .then((res) => {
          if (cancelled) return;
          const rows = Array.isArray(res?.data) ? res.data : Array.isArray(res?.students) ? res.students : [];
          setStudentHits(
            rows.slice(0, 6).map((s) => ({
              href: `/admin/student/${s.id}`,
              label: String(s.studentName || "Student"),
              group: "Students",
              kind: "student" as const,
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
  }, [canSearchStudents, dialog, query, scope]);

  const accessibleHrefSet = useMemo(() => new Set(items.map((item) => item.href)), [items]);

  const actionItems = useMemo<ShortcutItem[]>(() => {
    const mapped: ShortcutItem[] = QUICK_ACTION_SPECS.filter((spec) =>
      accessibleHrefSet.has(spec.requiresHref)
    ).map((spec) => ({
      href: spec.href,
      label: spec.label,
      group: "Quick Actions",
      kind: "action",
      keywords: spec.keywords,
      shortcutHint: spec.shortcutHint
    }));

    mapped.push(
      {
        href: "#action-zen-mode",
        label: "Toggle Focus / Zen Mode",
        group: "Quick Actions",
        kind: "action",
        keywords: "zen mode maximize hide sidebar focus",
        shortcutHint: "Z",
        onSelect: () => {
          window.dispatchEvent(new Event(ZEN_MODE_EVENT));
        }
      },
      {
        href: "#action-shortcuts-help",
        label: "Open Keyboard Shortcuts Guide",
        group: "Quick Actions",
        kind: "action",
        keywords: "help keyboard shortcuts hotkeys keymap",
        shortcutHint: "?",
        onSelect: () => {
          setDialog("help");
        }
      }
    );

    return mapped;
  }, [accessibleHrefSet]);

  const defaultSuggestions = useMemo(() => {
    const byHref = new Map<string, ShortcutItem>();
    for (const item of items) {
      if (!byHref.has(item.href)) byHref.set(item.href, item);
    }
    const recent: ShortcutItem[] = [];
    for (const href of recentHrefs) {
      const matched = byHref.get(href);
      if (matched && recent.length < 4) {
        recent.push({ ...matched, group: "Recent", kind: "recent" });
      }
    }
    const recentSet = new Set(recent.map((r) => r.href));
    const quickPages = items
      .filter((item) => !recentSet.has(item.href))
      .slice(0, 6)
      .map((item) => ({ ...item, group: "Quick access", kind: "page" as const }));

    if (scope === "actions") return actionItems;
    if (scope === "pages") return [...recent, ...quickPages];
    if (scope === "students") return [];
    return [...actionItems.slice(0, 4), ...recent, ...quickPages];
  }, [actionItems, items, recentHrefs, scope]);

  const filteredItems = useMemo(() => {
    const normalizedQuery = normalize(query);
    if (!normalizedQuery) return defaultSuggestions;
    const terms = normalizedQuery.split(" ").filter(Boolean);

    const matchesQuery = (item: ShortcutItem) => {
      const haystack = normalize(`${item.label} ${item.group} ${item.keywords ?? ""} ${item.href}`);
      return terms.every((term) => haystack.includes(term));
    };

    const actionMatches = scope === "all" || scope === "actions" ? actionItems.filter(matchesQuery) : [];
    const pageMatches =
      scope === "all" || scope === "pages"
        ? items.filter(matchesQuery).map((item) => ({ ...item, kind: "page" as const }))
        : [];
    const students = scope === "all" || scope === "students" ? studentHits : [];

    return [...students, ...actionMatches, ...pageMatches];
  }, [actionItems, defaultSuggestions, items, query, scope, studentHits]);

  const openDialog = (kind: Exclude<DialogKind, null>) => {
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : triggerRef.current;
    setQuery("");
    setScope("all");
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
    if (item.onSelect) {
      closeDialog(false);
      item.onSelect();
      return;
    }
    closeDialog(false);
    router.push(item.href);
  };

  useEffect(() => {
    const onOpenHelp = () => openDialog("help");
    window.addEventListener("snhs-open-shortcuts-help", onOpenHelp);
    return () => window.removeEventListener("snhs-open-shortcuts-help", onOpenHelp);
  }, []);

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
  }, [dialog, items, router]);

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

  const contextLabel = activeBranch?.name || activeSchool?.name || "";

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        data-testid="keyboard-shortcuts-trigger"
        onClick={() => openDialog("palette")}
        aria-haspopup="dialog"
        aria-label="Command palette and search (Ctrl+K or /)"
        title="Command palette and search (Ctrl+K or /)"
        className={
          variant === "bar"
            ? clsx(
                "flex h-10 shrink-0 items-center gap-2 rounded-xl border border-border bg-card px-2.5 text-left text-muted-foreground shadow-sm transition hover:border-primary/40 hover:text-foreground",
                wide ? "min-w-[130px] max-w-[230px] justify-between" : "justify-between"
              )
            : "grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground transition hover:bg-muted"
        }
      >
        {variant === "bar" ? (
          <>
            <span className="flex min-w-0 items-center gap-2">
              <Command size={15} className="shrink-0 text-primary" />
              <span className={clsx("truncate text-[13px] font-semibold", wide ? "inline" : "hidden lg:inline")}>
                <span className="2xl:hidden">Search…</span>
                <span className="hidden 2xl:inline">
                  {canSearchStudents ? "Command palette & search…" : "Search modules & actions…"}
                </span>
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

      {dialog && (
        <OverlayPortal>
          <div
            className="fixed inset-0 z-[200] flex items-start justify-center overflow-y-auto bg-slate-950/60 p-3 pt-[7vh] backdrop-blur-sm sm:p-6 sm:pt-[9vh]"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) closeDialog();
            }}
          >
            <div
              ref={dialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="keyboard-dialog-title"
              className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-border/90 bg-popover text-popover-foreground shadow-[0_24px_70px_rgba(15,23,42,0.35)]"
            >
              <h2 id="keyboard-dialog-title" className="sr-only">
                {dialog === "palette" ? "Command palette" : "Keyboard shortcuts"}
              </h2>

              {dialog === "palette" ? (
                <>
                  <div className="border-b border-border bg-muted/25 px-4 pb-3 pt-3.5">
                    <div className="flex items-center gap-3">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                        <Search size={18} />
                      </span>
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
                            ? "Jump to finance, reminders, masters, actions, or type student name…"
                            : "Type a command, page, module, or keyword…"
                        }
                        aria-label="Command palette search input"
                        className="h-10 min-w-0 flex-1 bg-transparent text-base font-semibold text-foreground outline-none placeholder:text-muted-foreground"
                      />
                      {contextLabel && (
                        <span className="hidden items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-[11px] font-bold text-foreground sm:inline-flex">
                          <Building2 size={12} className="text-primary" />
                          <span className="max-w-[130px] truncate">{contextLabel}</span>
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => closeDialog()}
                        aria-label="Close command palette"
                        className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground"
                      >
                        <X size={18} />
                      </button>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Command palette scope">
                      {(
                        [
                          { id: "all", label: "All" },
                          { id: "actions", label: "Quick Actions" },
                          { id: "pages", label: "Modules & Pages" },
                          ...(canSearchStudents ? [{ id: "students" as const, label: "Students" }] : [])
                        ] satisfies Array<{ id: PaletteScope; label: string }>
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={scope === tab.id}
                          onClick={() => {
                            setScope(tab.id);
                            setActiveIndex(0);
                            inputRef.current?.focus();
                          }}
                          className={clsx(
                            "rounded-full border px-3 py-1 text-xs font-bold transition",
                            scope === tab.id
                              ? "border-primary bg-primary text-primary-foreground shadow-sm"
                              : "border-border bg-card text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {tab.label}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setDialog("help")}
                        className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-muted-foreground transition hover:bg-muted hover:text-foreground"
                      >
                        <Keyboard size={13} /> Shortcuts
                      </button>
                    </div>
                  </div>

                  <div ref={listRef} className="max-h-[54vh] overflow-y-auto p-2">
                    {searchingStudents && query.trim().length >= 2 && (
                      <p className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-primary">
                        <Sparkles size={13} className="animate-pulse" /> Searching student directory…
                      </p>
                    )}
                    {filteredItems.length === 0 ? (
                      <div className="px-4 py-10 text-center">
                        <p className="text-sm font-bold text-foreground">
                          {scope === "students" && query.trim().length < 2
                            ? "Type at least 2 characters to search students"
                            : normalize(query)
                              ? `No results match “${query}”`
                              : "No items available"}
                        </p>
                        <p className="mt-1 text-xs font-medium text-muted-foreground">
                          Try keywords like “trial balance”, “manual reminder”, “defaulters”, “collect fee”, or a student name.
                        </p>
                      </div>
                    ) : (
                      filteredItems.map((item, index) => {
                        const showGroup = index === 0 || filteredItems[index - 1].group !== item.group;
                        const active = index === activeIndex;
                        return (
                          <Fragment key={`${item.group}-${item.href}-${item.label}`}>
                            {showGroup && (
                              <p className="px-3 pb-1 pt-3 text-[10px] font-extrabold uppercase tracking-[0.14em] text-muted-foreground first:pt-1.5">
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
                                active
                                  ? "bg-primary/10 text-foreground ring-1 ring-primary/25"
                                  : "text-foreground hover:bg-muted/70"
                              )}
                            >
                              <span className="flex min-w-0 items-center gap-2.5">
                                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-border/70 bg-card shadow-sm">
                                  {itemIcon(item)}
                                </span>
                                <span className="min-w-0">
                                  <span className="block truncate text-sm font-bold">{item.label}</span>
                                  <span className="block truncate text-xs font-medium text-muted-foreground">
                                    {item.kind === "student" && item.keywords
                                      ? item.keywords
                                      : item.href.startsWith("#")
                                        ? "Instant command"
                                        : item.href}
                                  </span>
                                </span>
                              </span>
                              <span className="flex shrink-0 items-center gap-2">
                                {item.shortcutHint && (
                                  <kbd className="hidden rounded-md border border-border bg-muted px-1.5 py-0.5 text-[10px] font-bold text-muted-foreground sm:inline">
                                    {item.shortcutHint}
                                  </kbd>
                                )}
                                {active && <CornerDownLeft size={15} className="text-primary" />}
                              </span>
                            </button>
                          </Fragment>
                        );
                      })
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border bg-muted/20 px-4 py-2.5 text-[11px] font-semibold text-muted-foreground">
                    <span><kbd className="shortcut-key">↑</kbd><kbd className="shortcut-key">↓</kbd> navigate</span>
                    <span><kbd className="shortcut-key">Enter</kbd> run / open</span>
                    <span><kbd className="shortcut-key">/</kbd> or <kbd className="shortcut-key">Ctrl+K</kbd> command palette</span>
                    <span><kbd className="shortcut-key">Esc</kbd> close</span>
                    <span className="ml-auto font-bold text-foreground">{filteredItems.length} result{filteredItems.length === 1 ? "" : "s"}</span>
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
                      <h3 className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-muted-foreground">Inside Any Module</h3>
                      <dl className="mt-2 space-y-2">
                        {[
                          ["N or Alt+N", "New / Add / Create record"],
                          ["Ctrl+S / Alt+S", "Save / submit active form"],
                          ["F or Alt+F", "Focus on-page filter / search box"],
                          ["J / K or Alt+↓/↑", "Move down / up table rows"],
                          ["Enter", "Open or edit selected row"],
                          ["[ / ] or Alt+[ / ]", "Previous / next module tab"],
                          ["Z", "Maximize module area (hide sidebars)"],
                          ["Alt+P / R", "Print screen / Refresh module data"]
                        ].map(([keys, action]) => (
                          <div key={keys} className="flex items-start justify-between gap-3 text-xs sm:text-sm">
                            <dt className="font-semibold text-foreground">{action}</dt>
                            <dd className="shrink-0"><kbd className="shortcut-key">{keys}</kbd></dd>
                          </div>
                        ))}
                      </dl>
                    </section>

                    <section>
                      <h3 className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-muted-foreground">Jump &amp; Search</h3>
                      <dl className="mt-2 space-y-2">
                        {[
                          ["Ctrl+K or /", "Command Palette (actions, pages, students)"],
                          ["G then D / S / F", "Jump: Dashboard / Students / Fee Counter"],
                          ["G then U / E / R", "Jump: Dues / Exams / Reports"],
                          ["G then A / P / X", "Jump: Attendance / Payroll / Masters"],
                          ["Alt + 1–9", "Open pinned module"],
                          ["Ctrl + Shift + M", "Open SMS / WhatsApp"],
                          ["Alt+←/→ · Alt+Enter", "History / Window maximize"],
                          ["? / Esc", "Show help / Close modal or clear row"]
                        ].map(([keys, action]) => (
                          <div key={keys} className="flex items-start justify-between gap-3 text-xs sm:text-sm">
                            <dt className="font-semibold text-foreground">{action}</dt>
                            <dd className="shrink-0"><kbd className="shortcut-key">{keys}</kbd></dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                  </div>

                  <div className="border-t border-border px-5 py-3 text-xs font-medium text-muted-foreground">
                    Single-key shortcuts pause while typing inside fields. <kbd className="shortcut-key">Ctrl+S</kbd> and <kbd className="shortcut-key">Alt+…</kbd> keys work even while editing forms.
                  </div>
                </>
              )}
            </div>
          </div>
        </OverlayPortal>
      )}
    </>
  );
}
