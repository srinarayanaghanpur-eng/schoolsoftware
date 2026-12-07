# 08 — HTML Demo Handoff Specification

This specification enables an independent AI coding agent to build a **complete, standalone, zero-backend HTML/CSS/JavaScript interactive prototype** of the NarayanaOS mobile ERP application, faithfully recreating every screen, role experience, navigation path, modal, form, and state from the audited React Native / Expo codebase.

---

## 1. Prototype Architecture & Shell Requirements

### 1.1 Viewport & Mobile Frame
- Target Android mobile screens (`360px–428px` width):
  - On desktop viewports (`> 460px`), center a `428px` max-width mobile app shell (`height: 100dvh`, `max-height: 900px` optional or full viewport height, rounded `28px` frame with subtle shadow over `var(--page)` backdrop).
  - On mobile viewports (`<= 460px`), fill `100vw × 100dvh` cleanly with zero horizontal overflow.
- Load **Plus Jakarta Sans** from Google Fonts (`weights: 400, 500, 600, 700, 800`) and **Material Icons** (`Material Icons` / `Material Symbols`) so every icon glyph matches the app.

### 1.2 Theme System (Light & Dark Mode)
Implement CSS variables toggled via `data-theme="light" | "dark"` on the root frame, persisted in `localStorage` (`narayana_demo_theme`, default `"light"`):
- Exact color tokens from `07-frontend-design-analysis.md` Section 2 (`--bg`, `--page`, `--card`, `--ink`, `--mute`, `--faint`, `--line`, `--blue`, `--blue2`, `--tint`, `--ok`, `--ok-bg`, `--warn`, `--warn-bg`, `--bad`, `--bad-bg`, `--hero-from`, `--hero-mid`, `--hero-to`).
- Include the theme toggle button in both `/login` (top-right circular glass button) and `AppHeader` (top-right `48×48` rounded-14 button).

### 1.3 Global UI Infrastructure
1. **Hash / State Router:** Track `currentRoute` (e.g., `/login`, `/admin`, `/parent/fees`, `/admin/student/stu_101`) plus a `historyStack` so `router.back()` returns cleanly from subpages/detail pages, while bottom tabs use `replace` semantics.
2. **Demo Role Switcher Bar / Quick Login Helper (for Demo Usability):**
   - On `/login`, keep the exact audited UI (Login ID auto-uppercased, Password with eye toggle, Remember Me, Forgot Password toast, Login button, New User link), **and** provide a subtle unobtrusive *"Demo Quick Sign-In"* pill strip below the footer (or pre-filled credential hints) for all 7 roles (`Super Admin`, `Admin`, `Principal`, `Accountant`, `Teacher`, `Parent`, `Driver`, plus `Settings Manager`) so evaluators can test every role in one click without guessing passwords—while also supporting manual typing!
3. **Toast System (`toast.show(msg)`):** Top-floating dark pill (`var(--ink)` bg, `var(--card)` text, `check-circle` icon) auto-dismissing after `2600ms`.
4. **BottomSheet Modal:** Backdrop scrim `rgba(15,21,53,0.55)`, centered/bottom-anchored modal card (`max-width: 400px`, `border-radius: 22px`, `padding: 20px`), title + `X` button, scrollable body, optional primary `PillButton`.
5. **ConfirmDialog Modal:** Backdrop scrim, centered `360px` card, `52×52` tonal icon box, title, message, side-by-side `Cancel` and `Confirm` buttons.
6. **External Website Redirect Alert:** Simulate `openWebsite(path, label)` using `ConfirmDialog` (`"You are redirecting to the website"` / `"Press Continue to open {label} in your browser."`) that shows a toast *"Opened web portal: {label}"* on Continue.
7. **Simulated Pull-to-Refresh / Skeleton Loading:** Include an optional brief `300ms` skeleton/FunLoader transition on initial login or a refresh button/trigger so loading & empty states can be observed.

---

## 2. Complete Mock State & Realistic Sample Data (`state.js`)

