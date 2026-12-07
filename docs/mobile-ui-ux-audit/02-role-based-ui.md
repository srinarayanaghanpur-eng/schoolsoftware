# 02 — Role-Based UI Specification

This document details the exact frontend experience for each role in NarayanaOS Mobile.

> **Important Finding on `super_admin` vs `admin`:**
> In `apps/mobile/lib/roleRouting.ts` (`workspaceForRole`) and `apps/mobile/app/admin/_layout.tsx`, both `"admin"` and `"super_admin"` resolve to `WorkspaceKind = "admin"` and route to `/admin`. No screen inside `apps/mobile/` checks `profile.role === "super_admin"` for extra tabs, buttons, or views. On mobile, **Super Admin and Admin have an identical UI**.
>
> **Other Roles in Codebase:** `driver` has a full 3-tab mobile workspace (`/driver`), and `settings_manager` is routed to a single desktop-only notice screen (`/desktop`).

---

## 1. Role Comparison Matrix

| Feature / Surface | Super Admin | Admin | Principal | Accountant | Teacher | Parent |
|---|---|---|---|---|---|---|
| **Workspace Root** | `/admin` | `/admin` | `/principal` | `/accountant` | `/teacher` | `/parent` |
| **Header Subtitle** | `Administrator` | `Administrator` | `Principal` | `Accountant` | `Teacher` | `Parent portal` |
| **Bottom Tabs (5)** | Home, Finance, Exams, Notices, Profile | Home, Finance, Exams, Notices, Profile | Home, Verify, Staff, Exams, Profile | Home, Collections, Dues, Notices, Profile | Home, Attend., Academics, Inbox, Profile | Home, Finance, Attend., Homework, Profile |
| **Dashboard Lead Focus** | Collections + 7d BarChart | Collections + 7d BarChart | Staff Attendance + Task Assign | Collections + 7d BarChart | Self Check-in + Classes/Tasks | Child Card + Fees Due |
| **Student Search & Profile** | Yes (read-only) | Yes (read-only) | Yes (read-only) | Yes (read-only) | No | Own linked children only |
| **Staff Directory & Detail** | Yes | Yes | Yes | No | No | No |
| **Leave & Change Approvals** | Yes (Approve/Reject) | Yes (Approve/Reject) | Yes (Approve/Reject) | No | No | No |
| **Assign Tasks to Teachers** | Yes (via Staff → Assign) | Yes (via Staff → Assign) | Yes (Home hero + Staff) | No | View & `Mark done` only | No |
| **Exams CRUD** | Yes (Create/Edit/Delete) | Yes (Create/Edit/Delete) | Yes (Create/Edit/Delete) | No | Stub screen ("Timetable view only") | Read-only Hall Tickets |
| **Notices Management** | Full CRUD | Full CRUD | Full CRUD | Read-only list | Read-only from `holidays` | Read-only from `summary.notices` |
| **Finance / Receipts** | Finance tab + Dues + Expenses + Receipt Share | Finance tab + Dues + Expenses + Receipt Share | Fee summary card + Expenses + Student receipts | Collections + Dues + Expenses + Receipt Share | No | Own child receipts + Share |
| **Homework** | No | No | No | No | Post + view recent | View per child |
| **Attendance Marking** | No | No | No | No | GPS (+ Selfie / Face kiosk) | View child's monthly record |
| **Portal Feature Flag Gating** | None | None | None | None | Yes (`useMobilePortalConfig`) | Yes (`useMobilePortalConfig`) |

---

## 2. Super Admin (`role: "super_admin"`)

- **Dashboard Layout (`/admin`):** Identical to Admin (Money-first).
  1. `ScreenHeader`: `"{greeting} · {date}"`, user `displayName`, Profile avatar button.
  2. Blue Gradient Hero: `COLLECTED THIS MONTH`, total `₹`, `Details` white pill → `/admin/fees`, 7-day `BarChart`.
  3. 3 KPI Cards: `STUDENTS` (→ `/admin/students`), `PRESENT` staff (`present/total` → `/admin/staff`), `DUE` (→ `/admin/dues`).
  4. `FEE COLLECTION` Card: Progress bar (`%`), Total Collected row, Students with dues row (→ `/admin/fees`), `Expenses & cashflow` row (→ `/admin/expenses`).
  5. `PENDING APPROVALS` Card: Up to 3 pending leave requests (→ `/admin/approvals`).
  6. 2×2 Quick Actions Grid: `Finance`, `Staff`, `Approvals`, `Notices`.
  7. `RECENT PAYMENTS` Card: Up to 4 transactions (income rows → `/admin/receipt/[id]`), `View all` → `/admin/fees`.
