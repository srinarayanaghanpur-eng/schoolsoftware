# 01 — Complete Screen Inventory

This document catalogs every route, layout, screen, subpage, modal, bottom sheet, dialog, and legacy redirect inside `apps/mobile/app/` and its supporting `apps/mobile/features/` and `apps/mobile/lib/` modules.

> **Audit Scope & Honesty Note:** Every entry below reflects what is actually implemented in the source code as of this read-only audit. Placeholder sections, web-only handoffs, unimplemented/stubbed screens, and role-aliasing behaviors are explicitly flagged.

---

## 1. Root Shell & Global Overlays

| Component | Source File | Purpose & Trigger |
|---|---|---|
| **Root Layout** | `apps/mobile/app/_layout.tsx` | Mounts `SafeAreaProvider`, `ThemeProvider`, `AppBootstrap`, `ErrorBoundary`, `MobileSessionProvider`, `ToastProvider`, `SplashGate`, `PushBootstrap`, `AppLockGate`, and `ThemedStack` (`headerShown: false`). On web, constrains app frame to `maxWidth: 428px` centered on `t.page`. |
| **App Lock Gate Modal** | `apps/mobile/lib/AppLockGate.tsx` | Native-only (`Platform.OS !== "web"`) full-screen lock `Modal` when `appLock.enabled` applies to the user's role on startup or after `timeoutMinutes` in background. Shows lock icon, "NarayanaOS is locked", biometric unlock button (`Unlock`), `Sign out` button, error label, and `ActivityIndicator`. |
| **Error Boundary Fallback** | `apps/mobile/lib/ErrorBoundary.tsx` | Full-screen centered `Card` on uncaught render crash: `error-outline` icon, "Something went wrong", message, screen pathname, truncated 4-frame stack, and `Try again` button. |
| **FunLoader (Splash / Loading)** | `apps/mobile/design-system/FunLoader.tsx` | Bouncing school logo (`assets/LOGO.png`) with squash-and-stretch shadow and rotating witty messages every 2s (e.g., *"Waking up the teacher..."*, *"Sharpening pencils..."*, *"Hiding the homework..."*). |
| **Global Toast Banner** | `apps/mobile/design-system/components.tsx` | Top-floating dark pill (`t.ink` background, `t.card` text, `check-circle` icon) animated from `translateY: -28` to `0` for `2600ms`. |
| **Offline Banner** | `apps/mobile/design-system/shell.tsx` | Supported by `AppShell` (`offline?: boolean` prop): dark bar (`#221d33`) with `cloud-off` icon and *"Offline — changes will sync automatically"*. *(Note: Currently no workspace shell passes `offline={true}` dynamically; attendance/driver use inline pending-sync cards instead.)* |

---

## 2. Public, Entry & Shared Utility Routes (`apps/mobile/app/`)

| Route | Source File | Screen Type | Access / Guard | Summary & Elements |
|---|---|---|---|---|
| `/` | `app/index.tsx` | Entry Redirect | None | Shows `FunLoader` while `session.status === "checking"`; redirects authenticated users to `dashboardPathForRole(role)`, otherwise `/login`. |
| `/login` | `app/login.tsx` | Auth Screen | Public | Neumorphic/glass lavender gradient login screen. Dark-mode toggle, animated school logo (`LOGO.png`), "Welcome Back" / "Sign in to continue", `LoginField` for Login ID (auto-uppercased) and Password (eye toggle), "Remember Me" checkbox (default checked), "Forgot Password?" link (triggers toast: *"Contact the school office to reset your password."*), gradient "Login" pill button with arrow badge, "New user? Request an account" link → `/new-user`, school identity footer (`NARAYANAOS` / `Your School. One App.` / `Attendance • Finance • Academics • Communication` / `LEARN • GROW • ACHIEVE`). |
| `/new-user` | `app/new-user.tsx` | Registration Request Form | Public | Scrollable form card: Back to login button, icon + "NEW USER / Request an account", fields: Full Name*, Login ID* (auto-uppercase), Phone Number*, Email (optional), Role* chip selector (`Teacher`, `Parent`, `Accountant`, `Driver`, `Principal` — note: `Admin` and `Super Admin` are NOT selectable here), Subject (* required if Teacher, optional otherwise), Address (optional), Password* (min 8 chars, eye toggle), Confirm Password*, error box, "Send request to admin" button. On success, swaps card to "Waiting for admin approval" confirmation with Request ID and "Back to login" button. |
| `/desktop` | `app/desktop.tsx` | Role Notice Screen | `WorkspaceGuard` (`["settings_manager"]`) | For `settings_manager` role (desktop-only). Shows user avatar/name/"Desktop only" label, `SectionCard` ("THIS ROLE IS DESKTOP ONLY") explaining settings aren't on mobile, `ListRow` "Open the web dashboard" (triggers `openWebsite("/")` alert), and `Logout from this device` button (logs out directly without `ConfirmDialog`). |
| `/support` | `app/support.tsx` | Shared Subpage | Any user (accessible from profile screens & `LOGIN_RETURN_KEY` allowlist) | Back button, hero tile + "Help & support", "CONTACT THE ADMIN" card with school admin phone (fetched from `/api/portal/support-contact` or fallback `6300038389`), green `Call {adminPhone}` button (`tel:` link), and office note. |