Store all mutable state in an in-memory JS object (optionally synced to `localStorage` with a *"Reset Demo Data"* option or fresh on reload). Use **Sri Narayana High School** (`Ghanpur, Jayashankar Bhupalpally-506135`, admin phone `6300038389`) and realistic Indian school names, INR (`₹`) currency formatting (`en-IN`), and current relative dates:

1. **Users (1 per role):**
   - `super_admin`: `SUPER01` — *Raghavendra Rao*
   - `admin`: `ADM001` — *Srinivas Reddy*
   - `principal`: `PRN001` — *Dr. Padmavathi Devi*
   - `accountant`: `ACC001` — *Venkatesh Sharma*
   - `teacher`: `TCH104` — *Anitha Kumari* (Mathematics, Full-time, Phone `9848011223`, Biometric `BIO-104`, Base Salary `₹38,000`)
   - `parent`: `PAR201` — *Ramesh Goud* (2 linked children to showcase `ChildSwitcher`: **Karthik Goud** — Class `10 A`, Adm `SN2026-104`, Fee Total `₹32,000`, Paid `₹22,000`, Due `₹10,000`; **Sahithi Goud** — Class `7 B`, Adm `SN2026-318`, Fee Total `₹24,000`, Paid `₹24,000`, Due `₹0`)
   - `driver`: `DRV012` — *Mahesh Yadav* (Bus `TS-20-UA-4412`, `42` seats, Route `R-04 · Ghanpur – Bhupalpally`, `18.4 km`, 5 stops)
   - `settings_manager`: `SET001` — *Kiran Kumar* (triggers `/desktop` screen)

2. **Students (10–12 realistic students across classes `Nur`, `5`, `7`, `9`, `10`):**
   - Include `id`, `studentName`, `admissionNumber`, `class`, `section`, `gender`, `dateOfBirth`, `fatherName`, `motherName`, `phone`, `motherPhone`, `address`, `totalFeeAmount`, `totalFeesPaid`, `totalConcessionAmount`, `totalFeesDue`, `feeStatus` (`"partial" | "paid" | "pending"`), and `feeHeads` (`Tuition Fee`, `Transport Fee`, `Books & Supplies`, `Examination Fee`).
   - Ensure Karthik & Sahithi are in this list too so Admin/Accountant searches match Parent data.

3. **Payments & Receipts (8–10 payments across past 7 days + older):**
   - Include `id`, `studentId`, `studentName`, `class`, `section`, `amountPaid`, `paymentMethod` (`"Cash" | "UPI" | "Card" | "Bank"` — note: Admin/Accountant filter checks `"cash"` vs `"online"` or method matching; map `UPI`/`Card`/`Bank` under `"Online"` filter or match `buildTransactions` logic cleanly), `receiptNumber` (`RCP-2026-0412`), `createdAt`, `status` (`"completed"` and at least 1 `"cancelled"` receipt to demonstrate strikethrough + disabled share!), `balanceDue`, `feeItems`, `createdByUsername`.
   - Ensure the last 7 days have varied daily totals so the `BarChart` on Admin/Accountant Home renders dynamic bars!

4. **Expenses & Cash Book (6 expenses + linked debit vouchers):**
   - Categories: `Electricity`, `Stationery`, `Transport Diesel`, `Lab Supplies`, `Maintenance`.
   - Each expense has `id`, `vendor`, `description`, `category`, `amount`, `date`, `paymentMethod`, `status`, `voucherNo`, and `vouchers[]` (shown when tapped).

