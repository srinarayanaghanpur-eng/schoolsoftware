"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  Bot,
  Building2,
  ChevronLeft,
  ChevronRight,
  IndianRupee,
  ShieldCheck,
  Sparkles,
  Users,
  X
} from "lucide-react";
import { useAdminSession } from "@/components/AdminSessionContext";
import OverlayPortal from "@/components/OverlayPortal";
import { adminApiRequest } from "@/lib/adminApiClient";

const OPEN_EVENT = "narayana:open-workflow-banner";
const SESSION_KEY = "narayana:workflow_banner:seen_session";

export function openWorkflowBannerPopup() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(OPEN_EVENT));
  }
}

type WorkflowSlide = {
  eyebrow: string;
  title: string;
  subtitle: string;
  highlights: string[];
  ctaLabel: string;
  ctaHref: string;
  accent: string;
  icon: typeof Sparkles;
};

const SLIDES: WorkflowSlide[] = [
  {
    eyebrow: "NARAYANAOS COMMAND WORKSPACE",
    title: "Multi-Branch School Operations, Built for Speed",
    subtitle: "Switch campuses cleanly, jump anywhere with Ctrl+K Command Palette, and stay inside Firebase Spark free-tier limits.",
    highlights: [
      "Instant branch scope switching (Main Campus & branches like Sri Adarsh Shivani)",
      "Press Ctrl+K from any page to open modules, students, or reports immediately",
      "Smart server & session caching avoids redundant Firestore reads on navigation"
    ],
    ctaLabel: "Open Dashboard",
    ctaHref: "/admin/dashboard",
    accent: "from-[#353794] via-[#4748a9] to-[#0277bd]",
    icon: Building2
  },
  {
    eyebrow: "PARENTS 451+ & STUDENT 360°",
    title: "High-Density Parent Directory & Family Drawer",
    subtitle: "Search all 451+ families instantly by parent name, phone, login ID, child name, or admission number.",
    highlights: [
      "Inline linked-children & class badges directly inside the Parents table",
      "Click any family row to open the Slide-Over Drawer for sibling linking & password resets",
      "Full CSV export and clean 25 / 50 / 100 row pagination without index dropouts"
    ],
    ctaLabel: "Open Parent Directory",
    ctaHref: "/admin/parents",
    accent: "from-[#4748a9] to-[#6d4aff]",
    icon: Users
  },
  {
    eyebrow: "FINANCE & ACCOUNTING COMMAND",
    title: "Unified Billing Counter, Student Dues & Books",
    subtitle: "Clean separation between Fee Collection, Student Ledgers, Reminders, and Bank/Cash Registers.",
    highlights: [
      "Inspect student fee heads & balances in a slide-over drawer before collecting",
      "Persistent Finance sub-bar for Dues, Defaulters, Concessions, Bank Book & Cash Book",
      "Empty-data CSV export guard prevents blank file downloads everywhere"
    ],
    ctaLabel: "Explore Finance Command",
    ctaHref: "/admin/finance",
    accent: "from-[#0f766e] to-[#0284c7]",
    icon: IndianRupee
  },
  {
    eyebrow: "TWO-WAY TELEGRAM APPROVAL SYNC",
    title: "Approve Any Request in Telegram or Web/Desktop",
    subtitle: "Fee concessions, receipt cancellations, payroll unlocks, password resets, leaves & edits sync in real time.",
    highlights: [
      "One-tap ✅ Approve / ❌ Reject buttons directly inside Admin Telegram chat",
      "Approving in Web/Desktop automatically updates and locks Telegram buttons across admins",
      "Use /pending, /leaves, /concessions, /payroll, or /myid commands right in Telegram"
    ],
    ctaLabel: "Open Unified Approvals",
    ctaHref: "/admin/approvals",
    accent: "from-[#0369a1] to-[#4748a9]",
    icon: Bot
  },
  {
    eyebrow: "OPERATIONS, DESKTOP AGENT & 3-DAY AUDIT",
    title: "Transport, Role-Split Payroll & Auto-Cleaned Logs",
    subtitle: "Dedicated workflows for Teachers vs. Drivers, Electron WhatsApp/SMS campaigns, and clean audit security.",
    highlights: [
      "Drivers & Teachers cleanly separated in Payroll & Assignment pickers",
      "Field-level Old → New change diffs in Activity Log with automatic 3-day (72h) purge",
      "Settings Manager can turn this after-login workflow popup on or off anytime"
    ],
    ctaLabel: "Configure Settings",
    ctaHref: "/admin/settings",
    accent: "from-[#4338ca] to-[#7c3aed]",
    icon: ShieldCheck
  }
];