---

## 3. Legacy Flat Redirect Routes (`apps/mobile/app/`)

Kept purely for backwards compatibility with old deep links/notifications. Every file is a 3-line `<Redirect />`:

| Legacy Route | Source File | Redirects To |
|---|---|---|
| `/home` | `app/home.tsx` | `/teacher` |
| `/attendance` | `app/attendance.tsx` | `/teacher/attendance` |
| `/fees` | `app/fees.tsx` | `/parent` |
| `/payments` | `app/payments.tsx` | `/accountant/collections` |
| `/people` | `app/people.tsx` | `/admin/staff` |
| `/reports` | `app/reports.tsx` | `/admin/fees` |
| `/history` | `app/history.tsx` | `/teacher/history` |
| `/calendar` | `app/calendar.tsx` | `/teacher/academics` |
| `/messages` | `app/messages.tsx` | `/teacher/inbox` |
| `/profile` | `app/profile.tsx` | `/teacher/profile` |

---

## 4. Admin & Super Admin Workspace (`apps/mobile/app/admin/`)

**Layout & Guard:** `app/admin/_layout.tsx` wraps routes in `WorkspaceGuard` allowing `["admin", "super_admin"]`. Both roles share the exact same `AdminShell` (`subtitle="Administrator"`), 5 bottom tabs (`Home`, `Finance`, `Exams`, `Notices`, `Profile`), and identical screens. There are **no Super-Admin-only screens or UI differences** on mobile.