5. **Staff Directory:**
   - **Teachers (5):** *Anitha Kumari* (Mathematics, Active), *Suresh Babu* (Science, Active), *Lakshmi Narayana* (English, Active), *Praveen Kumar* (Social, Active), *Meena Joshi* (Hindi, Inactive). Each has `baseSalary`, `joiningDate`, `employmentType`, `phone`, and 12+ daily attendance records for the current month.
   - **Drivers (2):** *Mahesh Yadav* (`TS-20-UA-4412`), *Raju Naik* (`TS-20-UA-4419`).
   - **Support (2):** *Venkatesh Sharma* (`accountant`), *Kiran Kumar* (`settings_manager`).
   - **Admin/Office (3):** *Raghavendra Rao* (`super_admin`), *Srinivas Reddy* (`admin`), *Dr. Padmavathi Devi* (`principal`).

6. **Leave Requests & Change Requests:**
   - **Leave Requests (4):** 2 `pending` (with dates & reason), 1 `approved`, 1 `rejected`.
   - **Change Requests (3):** 1 `pending` `edit` (with `patch` fields e.g. `phone`, `totalConcessionAmount`), 1 `pending` `delete` (triggers `ConfirmDialog` on Approve!), 1 `approved`.

7. **Exams (3):**
   - e.g., `Unit Test 2` (Class `10`, `unit_test`), `Midterm Assessment` (Class `10`, `midterm`, with 4 timetable papers), `Quarterly Exam` (Class `7`, `other`, with 3 papers).

8. **Notices (6+ notices across categories):**
   - `school`, `holiday`, `exam`, `event`, `fee`, `emergency` with `audienceRoles`. Include >10 total or a toggleable sample if demonstrating `View all` / `Show less` (e.g., 12 notices).

9. **Holidays / School Calendar (6 upcoming entries):**
   - Include at least 2 `type: "management_declared"` (shown in Teacher Inbox `FROM THE OFFICE`) and 4 `school` / `public` / `exam` holidays.

10. **Homework (4 items for Class `10 A`, 2 for Class `7 B`):**
    - Include overdue, due today/tomorrow, and upcoming due dates.

11. **Teacher Attendance Records (current month) & Tasks (3 open + 1 done):**
    - Teacher `TCH104` starts **not checked in today** (or toggleable) with 18 past days in the current month (`present`, `late`, `absent`, `cl`) so `MonthCalendar`, `ProgressRing`, and `/teacher/history` are richly populated.

12. **Parent Push Preferences:** `{ fees: true, attendance: true, homework: true, notices: true, exams: true }`.

---

## 3. Exact Screen-by-Screen Rebuild Checklist

Every screen listed below MUST be implemented in the HTML prototype with all specified controls and interactions:

### Auth & Shared Screens
1. **`/login`:** Animated/styled logo tile, dark toggle, `Welcome Back` / `Sign in to continue`, uppercase Login ID input, Password input with eye toggle, `Remember Me` checkbox, `Forgot Password?` toast, gradient `Login` button (loading spinner + shake on empty/bad input), `New user? Request an account` link, `NARAYANAOS` motto footer + unobtrusive Demo Quick Role Pills.
2. **`/new-user`:** Back link, 9-field form (`Full Name*`, `Login ID*`, `Phone*`, `Email`, `Role*` 5-chip selector, `Subject`, `Address`, `Password*` with toggle, `Confirm Password*`), client validation error box, `Send request to admin` → swaps to `"Waiting for admin approval"` confirmation card with Request ID.
3. **`/desktop`:** Shown for `settings_manager`; displays user identity, `"THIS ROLE IS DESKTOP ONLY"`, `"Open the web dashboard"` alert trigger, and `"Logout from this device"`.
4. **`/support`:** Back button, hero tile, `"CONTACT THE ADMIN"` card with `6300038389`, green `Call 6300038389` button (simulates dialer toast).

