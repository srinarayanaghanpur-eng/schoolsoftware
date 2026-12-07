# 07 — Frontend Design Analysis

This document analyzes the visual design system, layout architecture, color palette, typography, spacing, and mobile-specific interaction patterns observed across `apps/mobile/`.

---

## 1. Visual Identity & Design Architecture

NarayanaOS Mobile follows a **Material 3-inspired, card-based fintech/consumer-utility aesthetic** (explicitly noted in code comments as referencing `school-dashboards-v2.html` and `Parent App.dc.html`, with Zepto-style airy light-grey/lavender canvases and crisp white elevated cards).

### Dual Theme System (`lib/Theme.tsx`)
- **Theme Source of Truth:** `useTheme()` provides `{ mode, dark, t, hydrated, toggle, setMode }`.
- **Default:** Always defaults to **Light Mode** (`mode: "light"`), persisting user toggles in `AsyncStorage` (`sriNarayana.themeChoice`); OS `colorScheme` is deliberately ignored.
- **Note on Token Discrepancy:** `design-system/tokens.ts` defines a Zepto purple palette (`primary: "#5b2ee5"`), while `lib/Theme.tsx` defines the actual runtime palette `t` (`blue: "#2F5BEA"`, `heroFrom: "#1D3FD6"` → `heroTo: "#5B93FF"`). Every screen reads colors from `useTheme().t`, so the **actual rendered brand color across the app is Cobalt/Royal Blue (`#2F5BEA`)**, NOT purple (`#5b2ee5`), except `ErrorBoundary` which falls back to `tokens.ts` `color.light.background` (`#f4f3f8`) and `color.error` (`#ba1a1a`).

---

## 2. Color Palettes (Exact Runtime Values from `lib/Theme.tsx`)

| Token (`t.*`) | Light Mode | Dark Mode | Usage |
|---|---|---|---|
| `bg` | `#F3F5FB` | `#0B0F22` | App canvas background |
| `page` | `#DCE2F0` | `#060815` | Web desktop outer backdrop & AppLock backdrop |
| `card` | `#FFFFFF` | `#151B38` | Card surfaces, AppHeader, BottomSheet, Dialogs |
| `ink` | `#0F1535` | `#F2F4FF` | Primary headings, body text, toast background |
| `mute` | `#667091` | `#9AA3C7` | Subtitles, secondary labels, inactive icons |
| `faint` | `#99A1BC` | `#6C769C` | Overlines, inactive tab labels, disabled text |
| `line` | `#E7EAF4` | `#252D55` | `1px` card borders, hairline list dividers, progress tracks |
| `blue` | `#2F5BEA` | `#2F5BEA` | Primary CTA buttons, active tab icons/labels, links |
| `blue2` | `#4F8BFF` | `#5B93FF` | Secondary/dark-mode accent links (`new-user.tsx`, `support.tsx`) |
| `tint` | `#EAF0FF` | `#1E2B5E` | Active chip/tab pill bg, neutral icon tile bg |
| `ok` / `okBg` | `#12805C` / `#E3F6EE` | `#4FD1A0` / `#103A2F` | Present, paid, income, verified, screen-off GPS ready |
| `warn` / `warnBg` | `#9A6200` / `#FFF3D6` | `#F2B84B` / `#3B2E10` | Late, pending tasks/leave, overdue-adjacent warnings |
| `bad` / `badBg` | `#C93A3F` / `#FDE8E9` | `#FF8085` / `#3F1B20` | Absent, due/overdue, expense, reject/delete/logout |
| `heroFrom` | `#1D3FD6` | `#1D3FD6` | Hero gradient start |
| `heroMid` | `#3B72F5` | `#3B72F5` | Hero gradient middle |
| `heroTo` | `#5B93FF` | `#5B93FF` | Hero gradient end |
| `shadow` | `rgba(40,60,130,0.07)` | `rgba(0,0,0,0.35)` | Elevation shadow tint |

### Login Screen Custom Palette (`app/login.tsx`)
The login screen uses its own dedicated neumorphic/glass gradient palette:
- **Light:** Diagonal gradient `#F1F4FC` → `#E2E9F7`, decorative shapes `#D8E2FA` with `#4A8CFF` edges, glass tiles `rgba(255,255,255,0.55)`, recessed fields `#EEF2FC`, text `#0B1033`.
- **Dark:** Diagonal gradient `#0E1226` → `#171C3A`, shapes `#1B2350` with `#5B93FF` edges, fields `#1A2040`, text `#F2F4FF`.
- **Login CTA:** Horizontal gradient `#2563EB` → `#4F8BFF` with `1px` top gloss highlight (`rgba(255,255,255,0.35)`).

---

## 3. Typography (`lib/Theme.tsx` + `design-system/tokens.ts`)

- **Font Family:** `Plus Jakarta Sans` loaded via `@expo-google-fonts/plus-jakarta-sans`:
  - `400Regular`, `500Medium`, `600SemiBold`, `700Bold`, `800ExtraBold`.