| Route | Source File | Implementation | Tab / Subpage | Key UI Sections & Interactions |
|---|---|---|---|---|
| `/admin` | `app/admin/index.tsx` | `AdminHome` | Tab 1 (`Home`) | Greeting + date eyebrow, Admin name + Profile avatar; Hero gradient card ("COLLECTED THIS MONTH", `Details` → `/admin/fees`, 7-day `BarChart`); 3 KPI tiles (`STUDENTS` → `/admin/students`, `PRESENT` staff → `/admin/staff`, `DUE` → `/admin/dues`); `FEE COLLECTION` progress bar + Total collected + Students with dues → `/admin/fees` + Expenses & cashflow → `/admin/expenses`; `PENDING APPROVALS` (up to 3 leave requests → `/admin/approvals`, count badge); 2×2 Quick Actions (`Finance`, `Staff`, `Approvals`, `Notices`); `RECENT PAYMENTS` (up to 4 items → `/admin/receipt/[id]`, `View all` → `/admin/fees`). |
| `/admin/fees` | `app/admin/fees.tsx` | `AdminFees` | Tab 2 (`Finance`) | Page title "Finance"; 3 stat cards (`COLLECTED`, `DUE`, `THIS MONTH`); `COLLECTION PROGRESS` card; `FINANCE POSITION` card (Total income, Total expense with salary/general breakdown, Net position); `FilterChips` (`All`, `Cash`, `Online`); `RECENT RECEIPTS` paginated list merging income & expenses (tapping income row opens `/admin/receipt/[id]`; "Load more transactions" / infinite scroll). |
| `/admin/exams` | `app/admin/exams.tsx` | `ExamsScreen` (`features/admin/screens/ExamsScreen.tsx`) | Tab 3 (`Exams`) | Page title "Exams"; `New exam` button (opens `BottomSheet` form); List of `SectionCard` per exam with type overline and date range. Tapping exam expands timetable papers + `Edit exam` (opens `BottomSheet`) & `Delete` (`ConfirmDialog`). |
| `/admin/notices` | `app/admin/notices.tsx` | `NoticesScreen` | Tab 4 (`Notices`) | Page title "Notices"; `New notice` button (visible to `super_admin`, `admin`, `settings_manager`, `principal`); `{N} PUBLISHED` list (shows first 10 with `View all`/`Show less` toggle); tapping a notice opens Edit `BottomSheet` (with Title, Body, Category chips, Audience chips, Save, and `Delete notice` → `ConfirmDialog`). |
| `/admin/profile` | `app/admin/profile.tsx` | `WorkspaceProfileScreen` | Tab 5 (`Profile`) | Identity row (Avatar, Name, `Administrator`, contact/ID); 3 stat cards (`STUDENTS` → `/admin/students`, `STAFF` → `/admin/staff`, `THIS MONTH` → `/admin/fees`); `MANAGE` 2×2 grid (`Staff directory` → `/admin/staff`, `Leave approvals` → `/admin/approvals`, `Fee collection` → `/admin/fees`, `Notices` → `/admin/notices`); `MORE` 2-card grid (`Reports & exports` → `openWebsite("/admin/reports")` popup, `Help & support` → `/support`); `Logout from this device` → `ConfirmDialog`. *(Note: `features/admin/screens/ManagementProfileScreen.tsx` is an older/duplicate copy missing `ConfirmDialog` wrapper around logout and unused by `app/admin/profile.tsx`.)* |
| `/admin/staff` | `app/admin/staff.tsx` | `StaffScreen` (`features/admin/screens/StaffScreen.tsx`) | Subpage | Page title "Staff"; 2×2 KPI grid (`PRESENT`, `LATE`, `ABSENT`, `ON ROLL`); `TODAY'S ATTENDANCE` progress bar; Search `TextField`; Status `FilterChips` (`All`, `Active`, `Inactive`); `Assign task` button → `/admin/tasks`; `SectionList` grouped into `TEACHING`, `DRIVERS`, `SUPPORT`, `ADMIN/OFFICE`, `OTHER/UNASSIGNED`. Tapping a teacher opens `/admin/staff/[id]` (driver/office rows have no detail page). |
| `/admin/staff/[id]` | `app/admin/staff/[id].tsx` | `StaffDetailScreen` (`features/admin/featureScreens/StaffDetailScreen.tsx`) | Detail View | Back link; Staff identity + Active/Inactive badge; 3 KPI cards (`BASE SALARY`, `PRESENT`, `ABSENT`); `SALARY & EMPLOYMENT` card (Base salary, Joining date, Employment type, Phone); `ATTENDANCE · {month}` card (counts, rate progress bar, up to 12 daily records). |
| `/admin/students` | `app/admin/students.tsx` | `StudentSearchScreen` (`features/admin/featureScreens/StudentSearchScreen.tsx`) | Subpage | Back link; Page title "Students"; Roll count subtitle; Search bar + `Search` pill button (plus `Clear search` link when active); Paginated `SectionList` grouped by `CLASS {X} · {N}` showing avatar, name, admission no, father name, and `Paid` badge or `{amount} due` text; tapping opens `/admin/student/[id]`. |
| `/admin/student/[id]` | `app/admin/student/[id].tsx` | `StudentDetailScreen` (`features/admin/featureScreens/StudentDetailScreen.tsx`) | Detail View | Back link; Student identity + `Dues pending`/`Fees paid` badge; 3 KPI cards (`TOTAL FEE`, `PAID`, `DUE`); `STUDENT DETAILS` card (Admission no, Gender & DOB, Parents, Phones, Address); `FEE SUMMARY` card (Committed total, Paid, Concession, Outstanding + status badge); `FEE BREAKDOWN` card (fee heads, if present); `PAYMENT HISTORY` card (tapping a payment opens `/admin/receipt/[id]`). **Read-only: no Edit button exists.** |
| `/admin/dues` | `app/admin/dues.tsx` | `DuesListScreen` (`features/admin/featureScreens/DuesListScreen.tsx`) | Subpage | Back link; Page title "Dues"; 3 KPI cards (`DUE`, `STUDENTS`, `AVG DUE`); `COLLECTION PROGRESS` card; `SectionList` grouped by class showing section total due and student rows (tapping opens `/admin/student/[id]`); "Load more students" button. |
| `/admin/approvals` | `app/admin/approvals.tsx` | `ApprovalsScreen` (`features/admin/screens/ApprovalsScreen.tsx`) | Subpage | Page title "Approvals"; Category `FilterChips` (`Leave`, `Changes`); Status `FilterChips` (`Pending`, `Approved`, `Rejected`). Leave cards show teacher avatar, name, dates, reason, and `Approve`/`Reject` buttons (when Pending). Change Request cards show action + entity, requester, up to 5 patched fields (for `edit`), and `Approve`/`Reject` (approving a `delete` change triggers `ConfirmDialog`). |
| `/admin/tasks` | `app/admin/tasks.tsx` | `TaskAssignScreen` (`features/admin/screens/TaskAssignScreen.tsx`) | Subpage | Page title "Assign task"; `NEW TASK` form card (Teacher live search input + selectable match rows, Title input, Details multiline input, Due date `YYYY-MM-DD` input, `Assign task` button); `OPEN TASKS · {N}` list with `Cancel` button per task. |
| `/admin/expenses` | `app/admin/expenses.tsx` | `ExpensesScreen` (`features/admin/screens/ExpensesScreen.tsx`) | Subpage | Page title "Expenses"; 3 summary cards (`INCOME`, `EXPENSE`, `BALANCE` from cash book); `RECENT EXPENSES · TAP FOR RECEIPTS` infinite-scroll list; tapping an expense row expands inline details and fetches linked debit vouchers. |
| `/admin/receipt/[id]` | `app/admin/receipt/[id].tsx` | `ReceiptDetailScreen` (`features/admin/featureScreens/ReceiptDetailScreen.tsx`) | Detail View | Back link; Page title "Receipt"; Hero card (Receipt no, date/time, status badge, Amount paid — strikethrough if cancelled, Balance after payment); `Share receipt link` button (uses native `Share.share` with generated link, disabled if cancelled); `STUDENT` card; `PAYMENT` card; `FEE ITEMS` card; `PAYMENT HISTORY` card (tapping other payments navigates to `/admin/receipt/[otherId]`). |