### Admin & Super Admin (`/admin/*`) — 5 Bottom Tabs (`Home`, `Finance`, `Exams`, `Notices`, `Profile`)
5. **`/admin` (Home):** Greeting + avatar, Monthly collection gradient hero + `Details` button + interactive/rendered 7-day `BarChart`, 3 clickable KPI cards (`STUDENTS`, `PRESENT`, `DUE`), `FEE COLLECTION` progress card (with links to Finance & Expenses), `PENDING APPROVALS` card (max 3 pending leave items + count badge), 2×2 Quick Actions, `RECENT PAYMENTS` card (max 4, click opens `/admin/receipt/[id]`, `View all` → `/admin/fees`).
6. **`/admin/fees` (Finance):** 3 KPIs (`COLLECTED`, `DUE`, `THIS MONTH`), `COLLECTION PROGRESS`, `FINANCE POSITION` (Income/Expense/Net), `FilterChips` (`All`, `Cash`, `Online`), transaction list (income clickable to `/admin/receipt/[id]`, `"Load more transactions"` pagination).
7. **`/admin/exams` (Exams):** `New exam` button, exam `SectionCard`s with expand/collapse timetable papers, `Edit exam` `BottomSheet`, `Delete` `ConfirmDialog`.
8. **`/admin/notices` (Notices):** `New notice` button, 10-item truncated list with `View all` / `Show less`, tap row to open Edit `BottomSheet` (Title, Body, 6 Category chips, 6 Audience chips, `Save changes`, `Delete notice` → `ConfirmDialog`).
9. **`/admin/profile` (Profile):** Identity row, 3 KPI cards (`STUDENTS` → `/admin/students`, `STAFF` → `/admin/staff`, `THIS MONTH` → `/admin/fees`), `MANAGE` 2×2 grid (`Staff directory`, `Leave approvals`, `Fee collection`, `Notices`), `MORE` 2-card grid (`Reports & exports` → web alert, `Help & support` → `/support`), `Logout from this device` → `ConfirmDialog`.
10. **`/admin/staff` & `/admin/staff/[id]`:** Staff KPIs (2×2 grid + attendance progress bar), live search input, `All`/`Active`/`Inactive` chips, `Assign task` button, grouped sections (`Teaching`, `Drivers`, `Support`, `Admin/Office`); tapping a teacher opens `StaffDetailScreen` (salary, employment, monthly attendance records).
11. **`/admin/students` & `/admin/student/[id]`:** Back button, search input + `Search` button + `Clear search`, class-grouped student list, `Load more`; tapping opens read-only `StudentDetailScreen` (fee KPIs, student details, fee summary, fee breakdown, clickable payment history → `/admin/receipt/[id]`).
12. **`/admin/dues`:** Back button, 3 KPIs (`DUE`, `STUDENTS`, `AVG DUE`), collection progress, class-grouped dues list → `/admin/student/[id]`.
13. **`/admin/approvals`:** `Leave` / `Changes` chips + `Pending` / `Approved` / `Rejected` chips + `Approve` / `Reject` buttons (`delete` change approval opens `ConfirmDialog`).
14. **`/admin/tasks`:** Teacher live-search picker, task form (`Title`, `Details`, `Due date`), `Assign task` button, `OPEN TASKS` list with `Cancel` button.
15. **`/admin/expenses`:** 3 cashbook KPIs (`INCOME`, `EXPENSE`, `BALANCE`), expandable expense rows showing linked debit vouchers.
16. **`/admin/receipt/[id]`:** Receipt hero (cancelled shows strikethrough + disabled share), `Share receipt link` (simulates share sheet / copies link + toast), Student/Payment/Fee Items cards, clickable Payment History.

### Principal (`/principal/*`) — 5 Bottom Tabs (`Home`, `Verify`, `Staff`, `Exams`, `Profile`)
17. **`/principal` (Home):** Staff attendance hero (`View` → `/principal/staff`), 3 KPIs (`ON ROLL`, `STUDENTS`, `AWAITING`), `"Assign a task"` gradient hero (`New task` → `/principal/tasks`), `TODAY'S ATTENDANCE` progress bar, `LEAVE APPROVALS` preview, 2×2 Quick Actions, `RECENT NOTICES` preview, `"Send announcement to all staff"` banner button → `/principal/notices`, `FEE POSITION` card (`Expenses & cashflow` → `/principal/expenses`).
18. **Shared Principal Tabs & Subpages:** `/principal/approvals`, `/principal/staff`, `/principal/staff/[id]`, `/principal/exams`, `/principal/profile` (only 2 `MANAGE` cards; `THIS MONTH` KPI non-clickable), `/principal/notices`, `/principal/tasks`, `/principal/expenses`, `/principal/students`, `/principal/student/[id]`, `/principal/receipt/[id]`.