export function ErpWorkflowBannerModal() {
  const { role } = useAdminSession();
  const [open, setOpen] = useState(false);
  const [version, setVersion] = useState("2026-12-02");
  const [slideIdx, setSlideIdx] = useState(0);
  const [dontShowAgain, setDontShowAgain] = useState(false);

  useEffect(() => {
    const onOpen = () => {
      setSlideIdx(0);
      setOpen(true);
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, []);

  useEffect(() => {
    if (!role || ["parent", "student"].includes(role)) return;
    let cancelled = false;

    (async () => {
      try {
        // Show at most once per browser session unless manually triggered.
        if (window.sessionStorage.getItem(SESSION_KEY) === "1") return;
        const cfg = await adminApiRequest<{ ok: boolean; enabled: boolean; version: string }>("/api/admin/workflow-banner");
        if (cancelled || !cfg.enabled) return;

        const ver = cfg.version || "2026-12-02";
        setVersion(ver);
        if (window.localStorage.getItem(`narayana_workflow_banner_hide_v_${ver}`) === "1") {
          window.sessionStorage.setItem(SESSION_KEY, "1");
          return;
        }
        setOpen(true);
      } catch {
        // Never block /admin shell if config lookup fails.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [role]);

  const closeModal = () => {
    try {
      window.sessionStorage.setItem(SESSION_KEY, "1");
      if (dontShowAgain) {
        window.localStorage.setItem(`narayana_workflow_banner_hide_v_${version}`, "1");
      }
    } catch {
      // Ignore storage failures.
    }
    setOpen(false);
  };

  if (!open) return null;

  const slide = SLIDES[slideIdx] ?? SLIDES[0];
  const SlideIcon = slide.icon;

  return (
    <OverlayPortal>
      <div
        className="fixed inset-0 z-[140] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
        onClick={(e) => {
          if (e.target === e.currentTarget) closeModal();
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="NarayanaOS ERP Workflow Overview"
          className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-border bg-card shadow-2xl"
        >
          {/* Gradient Hero Banner */}
          <div className={`relative bg-gradient-to-br ${slide.accent} p-6 text-white sm:p-7`}>
            <button
              type="button"
              onClick={closeModal}
              aria-label="Close workflow popup"
              className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
            >
              <X size={16} />
            </button>

            <div className="flex items-start gap-4 pr-8">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/20 backdrop-blur">
                <SlideIcon size={24} />
              </span>
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider">
                  <Sparkles size={11} />
                  {slide.eyebrow}
                </div>
                <h2 className="mt-2 text-xl font-extrabold tracking-tight sm:text-2xl">{slide.title}</h2>
                <p className="mt-1.5 text-sm font-medium text-white/85">{slide.subtitle}</p>
              </div>
            </div>

            {/* Progress Dots */}
            <div className="mt-5 flex items-center gap-1.5">
              {SLIDES.map((s, idx) => (
                <button
                  key={s.eyebrow}
                  type="button"
                  onClick={() => setSlideIdx(idx)}
                  aria-label={`Slide ${idx + 1}: ${s.title}`}
                  className={`h-2 rounded-full transition-all ${
                    idx === slideIdx ? "w-8 bg-white" : "w-2 bg-white/40 hover:bg-white/70"
                  }`}
                />
              ))}
              <span className="ml-auto text-[11px] font-bold text-white/80">
                {slideIdx + 1} of {SLIDES.length}
              </span>
            </div>
          </div>

          {/* Slide Body */}
          <div className="space-y-4 p-6">
            <ul className="space-y-2.5">
              {slide.highlights.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-2.5 rounded-2xl border border-border bg-muted/35 px-3.5 py-2.5 text-xs font-semibold text-foreground sm:text-sm"
                >
                  <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-primary" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-muted-foreground">
                <input
                  type="checkbox"
                  checked={dontShowAgain}
                  onChange={(e) => setDontShowAgain(e.target.checked)}
                  className="h-4 w-4 accent-primary"
                />
                Don&apos;t show again for this update
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={slideIdx === 0}
                  onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
                  className="inline-flex h-9 items-center gap-1 rounded-xl border border-border px-3 text-xs font-bold text-foreground hover:bg-muted disabled:opacity-40"
                >
                  <ChevronLeft size={14} /> Prev
                </button>
                {slideIdx < SLIDES.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setSlideIdx((i) => Math.min(SLIDES.length - 1, i + 1))}
                    className="btn-secondary !py-2 text-xs"
                  >
                    Next <ChevronRight size={14} />
                  </button>
                ) : null}
                <Link
                  href={slide.ctaHref}
                  onClick={closeModal}
                  className="btn-primary !py-2 text-xs"
                >
                  {slide.ctaLabel} <ArrowRight size={14} />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </OverlayPortal>
  );
}