---

## 5. Principal Workspace (`apps/mobile/app/principal/`)

**Layout & Guard:** `app/principal/_layout.tsx` wraps routes in `WorkspaceGuard` allowing `["principal"]`, using `PrincipalShell` (`subtitle="Principal"`) and 5 bottom tabs (`Home`, `Verify`, `Staff`, `Exams`, `Profile`).

| Route | Source File | Implementation | Tab / Subpage | Differences vs. Admin |
|---|---|---|---|---|
| `/principal` | `app/principal/index.tsx` | `PrincipalHome` | Tab 1 (`Home`) | **Staff-first dashboard** (distinct from Admin): Greeting + Profile avatar; Hero gradient card showing `{present} of {total} staff present` (`View` → `/principal/staff`); 3 KPI cards (`ON ROLL` staff → `/principal/staff`, `STUDENTS` → `/principal/students`, `AWAITING` leave approvals → `/principal/approvals`); Second gradient hero card ("Assign a task" → `New task` → `/principal/tasks`); `TODAY'S ATTENDANCE` progress bar; `LEAVE APPROVALS` card (up to 3 pending → `/principal/approvals`); 2×2 Quick Actions (`Staff`, `Approvals`, `Attendance` → `/principal/staff`, `Profile`); `RECENT NOTICES` (up to 3, `View all` → `/principal/notices` if >3); `Send announcement to all staff` banner button → `/principal/notices`; `FEE POSITION` card (Collected, Dues, `Expenses & cashflow` → `/principal/expenses`). |
| `/principal/approvals` | `app/principal/approvals.tsx` | `ApprovalsScreen` | Tab 2 (`Verify`) | Identical to `/admin/approvals`. |
| `/principal/staff` | `app/principal/staff.tsx` | `StaffScreen` | Tab 3 (`Staff`) | Identical to `/admin/staff` (assign task links to `/principal/tasks`, detail links to `/principal/staff/[id]`). |
| `/principal/exams` | `app/principal/exams.tsx` | `ExamsScreen` | Tab 4 (`Exams`) | Identical to `/admin/exams` (includes Create/Edit/Delete exams). |
| `/principal/profile` | `app/principal/profile.tsx` | `WorkspaceProfileScreen` | Tab 5 (`Profile`) | Same component as `/admin/profile`, but `MANAGE` grid only shows 2 cards (`Staff directory`, `Leave approvals`), `STAFF` KPI links to `/principal/staff`, `THIS MONTH` finance KPI is non-clickable (`financeHref = null`). |
| `/principal/notices` | `app/principal/notices.tsx` | `NoticesScreen` | Subpage | Identical to `/admin/notices` (`canManage` includes `principal`, so full Create/Edit/Delete). |
| `/principal/tasks` | `app/principal/tasks.tsx` | `TaskAssignScreen` | Subpage | Identical to `/admin/tasks`. |
| `/principal/expenses` | `app/principal/expenses.tsx` | `ExpensesScreen` | Subpage | Identical to `/admin/expenses`. |
| `/principal/students` | `app/principal/students.tsx` | `StudentSearchScreen` | Subpage | Identical to `/admin/students` (links to `/principal/student/[id]`). |
| `/principal/student/[id]` | `app/principal/student/[id].tsx` | `StudentDetailScreen` | Detail View | Identical to `/admin/student/[id]` (links to `/principal/receipt/[id]`). |
| `/principal/staff/[id]` | `app/principal/staff/[id].tsx` | `StaffDetailScreen` | Detail View | Identical to `/admin/staff/[id]`. |
| `/principal/receipt/[id]` | `app/principal/receipt/[id].tsx` | `ReceiptDetailScreen` | Detail View | Identical to `/admin/receipt/[id]`. |