### Accountant (`/accountant/*`) — 5 Bottom Tabs (`Home`, `Collections`, `Dues`, `Notices`, `Profile`)
19. **`/accountant` (Home):** Monthly collection hero + `BarChart` (`Receipts` button), 3 KPIs (`COLLECTED`, `DUE`, `WITH DUES`), `COLLECTION PROGRESS`, 3-tile Quick Actions (`Collections`, `Dues`, `Profile`), `INCOME VS EXPENSE` card (`Expenses & cashflow` link), `RECENT RECEIPTS` preview.
20. **`/accountant/collections`:** 2 KPIs (`RECEIPTS`, `{FILTER} TOTAL`), `All`/`Cash`/`Online` filter chips, clickable income rows → `/accountant/receipt/[id]`.
21. **Shared Accountant Tabs & Subpages:** `/accountant/dues`, `/accountant/notices` (strictly read-only: no `New notice`, no edit/delete), `/accountant/profile` (2 `MANAGE` cards: `Collections`, `Outstanding dues`), `/accountant/expenses`, `/accountant/students`, `/accountant/student/[id]`, `/accountant/receipt/[id]`.

### Teacher (`/teacher/*`) — 5 Bottom Tabs (`Home`, `Attend.`, `Academics`, `Inbox`, `Profile`)
22. **`/teacher` (Home):** Header with Bell (→ `/teacher/inbox`) & Avatar (→ `/teacher/profile`), dynamic Check-in Hero (blue before check-in, green when checked-in), `TODAY'S CLASSES` placeholder `EmptyState`, `TASKS` preview (max 2), 2×2 Quick Actions, 3 KPI tiles, `NOTICES & EVENTS`, dashed `View full history` CTA.
23. **`/teacher/attendance`:** `ProgressRing` card, simulated GPS proximity banner (`You're at campus` + `PROXIMITY` bar, plus a small demo toggle for *"Simulate: On Campus / Far / Weak GPS / Selfie Required"* so reviewers can test all proximity & selfie modal states!), `Check in` / `Check out` / `Refresh location` buttons, 3 KPIs (`Present`, `Absent`, `Leave`), `MonthCalendar` with `P`/`A`/`L` legend, and `SelfieCaptureModal` simulation.
24. **`/teacher/academics`:** `MY ASSIGNMENT` card, `THIS MONTH` progress bars, `HOMEWORK` link, `EXAM TIMETABLES` link, 3 placeholder `EmptyState` cards (`TODAY'S TIMETABLE`, `SYLLABUS PROGRESS`, `HOMEWORK TO REVIEW`), `SCHOOL CALENDAR` holiday list.
25. **`/teacher/inbox`:** `FROM THE OFFICE` announcements + `NOTICES & EVENTS` card.
26. **`/teacher/profile`:** Blue gradient identity card, 3 KPIs, attendance rate bar, `MY DETAILS`, `MORE` links (`/teacher/history`, `/teacher/tasks`, `Documents & payslips` web alert, `/support`), `Logout`.
27. **`/teacher/homework`:** `POST HOMEWORK` form (`Subject`, `CLASS` chips `Nur`–`10`, `SECTION` chips `A`–`E`, `Title`, `Description`, `Due date`) + `RECENTLY POSTED` list.
28. **`/teacher/tasks`:** Interactive `Mark done` button per open task.
29. **`/teacher/history`:** 4 KPI tiles + `All`/`Present`/`Late`/`Absent` chips + attendance log.
30. **`/teacher/exams` & `/teacher/face`:** Implement `/teacher/exams` faithful stub screen, and `/teacher/face` as the web/kiosk simulation view (with optional demo link or direct route access).

