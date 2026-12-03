import type { ReactNode } from "react";
import { AuthGate } from "@/components/AuthGate";
import { PopupProvider } from "@/components/CenterPopup";
import { DarkModeToggle } from "@/components/DarkModeToggle";
import { KeyboardShortcuts, type ShortcutItem } from "@/components/KeyboardShortcuts";
import { ModuleKeyboardController } from "@/components/ModuleKeyboardController";
import { TeacherNav } from "@/components/TeacherNav";
import { TeacherPortalGuard } from "@/components/TeacherPortalGuard";

const TEACHER_SHORTCUT_ITEMS: ShortcutItem[] = [
  { href: "/teacher/dashboard", label: "Dashboard", group: "Teacher Portal", keywords: "home summary" },
  { href: "/teacher/homework", label: "Homework", group: "Teacher Portal", keywords: "assignments classwork" },
  { href: "/teacher/assignments", label: "My Classes", group: "Teacher Portal", keywords: "subjects sections" },
  { href: "/teacher/attendance", label: "Attendance", group: "Teacher Portal", keywords: "check in selfie roll call" },
  { href: "/teacher/lesson-plans", label: "Lesson Plans", group: "Teacher Portal", keywords: "syllabus topics" },
  { href: "/teacher/salary", label: "Salary", group: "Teacher Portal", keywords: "payslip payroll" }
];

export default function TeacherLayout({ children }: { children: ReactNode }) {
  return (
    <AuthGate role="teacher">
      <PopupProvider>
      <div className="erp-app min-h-screen bg-background text-foreground">
        <div className="sticky top-0 z-20 border-b border-border bg-card/95 px-4 py-2 backdrop-blur">
          <div className="mx-auto flex w-full max-w-[1440px] items-center gap-3">
            <span className="hidden shrink-0 text-xs font-extrabold tracking-[0.12em] text-[#777fc4] sm:block">
              TEACHER PORTAL
            </span>
            <TeacherNav />
            <div className="ml-auto flex shrink-0 items-center gap-2">
              <KeyboardShortcuts items={TEACHER_SHORTCUT_ITEMS} variant="icon" />
              <DarkModeToggle />
            </div>
          </div>
        </div>
        <div id="main-content" className="page-enter">
          <TeacherPortalGuard>{children}</TeacherPortalGuard>
        </div>
        <footer className="mt-6 border-t border-border px-4 py-4 text-center">
          <p className="mb-1 text-[11px] font-bold text-muted-foreground print:hidden">
            Keyboard Mode · <kbd className="shortcut-key">Ctrl+K</kbd> Search · <kbd className="shortcut-key">G</kbd> Jump · <kbd className="shortcut-key">N</kbd> New · <kbd className="shortcut-key">Ctrl+S</kbd> Save · <kbd className="shortcut-key">?</kbd> Keys
          </p>
          <p className="text-xs font-medium text-muted-foreground">© 2026 Sri Narayana High School · Powered by NarayanaOS</p>
        </footer>
      </div>
      <ModuleKeyboardController surface="teacher" />
      </PopupProvider>
    </AuthGate>
  );
}