*(Note: Principal has **no** `/principal/fees` or `/principal/dues` route.)*

---

## 6. Accountant Workspace (`apps/mobile/app/accountant/`)

**Layout & Guard:** `app/accountant/_layout.tsx` wraps routes in `WorkspaceGuard` allowing `["accountant"]`, using `AccountantShell` (`subtitle="Accountant"`) and 5 bottom tabs (`Home`, `Collections`, `Dues`, `Notices`, `Profile`). **Strictly read-only on mobile** (no fee collection form, no notice creation, no expense creation).

| Route | Source File | Implementation | Tab / Subpage | Key UI Sections & Interactions |
|---|---|---|---|---|
| `/accountant` | `app/accountant/index.tsx` | `AccountantHome` | Tab 1 (`Home`) | Greeting + Profile avatar; Hero gradient card ("COLLECTED THIS MONTH", `Receipts` → `/accountant/collections`, 7-day `BarChart`); 3 KPI cards (`COLLECTED` → `/accountant/collections`, `DUE` → `/accountant/dues`, `WITH DUES` → `/accountant/dues`); `COLLECTION PROGRESS` progress bar; 3-tile Quick Actions (`Collections`, `Dues`, `Profile` — **note: 3 items in a 2-col 48% grid leaves an asymmetric 2nd row with 1 tile**); `INCOME VS EXPENSE` card (Income, Expense, Net position, `Expenses & cashflow` → `/accountant/expenses`); `RECENT RECEIPTS` (up to 4 txns → `/accountant/receipt/[id]`, `View all` → `/accountant/collections`). |
| `/accountant/collections` | `app/accountant/collections.tsx` | `AccountantCollections` | Tab 2 (`Collections`) | Page title "Collections"; 2 KPI cards (`RECEIPTS` count, `{FILTER} TOTAL`); `FilterChips` (`All`, `Cash`, `Online`); `{N} TRANSACTIONS` list merging fee payments & expenses (tapping income row opens `/accountant/receipt/[id]`; infinite scroll + "Load more transactions"). |
| `/accountant/dues` | `app/accountant/dues.tsx` | `DuesListScreen` | Tab 3 (`Dues`) | Identical to `/admin/dues` (links to `/accountant/student/[id]`). |
| `/accountant/notices` | `app/accountant/notices.tsx` | `NoticesScreen` | Tab 4 (`Notices`) | Read-only mode (`canManage === false` for `accountant`): hides `New notice` button, hides chevrons, tapping rows does nothing. |
| `/accountant/profile` | `app/accountant/profile.tsx` | `WorkspaceProfileScreen` | Tab 5 (`Profile`) | Same component as `/admin/profile`, `MANAGE` grid shows 2 cards (`Collections`, `Outstanding dues`), `STAFF` KPI is non-clickable (shows `attendance.total`), `STUDENTS` → `/accountant/students`, `THIS MONTH` → `/accountant/collections`. |
| `/accountant/expenses` | `app/accountant/expenses.tsx` | `ExpensesScreen` | Subpage | Identical to `/admin/expenses`. |
| `/accountant/students` | `app/accountant/students.tsx` | `StudentSearchScreen` | Subpage | Identical to `/admin/students` (links to `/accountant/student/[id]`). |
| `/accountant/student/[id]` | `app/accountant/student/[id].tsx` | `StudentDetailScreen` | Detail View | Identical to `/admin/student/[id]` (links to `/accountant/receipt/[id]`). |
| `/accountant/receipt/[id]` | `app/accountant/receipt/[id].tsx` | `ReceiptDetailScreen` | Detail View | Identical to `/admin/receipt/[id]`. |

---

## 7. Teacher Workspace (`apps/mobile/app/teacher/`)