- **Type Scale (`DSText` variants):**
  - `display`: `24px`, `700Bold`, `letterSpacing: -0.4` (ScreenHeader title, PageTitle; overridden to `26px–27px` `800ExtraBold` on Hero money/bus numbers).
  - `title`: `16px`, `600SemiBold` (Card/Sheet/Dialog titles).
  - `body`: `14px`, `400Regular`, `lineHeight: 20`.
  - `bodyMedium`: `13.5px`, `600SemiBold` (ListRow titles, progress labels).
  - `label`: `12px`, `400Regular`, `t.mute` (ListRow subtitles, helper copy).
  - `overline`: `11px`, `700Bold`, `letterSpacing: 1`, `t.faint` (SectionCard headings, KPI labels — usually uppercase).
  - `caption`: `11.5px`, `400Regular`, `t.mute` (Dates, footnotes, tile labels).
  - `navLabel`: `11px`, `600SemiBold` (`700Bold` when active) inside bottom dock.

---

## 4. Spacing, Radii & Elevation (`design-system/tokens.ts`)

- **Spacing Scale:** `xs: 4`, `sm: 8`, `md: 12`, `lg: 16`, `xl: 20`, `xxl: 28`.
  - Screen horizontal padding: `20px` (`space.xl`) on Admin/Principal/Accountant/Teacher/Parent; `16px` (`space.lg`) on Driver.
  - Vertical stack gap between cards/sections: `14px` (`12px` on Parent Homework, `16px` on Driver).
- **Border Radius:**
  - `sm: 12px` (`TonalTile`, toast)
  - `md: 16px` (`TextField`, `StatTile`, dialog icon, exam paper row)
  - `lg: 18px` (`QuickTile`, `MoneyCard`, notice card)
  - `xl: 22px` (`Card`, `Hero`, `BottomSheet`, `ConfirmDialog`; Login root/Driver hero use `24px–28px`)
  - `pill: 100px` (`PillButton`, `FilterChips`, `Badge`, `SwipeToStart`, month switcher)
  - `circle: 999px` (`Avatar`, circular FAB `56×56`, header bell `42×42`)
- **Borders & Shadows:** Cards always pair `1px solid t.line` with subtle `elevation.card` (`0 1px 3px rgba(..., 0.05)`). Gradient heroes omit borders and use soft decorative translucent circle (`rgba(255,255,255,0.10–0.16)`) positioned at `top: -70, right: -50, 180×180`.

---

## 5. Layout, Responsiveness & Mobile-Specific Patterns

- **Web / Desktop Viewport Frame (`app/_layout.tsx`):** On browser/web, `appFrame` centers the entire app inside `maxWidth: 428px` with drop shadow over `t.page` backdrop — preserving an authentic portrait Android phone frame (`360–428px` width) on desktop screens.
- **Persistent Chrome (`AppShell`):**
  - Top `AppHeader` is sticky at top (outside `ScrollView`/`FlatList`).
  - Bottom `AppShell` dock is **fixed/docked** at the bottom with `borderTopLeftRadius: 28px`, `borderTopRightRadius: 28px`, frosted glass blur, and an automatic `78px + safeBottom` spacer below the scroll area so content is never obscured.
- **Touch & Gesture Ergonomics:**
  - Minimum 42–48px touch targets (`AppHeader` theme toggle `48×48`, `FilterChips` generous padding, `hitSlop` on small chevrons/switches).
  - `PressableScale` gives tactile `0.96` spring-like shrink feedback.
  - `SwipeToStart` (`64px` track) prevents accidental bus trip starts/ends via `72%` horizontal drag threshold.
  - Pull-to-refresh (`RefreshControl`) is implemented on virtually every data screen.
  - Virtualized lists (`FlatList` / `SectionList`) handle long datasets (students, payments, expenses, staff, attendance history) with sticky section headers on `StaffScreen` and `Load more` pagination on `Dues`, `Students`, and `Finance/Collections`.

---

## 6. Identified UI/UX Gaps & Incomplete Elements

To ensure an honest rebuild, the prototype must faithfully reflect or clearly handle these actual codebase characteristics:

1. **Super Admin = Admin:** No Super Admin-specific screens, role switchers, or user-management tabs exist on mobile.
2. **Accountant & Student Detail are Read-Only:** No "Record Fee Payment" form and no "Edit Student" or "Add Student" form exist on mobile.
3. **Teacher Timetable / Syllabus / Homework Review:** Three `SectionCard` blocks on `/teacher/academics` (and `TODAY'S CLASSES` on `/teacher`) render static `EmptyState` placeholders because no mobile endpoints exist yet.
4. **Teacher Exams (`/teacher/exams`):** Stub screen displaying only static text (*"Timetable view only — create/edit actions are restricted to administrators."*).
5. **Teacher Face Attendance (`/teacher/face`):** Fully built native screen, but **no button in the Teacher UI links to it** (only reachable via deep link/router).
6. **Parent Messages (`/parent/messages`):** One-way compose only (`POST /api/portal/messages`); the read side displays `SCHOOL INBOX` (school notices) rather than a 2-way chat thread.
7. **Parent "Pay now" Button:** Does not open a payment gateway; triggers a toast instructing the parent to pay at the school office or web portal.
8. **Accountant Home Quick Actions:** 3 tiles in a 2-column (`48%` width) grid leaves an empty slot on row 2.
9. **Driver Face Check (`FaceCheckModal`):** Explicitly a client-side demo simulation (1.6s timer, no server biometric API).
10. **Non-Teacher Staff Rows:** In `StaffScreen`, tapping a Teacher opens `/staff/[id]`, while Driver, Support, and Admin/Office rows have no detail screen.
11. **Duplicate/Unused File:** `features/admin/screens/ManagementProfileScreen.tsx` is exported in `screens.tsx` but superseded by `WorkspaceProfileScreen` in `app/admin/profile.tsx`.