- **Bottom Tab Navigation:**
  1. `Home` (`/admin`, `home`)
  2. `Finance` (`/admin/fees`, `receipt-long`)
  3. `Exams` (`/admin/exams`, `school`)
  4. `Notices` (`/admin/notices`, `campaign`)
  5. `Profile` (`/admin/profile`, `person`)
- **Visible Modules & Role-Specific Screens:** All `/admin/*` screens (`index`, `fees`, `exams`, `notices`, `profile`, `staff`, `staff/[id]`, `students`, `student/[id]`, `dues`, `approvals`, `tasks`, `expenses`, `receipt/[id]`).
- **Available Buttons & Actions:**
  - Create/Edit/Delete Exams (modal sheet + confirm dialog).
  - Create/Edit/Delete Notices (modal sheet + confirm dialog).
  - Approve/Reject Teacher Leave Requests & Entity Change Requests (with delete confirmation dialog).
  - Assign & Cancel Teacher Tasks.
  - Search Students, view Dues, inspect Student Details, inspect Staff Details, expand Expense Vouchers, Share Receipt Links.
  - Open web dashboard `/admin/reports` via confirmation alert; open `/support`; Log out.
- **Super Admin vs Admin Differences on Mobile:** None. Super Admin system-level features (user/role/permission matrix, settings) exist only on the web dashboard.

---

## 3. Admin (`role: "admin"`)

- **Dashboard Layout, Tabs, Visible Modules, Buttons, Actions, and Screens:** 100% identical to Super Admin above (`/admin/*`).
- **Key Difference from Principal Dashboard:**
  - Admin's Home leads with **Fees Collected This Month + 7-day BarChart**; Principal's Home leads with **Staff Present Today**.
  - Admin has `Finance` (`fees`) and `Notices` in its bottom tab bar; Principal replaces those two tabs with `Verify` (`approvals`) and `Staff` (`staff`).
  - Admin has a `/admin/dues` route and `Fee collection` + `Notices` tiles in Profile `MANAGE`; Principal has no `/principal/fees` or `/principal/dues` route and only `Staff directory` + `Leave approvals` in Profile `MANAGE`.

---

## 4. Principal (`role: "principal"`)

- **Dashboard Layout (`/principal`):** Staff-first snapshot.
  1. `ScreenHeader`: `"{greeting} · {date}"`, user `displayName`, Profile avatar button → `/principal/profile`.
  2. Blue Gradient Hero 1: `groups` icon tile, `"{present} of {total} staff present"`, `"{late} late · {absent} absent"`, `View` white pill → `/principal/staff`.
  3. 3 KPI Cards: `ON ROLL` (staff count → `/principal/staff`), `STUDENTS` (→ `/principal/students`), `AWAITING` (pending leave count → `/principal/approvals`).
  4. Blue Gradient Hero 2: `"Assign a task"` / `"Delegate work to any teacher in seconds"`, `New task` white pill → `/principal/tasks`.
  5. `TODAY'S ATTENDANCE` Card: `Staff present` progress bar (`present / total`).
  6. `LEAVE APPROVALS` Card: Badge with pending count, up to 3 leave items → `/principal/approvals`.
  7. 2×2 Quick Actions Grid: `Staff` (→ `/principal/staff`), `Approvals` (→ `/principal/approvals`), `Attendance` (→ `/principal/staff`), `Profile` (→ `/principal/profile`).
  8. `RECENT NOTICES` Card: Up to 3 notices + `View all` (if >3) → `/principal/notices`.
  9. `Send announcement to all staff` full-width card button → `/principal/notices`.
  10. `FEE POSITION` Card (secondary): Collected to date, Outstanding dues count, `Expenses & cashflow` row → `/principal/expenses`.
- **Bottom Tab Navigation:**
  1. `Home` (`/principal`, `home`)
  2. `Verify` (`/principal/approvals`, `task-alt`)
  3. `Staff` (`/principal/staff`, `group`)
  4. `Exams` (`/principal/exams`, `school`)
  5. `Profile` (`/principal/profile`, `person`)
- **Visible Modules & Subpages:** `approvals`, `staff`, `staff/[id]`, `tasks`, `exams`, `notices`, `expenses`, `students`, `student/[id]`, `receipt/[id]`, `profile`.
- **Available Buttons & Actions:**
  - Same write capabilities as Admin on mobile: Approve/Reject Leave & Change Requests, Assign/Cancel Teacher Tasks, Create/Edit/Delete Exams, Create/Edit/Delete Notices (`principal` is explicitly included in `canManage` in `app/admin/notices.tsx`).
  - Read-only access to Student Search, Student Detail, Staff Detail, Expenses & Debit Vouchers, and Receipt Sharing.