**Layout & Guard:** `app/teacher/_layout.tsx` wraps routes in `WorkspaceGuard` allowing `["teacher"]` and mounts `TeacherDataProvider`. `TeacherShell` (`subtitle="Teacher"`) provides 5 bottom tabs (`Home`, `Attend.`, `Academics`, `Inbox`, `Profile`) gated by `useMobilePortalConfig()` (`portals.teacherPortal`, `teacherTabs.attendance`, `teacherTabs.homework`, `teacherTabs.assignments`, `modules.exams`).

| Route | Source File | Implementation | Tab / Subpage | Key UI Sections & Interactions |
|---|---|---|---|---|
| `/teacher` | `app/teacher/index.tsx` | `TeacherHome` | Tab 1 (`Home`) | Greeting + date eyebrow, Teacher name, Bell icon (→ `/teacher/inbox`), Avatar (→ `/teacher/profile`); Check-in Hero (green "Checked in · {time}" + `Check out` button OR blue gradient "You haven't checked in" / "Day complete" + `Check in` / `View` button → `/teacher/attendance`); `TODAY'S CLASSES` card (`Timetable` link → `/teacher/academics`, currently renders `EmptyState`: *"Your timetable will appear here once the school publishes it."*); `TASKS` card (up to 2 open tasks → `/teacher/tasks`, `View all` link); 2×2 Quick Actions (`Attendance`, `Academics`, `Tasks`, `Inbox`); 3 KPI tiles (`Attendance %`, `Present days`, `Late marks`); `NOTICES & EVENTS` card (next upcoming holiday + `View full school calendar` → `/teacher/academics`); dashed `View full history` CTA → `/teacher/history`. |
| `/teacher/attendance` | `app/teacher/attendance.tsx` | `TeacherAttendance` | Tab 2 (`Attend.`) | Greeting header; Today's status `ProgressRing` card (check-in time, Check in / Check out / Month %); Location status banner (`Hero` or permission-denied error card with `Open settings` button); `PROXIMITY` bar card (when `< 500m` and not bypassed); Error card (if marking error); Offline pending queue card (`Retry now`); `Check in` button (disabled unless `canCheckIn`), `Check out` button (always enabled), `Refresh location` button (hidden if `ATTENDANCE_BYPASS_GPS_AND_TIME`); 3 KPI tiles (`Present`, `Absent`, `Leave`); `THIS MONTH` `MonthCalendar` legend grid; Footer notes. Triggers `SelfieCaptureModal` when `requireSelfie` is enabled. |
| `/teacher/academics` | `app/teacher/academics.tsx` | `TeacherAcademics` | Tab 3 (`Academics`) | Page title "Academics"; `MY ASSIGNMENT` card (Subject, Employee ID, Employment type); `THIS MONTH` progress card (Attendance %, Days recorded); `HOMEWORK` card (`Post homework` → `/teacher/homework`); `EXAM TIMETABLES` card (`View exam timetables` → `/teacher/exams`); **3 EmptyState placeholder cards**: `TODAY'S TIMETABLE`, `SYLLABUS PROGRESS`, `HOMEWORK TO REVIEW`; `SCHOOL CALENDAR` (up to 6 upcoming holidays). |
| `/teacher/inbox` | `app/teacher/inbox.tsx` | `TeacherInbox` | Tab 4 (`Inbox`) | Page title "Messages"; `FROM THE OFFICE` list (filtered to `management_declared` holidays >= today); `NOTICES & EVENTS` footer card (up to 5 non-management upcoming holidays/events). |
| `/teacher/profile` | `app/teacher/profile.tsx` | `TeacherProfile` | Tab 5 (`Profile`) | Blue gradient identity card (Avatar, Name, Role · Subject, Employee ID / contact); 3 KPI tiles (`Attendance %`, `Present`, `Late`); `THIS MONTH` attendance rate progress bar; `MY DETAILS` card (Employee ID, Phone, Biometric ID); `MORE` card (`Attendance history` → `/teacher/history`, `My tasks` → `/teacher/tasks`, `Documents & payslips` → `openWebsite("/teacher/salary")`, `Help & support` → `/support`); `Logout from this device` → `ConfirmDialog`. |
| `/teacher/homework` | `app/teacher/homework.tsx` | `TeacherHomework` | Subpage | Page title "Homework"; `POST HOMEWORK` form card (Subject text input, `CLASS` chips `Nur`..`10`, `SECTION (OPTIONAL)` chips `A`..`E`, Title input, Description multiline input, Due date `YYYY-MM-DD` input, `Post homework` button); `RECENTLY POSTED` list. |
| `/teacher/tasks` | `app/teacher/tasks.tsx` | `TeacherTasks` | Subpage | Page title "Tasks"; Open/done summary subtitle; Task rows with `Mark done` pill button (calls `updateTaskStatus` and refreshes) or `Done` label. |
| `/teacher/history` | `app/teacher/history.tsx` | `TeacherHistory` | Subpage | Page title "History"; 4 KPI tiles (`This month %`, `Present`, `Late`, `Absent`); `FilterChips` (`All`, `Present`, `Late`, `Absent`); `{N} RECORDS` sorted newest-first list with status icon, date, check-in–check-out time, and status `Badge`. |
| `/teacher/exams` | `app/teacher/exams.tsx` | `TeacherExamsRoute` | **Stub / Incomplete Subpage** | Renders only static centered text: *"Teacher Exams — Timetable view only — create/edit actions are restricted to administrators."* No timetable list or data fetching is implemented. |
| `/teacher/face` | `app/teacher/face.tsx` | `FaceAttendanceScreen` (`.native.tsx` / `.web.tsx`) | **Unlinked Subpage** (reachable via deep link/router) | **Native:** Kiosk/self face-recognition attendance screen with Back button, status pill (`Approved` / `Checking` / `Pending` / `Blocked`), live front `FaceCamera` with oval guide, liveness checklist (`Blink once`, `Turn left, then right`, `One face in frame`), `Verify face` button, recognized state (`Check in` / `Check out`), success state (`Scan next teacher`), and offline sync button. **Web:** Static fallback message (*"Face attendance needs the mobile app"*). *(Note: No button in `app/teacher/` currently navigates to `/teacher/face`.)* |
| *(Modal)* `SelfieCaptureModal` | `features/teacher/SelfieCaptureModal.tsx` | Modal on `/teacher/attendance` | Modal | Front camera preview (`CameraView`), permission prompt if denied, `Cancel` and `Take selfie` buttons, uploads selfie before submitting attendance (falls back to local URI if offline). |