### Parent (`/parent/*`) — 5 Bottom Tabs (`Home`, `Finance`, `Attend.`, `Homework`, `Profile`)
31. **`/parent` (Home):** Greeting, `ChildSwitcher` (`Karthik` / `Sahithi`), Child card, conditional `FEES DUE` gradient hero (`Pay now` toast), 5-tile `SERVICES` grid (`Receipts`, `Report card` web alert, `Timetable` web alert, `Message`, `Hall ticket`), `RECENT RECEIPTS` (max 3), `HOMEWORK` (max 2 non-overdue), `SCHOOL NOTICES` (max 3), `Message the school` CTA.
32. **`/parent/fees`:** `ChildSwitcher`, Child card, `OUTSTANDING` hero (`₹10,000` for Karthik / `All clear` for Sahithi!), method `FilterChips`, payment rows (tap to trigger simulated Receipt Share toast/preview sheet).
33. **`/parent/attendance`:** `ChildSwitcher`, Child card with `% present` badge, `< Month Year >` switcher, 4 summary tiles (`Present`, `Absent`, `Late`, `Present %`), `DAY BY DAY` list.
34. **`/parent/homework`:** `ChildSwitcher`, Child card with `{N} given` badge, homework cards with subject code tile & due/overdue badges.
35. **`/parent/hall-ticket`:** `ChildSwitcher`, expandable exam cards showing hall ticket details, timetable, and instructions.
36. **`/parent/messages`:** `ChildSwitcher`, `SCHOOL INBOX` notice cards, floating `edit` FAB opening `"Message the school"` `BottomSheet` compose form.
37. **`/parent/profile`:** Identity card, `ChildSwitcher`, `MY CHILDREN` card, `FEE RECEIPTS` card, `MESSAGE SETTINGS` (5 interactive `Switch` toggles), `MORE` (`Documents & receipts` web alert, `Help & support`), `Logout` → `ConfirmDialog`.

### Driver (`/driver/*`) *(Include for completeness)*
38. **`/driver` (Home):** Assigned bus hero, `DRIVER ATTENDANCE` (`FaceCheckModal` simulation), `LOCATION ACCESS` (`LocationTutorialModal`), `START ROUTE` (`Morning pickup`/`Evening drop` chips + interactive `SwipeToStart` slider → Start confirmation `BottomSheet`), active trip timer/progress/stats/stop counter (`+/-` `BottomSheet`), `SwipeToStart` end trip, `GPS STATUS`.
39. **`/driver/route`:** Route header & progress, 3 KPIs, vertical `STOP TIMELINE` stepper (tap stop to edit count when active), `GPS QUALITY`, `Correct a stop count` button.
40. **`/driver/profile`:** Gradient identity hero, 3 status tiles, `DRIVER DETAILS`, `LOCATION PERMISSION` (`Show me how`), `Sign out` → `ConfirmDialog`.

---

## 4. Interactive Verification Criteria for the HTML Build

An independent AI agent building the HTML demo should verify that:
- Zero network calls, zero Firebase imports, and zero external APIs are used; everything runs from a single self-contained `index.html` (or local HTML/CSS/JS bundle) opened directly in a browser.
- Switching between all roles (`Super Admin`, `Admin`, `Principal`, `Accountant`, `Teacher`, `Parent`, `Driver`) updates the `AppHeader` subtitle, bottom dock tabs, dashboard layout, and permissions accurately.
- Every form submission (Login validation, New User Request, Create/Edit/Delete Exam, Create/Edit/Delete Notice, Assign/Cancel Task, Approve/Reject Leave & Changes, Post Homework, Teacher Check-in/out + Selfie, Teacher Mark Task Done, Parent Send Message + Push Switches, Driver Swipe & Stop Counts) mutates the local JS state in real time and reflects immediately across all related screens, complete with toasts, badges, and confirmation dialogs.