- **Principal Profile Differences (`/principal/profile`):**
  - Stat cards: `STUDENTS` (clickable → `/principal/students`), `STAFF` (clickable → `/principal/staff`), `THIS MONTH` (non-clickable — displays `monthlyCollection`).
  - `MANAGE` grid (2 cards): `Staff directory`, `Leave approvals`.

---

## 5. Accountant (`role: "accountant"`)

- **Dashboard Layout (`/accountant`):** Money-first, **strictly read-only**.
  1. `ScreenHeader`: `"{greeting} · {date}"`, user `displayName`, Profile avatar button → `/accountant/profile`.
  2. Blue Gradient Hero: `COLLECTED THIS MONTH`, total `₹`, `Receipts` white pill → `/accountant/collections`, 7-day `BarChart`.
  3. 3 KPI Cards: `COLLECTED` (→ `/accountant/collections`), `DUE` (→ `/accountant/dues`), `WITH DUES` (→ `/accountant/dues`).
  4. `COLLECTION PROGRESS` Card: `Against total demand` progress bar.
  5. Quick Actions Grid (3 tiles in 2-col layout): `Collections` (→ `/accountant/collections`), `Dues` (→ `/accountant/dues`), `Profile` (→ `/accountant/profile`).
  6. `INCOME VS EXPENSE` Card: Total Income (Fees + Other), Total Expense (Salary + General), Net Position, `Expenses & cashflow` row (→ `/accountant/expenses`).
  7. `RECENT RECEIPTS` Card: Up to 4 merged transactions (income rows → `/accountant/receipt/[id]`), `View all` → `/accountant/collections`.
- **Bottom Tab Navigation:**
  1. `Home` (`/accountant`, `dashboard`)
  2. `Collections` (`/accountant/collections`, `receipt-long`)
  3. `Dues` (`/accountant/dues`, `schedule`)
  4. `Notices` (`/accountant/notices`, `campaign`)
  5. `Profile` (`/accountant/profile`, `person-outline`)
- **Visible Modules & Subpages:** `collections`, `dues`, `expenses`, `notices` (read-only), `students`, `student/[id]`, `receipt/[id]`, `profile`.
- **Hidden / Absent vs Admin & Principal:**
  - No `Staff`, `Approvals`, `Tasks`, or `Exams` screens.
  - No "Collect Fee / Record Payment" form (explicitly deferred to web dashboard).
  - In `NoticesScreen`, `canManage` is `false` — no `New notice` button, no tap-to-edit, no delete.
- **Accountant Profile Differences (`/accountant/profile`):**
  - Stat cards: `STUDENTS` (clickable → `/accountant/students`), `STAFF` (non-clickable, shows `attendance.total` — note: `/api/admin/attendance/summary` is fetched), `THIS MONTH` (clickable → `/accountant/collections`).
  - `MANAGE` grid (2 cards): `Collections`, `Outstanding dues`.

---

## 6. Teacher (`role: "teacher"`)

- **Dashboard Layout (`/teacher`):**
  1. `ScreenHeader`: `"{greeting} · {date}"`, teacher name, Notification Bell (→ `/teacher/inbox`), Avatar (→ `/teacher/profile`).
  2. Check-in Hero:
     - If `checkedIn`: Green `Hero` (`"Checked in · {time}"`, status label, `Check out` white pill → `/teacher/attendance`).
     - If not `checkedIn`: Blue gradient Hero (`"Day complete"` if `checkedOut`, else `"You haven't checked in"`, subtitle, `Check in` / `View` white pill → `/teacher/attendance`).
  3. `TODAY'S CLASSES` Card: `Timetable` header link (→ `/teacher/academics`) + static `EmptyState` (*"Your timetable will appear here once the school publishes it."*).
  4. `TASKS` Card: `View all` link (→ `/teacher/tasks`) + up to 2 open assigned tasks (tapping → `/teacher/tasks`).
  5. 2×2 Quick Actions Grid: `Attendance` (→ `/teacher/attendance`), `Academics` (→ `/teacher/academics`), `Tasks` (→ `/teacher/tasks`), `Inbox` (→ `/teacher/inbox`).
  6. 3 KPI Tiles: `Attendance %`, `Present days`, `Late marks`.
  7. `NOTICES & EVENTS` Card: Next upcoming holiday + `View full school calendar` row (→ `/teacher/academics`).
  8. Dashed CTA: `View full history` (→ `/teacher/history` + toast).