---

## 8. Parent Workspace (`apps/mobile/app/parent/`)

**Layout & Guard:** `app/parent/_layout.tsx` wraps routes in `WorkspaceGuard` allowing `["parent"]` and mounts `SelectedChildProvider` (shared across all parent tabs). `ParentShell` (`subtitle="Parent portal"`) provides 5 bottom tabs (`Home`, `Finance`, `Attend.`, `Homework`, `Profile`) gated by `useMobilePortalConfig()`.

| Route | Source File | Implementation | Tab / Subpage | Key UI Sections & Interactions |
|---|---|---|---|---|
| `/parent` | `app/parent/index.tsx` | `ParentHome` | Tab 1 (`Home`) | Greeting ("Welcome · {greeting}") + Parent name; `ChildSwitcher` (chips if >1 child); Child identity card (Avatar, Name, Class/Section/Adm No, Class badge); `FEES DUE` gradient hero (shown only if `fees.due > 0`; `Pay now` button triggers toast: *"Please pay at the school office or web portal."*); `SERVICES` 5-tile flex grid (`Receipts` → `/parent/fees`, `Report card` → `openWebsite("/portal/exams")`, `Timetable` → `openWebsite("/portal/calendar")`, `Message` → `/parent/messages`, `Hall ticket` → `/parent/hall-ticket`); `RECENT RECEIPTS` card (up to 3 payments + `View all` → `/parent/fees`); `HOMEWORK` card (up to 2 non-overdue items + `N due` badge → `/parent/homework`); `SCHOOL NOTICES` card (up to 3 notices); `Message the school` full-width pill CTA → `/parent/messages`. |
| `/parent/fees` | `app/parent/fees.tsx` | `ParentFeesScreen` | Tab 2 (`Finance`) | Page title "Finance"; `ChildSwitcher`; Child identity card; `OUTSTANDING` gradient hero (`All clear` or due amount + paid/total summary + `Pay now` toast button); `PAYMENT HISTORY` with dynamic payment-method `FilterChips` (shown if >1 method exists besides `All`); Payment rows (tapping non-cancelled row fetches receipt and opens native `Share` sheet). |
| `/parent/attendance` | `app/parent/attendance.tsx` | `ParentAttendanceScreen` | Tab 3 (`Attend.`) | Page title "Attendance"; `ChildSwitcher`; Child identity card with `% present` badge; Month selector pill (`<` `{Month Year}` `>`, next disabled at current month); `SUMMARY` card (4 tonal tiles: `Present`, `Absent`, `Late`, `Present %` + total days label); `DAY BY DAY` list of attendance records with in/out times. |
| `/parent/homework` | `app/parent/homework.tsx` | `ParentHomeworkScreen` | Tab 4 (`Homework`) | Page title "Homework"; `ChildSwitcher`; Child identity card with `{N} given` badge; List of homework cards (Subject 4-letter tonal code tile, title, assigned date, due/overdue badge, description). |
| `/parent/profile` | `app/parent/profile.tsx` | `ParentProfileScreen` | Tab 5 (`Profile`) | Page title "Profile"; Identity card (Avatar, "Welcome", Parent name, Class badge, "Parent of {student}", contact); `ChildSwitcher`; `MY CHILDREN` card (shown if >1 linked child); `FEE RECEIPTS` card (recent payments + outstanding reminder row); `MESSAGE SETTINGS` card (5 `Switch` toggles for `Fee reminders`, `Attendance`, `Homework`, `Notices`, `Exam results` — or retry row if failed); `MORE` card (`Documents & receipts` → `openWebsite("/portal/downloads")`, `Help & support` → `/support`); `Logout from this device` → `ConfirmDialog`. |
| `/parent/hall-ticket` | `app/parent/hall-ticket.tsx` | `ParentHallTicketScreen` | Subpage | Page title "Hall Ticket"; `ChildSwitcher`; List of published exams; tapping an exam expands inline hall ticket card (student avatar/name/admission/class, paper timetable list, bulleted `generalInstructions`). |
| `/parent/messages` | `app/parent/messages.tsx` | `ParentMessagesScreen` | Subpage | Page title "Messages"; `ChildSwitcher`; `SCHOOL INBOX` notice cards (read-only list from summary notices); Floating Action Button (`edit` icon) at bottom-right opens `BottomSheet` ("Message the school") with multiline message input and `Send message` primary button (POSTs enquiry). |