- **Bottom Tab Navigation (Portal-Config Gated):**
  1. `Home` (`/teacher`, `home`)
  2. `Attend.` (`/teacher/attendance`, `how-to-reg`) — hidden if `!cfg.teacherTabs.attendance`
  3. `Academics` (`/teacher/academics`, `school`) — hidden if `!cfg.teacherTabs.homework && !cfg.teacherTabs.assignments`
  4. `Inbox` (`/teacher/inbox`, `mail-outline`)
  5. `Profile` (`/teacher/profile`, `person`) — always visible even if `portals.teacherPortal === false`
- **Role-Specific Screens & Actions:**
  - `/teacher/attendance`: GPS geofence check-in/out (or bypass mode), optional `SelfieCaptureModal`, offline queue sync, month calendar grid.
  - `/teacher/homework`: Post homework form (Subject, Class chips, Section chips, Title, Description, Due date) + recently posted list.
  - `/teacher/tasks`: Complete assigned tasks (`Mark done`).
  - `/teacher/history`: Filterable (`All`, `Present`, `Late`, `Absent`) attendance log.
  - `/teacher/academics`: Assignment details, attendance progress, links to Homework & Exams, 3 placeholder EmptyStates (Timetable, Syllabus, Homework to Review), and School Calendar.
  - `/teacher/exams`: **Incomplete stub screen** showing static text only.
  - `/teacher/face`: **Unlinked on-device face recognition kiosk/self check-in screen** (native only; web shows static notice).
  - `/teacher/profile`: `Documents & payslips` opens website `/teacher/salary`; `Help & support` → `/support`; `Logout`.

---

## 7. Parent (`role: "parent"`)

- **Dashboard Layout (`/parent`):**
  1. `ScreenHeader`: `"Welcome · {greeting}"`, parent name (no trailing bell/avatar).
  2. `ChildSwitcher` horizontal pill tabs (rendered whenever `linkedStudents.length >= 2`; selection persists across all parent tabs via `SelectedChildProvider`).
  3. Child Identity Card: Avatar initials, student name, `Class {X}{Sec} · Adm {no}`, Class badge.
  4. `FEES DUE` Hero (rendered **only** if `fees.due > 0`): Blue gradient card showing `₹{due}`, `"Pay at the school office or web portal"`, white `Pay now` pill (shows toast — no in-app payment gateway).
  5. `SERVICES` Grid (5 tiles in 3-col flex grid):
     - `Receipts` → `/parent/fees`
     - `Report card` → `openWebsite("/portal/exams")` popup
     - `Timetable` → `openWebsite("/portal/calendar")` popup
     - `Message` → `/parent/messages`
     - `Hall ticket` → `/parent/hall-ticket`
  6. `RECENT RECEIPTS` Card (shown if `recentPayments.length > 0`): Up to 3 recent payments + `View all` → `/parent/fees`.
  7. `HOMEWORK` Card: `N due` badge (if >0), up to 2 non-overdue homework items → `/parent/homework`.
  8. `SCHOOL NOTICES` Card: Up to 3 notice cards with title, date badge, and body.
  9. `Message the school` solid blue pill CTA → `/parent/messages`.
- **Bottom Tab Navigation (Portal-Config Gated):**
  1. `Home` (`/parent`, `home`)
  2. `Finance` (`/parent/fees`, `receipt-long`) — hidden if `!cfg.parentTabs.fees`
  3. `Attend.` (`/parent/attendance`, `event-available`) — hidden if `!cfg.parentTabs.attendance`
  4. `Homework` (`/parent/homework`, `menu-book`) — hidden if `!cfg.parentTabs.homework`
  5. `Profile` (`/parent/profile`, `person`) — always visible
- **Role-Specific Screens & Actions:**
  - `/parent/fees`: Child switcher, outstanding hero, payment method filter chips, tap payment row to share formatted receipt text via native share sheet.
  - `/parent/attendance`: Child switcher, month navigator (`<` `Month Year` `>`), 4 summary tiles (`Present`, `Absent`, `Late`, `Present %`), day-by-day list.
  - `/parent/homework`: Child switcher, count badge, homework cards with subject code tile & overdue/due badge.
  - `/parent/hall-ticket`: Child switcher, exam list; tap exam to expand hall ticket details, timetable, and instructions.
  - `/parent/messages`: Child switcher, read-only school notice list (`SCHOOL INBOX`), floating `+`/`edit` FAB → `BottomSheet` to compose & send an enquiry to school office/class teacher.
  - `/parent/profile`: Identity card, child switcher, `MY CHILDREN` card (if >1 child), `FEE RECEIPTS` summary card, `MESSAGE SETTINGS` card (5 notification preference `Switch` toggles), `MORE` (`Documents & receipts` → `openWebsite("/portal/downloads")`, `Help & support` → `/support`), `Logout`.