---

## 9. Driver Workspace (`apps/mobile/app/driver/`) *(Additional Existing Role)*

Although not listed in the 6 primary audit roles in the prompt, the `driver` workspace exists in `apps/mobile/app/driver/`. **Layout & Guard:** `app/driver/_layout.tsx` (`WorkspaceGuard` for `["driver"]` + `DriverDemoProvider`); `DriverShell` (`subtitle="Driver"`, 3 bottom tabs: `Home`, `Route`, `Profile`, gated by `portals.driverPortal && modules.transport`).

| Route | Source File | Key UI Sections & Interactions |
|---|---|---|
| `/driver` | `app/driver/index.tsx` | Header with Refresh button & Profile avatar; `ASSIGNED BUS` gradient hero (Bus No, model, seats, route badges, mode badge); `DRIVER ATTENDANCE` card (`Verify face` opens `FaceCheckModal` — **demo-only on-device simulation**); `LOCATION ACCESS` card (`SCREEN-OFF READY` / `PRECISE NEEDED` / `WHILE USING` / `NEEDED` badge, `Enable location` and `How to` → `LocationTutorialModal`); `START ROUTE` / `TODAY'S JOURNEY` card (Idle: `Morning pickup`/`Evening drop` chips + `SwipeToStart` → Start confirmation `BottomSheet`; Active: pulsing live dot, elapsed timer, progress bar, Distance/km/h/Stops tiles, next stop card with `Count`/`Update` → Stop Count `BottomSheet` with `+/-` stepper, `SwipeToStart` danger → End confirmation `BottomSheet`; Completed: summary + `Start evening drop` button); 3 daily summary `StatTile`s; `GPS STATUS` card. |
| `/driver/route` | `app/driver/route.tsx` | Header with route code & journey status badge; Route progress card; 3 `StatTile`s; `STOP TIMELINE` vertical stepper list (tapping stop opens Stop Count `BottomSheet` if journey active); `GPS QUALITY` card; `Correct a stop count` button. |
| `/driver/profile` | `app/driver/profile.tsx` | Gradient driver identity hero; 3 status tiles (Attendance, Journey, Location); `DRIVER DETAILS` card (Employee ID, Phone, Driving licence, Assigned bus, Assigned route); `LOCATION PERMISSION` card (`Show me how` → `LocationTutorialModal`); `Sign out` button → `ConfirmDialog`. |
| *(Modals)* | `FaceCheckModal.tsx`, `LocationTutorialModal.tsx` | `FaceCheckModal`: Front camera oval + animated green scan line + simulated 1.6s match (explicitly labeled *"Demo verification only"*). `LocationTutorialModal`: Mock Android Settings phone frame illustrating *"Allow all the time"* + *"Use precise location"* with `Open phone settings` button. |
