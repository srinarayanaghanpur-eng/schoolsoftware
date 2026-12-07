# 05 — User Interaction Workflows

This document traces every end-to-end user interaction and state transition in the NarayanaOS mobile frontend, based strictly on the actual code.

---

## 1. Authentication & Onboarding Workflows

### 1.1 Cold Start → Login → Role Dashboard
1. App boots in `app/_layout.tsx`: loads `PlusJakartaSans` fonts + hydrates `ThemeProvider` (`"light"` default) while showing `FunLoader`.
2. `MobileSessionProvider` checks Firebase auth state and `REMEMBER_CHOICE_KEY`:
   - If `"0"`, calls `signOut` and lands on `/login`.
   - If signed in, resolves `profile` (cached profile first, then Firestore `users/{uid}` + token claims).
3. `app/index.tsx` redirects to `dashboardPathForRole(profile.role)` or `/login`.
4. On `/login`:
   - User toggles Light/Dark theme via top-right circular button.
   - User types Login ID (automatically forced to UPPERCASE via `.toUpperCase()`) and presses keyboard `Next` → focuses Password field.
   - User toggles password visibility via eye icon (`visibility` / `visibility-off`).
   - User toggles `Remember Me` checkbox (checked by default).
   - User taps `Forgot Password?` → Toast: *"Contact the school office to reset your password."*
   - User taps `Login` (or keyboard `Go`):
     - Empty field → inline error *"Please enter your Login ID and password."* + horizontal shake animation (`-8px` to `+8px`).
     - Invalid credentials / network failure → inline friendly error + shake animation.
     - Success → `ActivityIndicator` inside gradient button until `MobileSessionProvider` resolves profile and redirects to `/admin`, `/principal`, `/accountant`, `/teacher`, `/parent`, `/driver`, or `/desktop` (or saved `LOGIN_RETURN_KEY` deep link).

### 1.2 New User Account Request (`/login` → `/new-user`)
1. User taps `New user? Request an account` on `/login` → pushes `/new-user`.
2. User fills `FULL NAME *`, `LOGIN ID *` (auto-uppercased), `PHONE NUMBER *`, `EMAIL (OPTIONAL)`, selects `ROLE *` chip (`Teacher`, `Parent`, `Accountant`, `Driver`, `Principal`), fills `SUBJECT` (* required when `Teacher` is selected), `ADDRESS (OPTIONAL)`, `PASSWORD *` (eye toggle), and `CONFIRM PASSWORD *`.
3. User taps `Send request to admin`:
   - Client validates non-empty required fields, subject if Teacher, `password.length >= 8`, and `password === confirmPassword`. Errors appear in red `errorBox`.
   - Success → card swaps to confirmation view: green `check-circle` icon, `"Waiting for admin approval"`, `Request ID: {id}`, and `Back to login` button → replaces to `/login`.

### 1.3 Biometric App Lock Flow (`AppLockGate.tsx`)
1. On native devices when `appLock.enabled` matches `profile.role`:
   - Triggers on startup (if `lockOnStartup`) or returning from background after `timeoutMinutes`.
   - Full-screen `Modal` appears (`"NarayanaOS is locked"`), automatically invoking OS biometric prompt.
   - `Unlock` button retries biometric prompt; `Sign out` logs out and clears lock state.

### 1.4 Logout Workflow (All Workspaces)
1. User opens `Profile` tab → taps `Logout from this device` (or `Sign out` on Driver).
2. `ConfirmDialog` opens: `"Log out?"` / `"You are getting logged out from this device."` with `Cancel` and destructive red `Log out` button. *(Exception: `/desktop` logs out immediately without dialog.)*
3. On confirm: clears caches, unregisters push token, signs out, and calls `router.replace("/login")`.

---

## 2. Admin & Principal Workflows

### 2.1 Dashboard → Student Search → Student Profile → Receipt Detail
1. On `/admin` or `/principal` (or Profile), user taps the `STUDENTS` KPI card → navigates to `/{role}/students`.
2. On `StudentSearchScreen`:
   - Screen loads initial 25 students grouped into `SectionList` by `CLASS {X} · {N}`.
   - User types name, admission number, or phone into search `TextField` and taps `Search` (or submits keyboard).
   - `Clear search · {query}` link appears below the search bar; tapping clears filter.
   - Tapping `Load more students` at list bottom appends next cursor page.
3. User taps a student row → navigates to `/{role}/student/{id}`.
4. On `StudentDetailScreen`:
   - Displays identity, `Dues pending` / `Fees paid` badge, 3 KPI cards (`TOTAL FEE`, `PAID`, `DUE`), `STUDENT DETAILS`, `FEE SUMMARY`, `FEE BREAKDOWN`, and `PAYMENT HISTORY`.
   - *(Note: There is NO Edit Student button or modal in the mobile frontend.)*
5. User taps any payment row in `PAYMENT HISTORY` → navigates to `/{role}/receipt/{paymentId}`.

### 2.2 Finance Overview / Dues → Receipt Detail → Share Receipt Link
1. **Admin:** Home (`Details` or `Finance` tab or `Students with dues`) → `/admin/fees`; OR Home `DUE` KPI → `/admin/dues`.
   **Accountant:** Home (`Receipts` or `Collections` tab) → `/accountant/collections`; OR Home `DUE`/`WITH DUES` → `/accountant/dues`.
2. On `AdminFees` / `AccountantCollections`:
   - User taps `FilterChips`: `All`, `Cash`, `Online` to filter merged fee income + expense rows.
   - Scrolling to bottom or tapping `Load more transactions` fetches next page.
   - Tapping any **income** row opens `/{role}/receipt/{paymentId}`. (Expense rows are not clickable here.)
3. On `ReceiptDetailScreen`:
   - User inspects receipt number, status badge (`Cancelled` shows red strikethrough amount and disables share button), student/parent info, payment mode, itemized fee heads, and student's other payment history rows (tapping another row navigates to `/{role}/receipt/{otherId}`).
   - User taps `Share receipt link` → button switches to `"Preparing link…"` → calls API for public link → opens native OS share sheet with formatted receipt message + URL.
4. *(Missing Workflow Note: There is **no** "Collect Fee / Record Payment" workflow on mobile for Admin or Accountant; payments are recorded on the web app only.)*

### 2.3 Expenses & Debit Vouchers
1. From Home (`Expenses & cashflow` row on Admin, Principal, or Accountant) → navigates to `/{role}/expenses`.
2. Top KPIs show `INCOME`, `EXPENSE`, `BALANCE` from cash book.
3. User taps any expense row in `RECENT EXPENSES · TAP FOR RECEIPTS`:
   - Row toggles open inline `expenseDetail` box showing payment method, status, voucher number, and loads linked debit vouchers (`Loading receipts…` → voucher rows or `"No receipts linked yet."`).

### 2.4 Staff Directory → Staff Profile → Assign Task
1. From Home (`PRESENT` KPI / `Staff` quick action / Principal `View`) or Principal `Staff` tab → navigates to `/{role}/staff`.
2. On `StaffScreen`:
   - User types in search bar (live filtering across name, role, ID, phone, vehicle, license) and/or selects `FilterChips` (`All`, `Active`, `Inactive`).
   - Sections render: `TEACHING`, `DRIVERS`, `SUPPORT`, `ADMIN/OFFICE`, `OTHER/UNASSIGNED`.
3. User taps a **Teaching** staff row → navigates to `/{role}/staff/{id}` (`StaffDetailScreen` showing salary, employment info, and monthly attendance). *(Driver and office rows are non-clickable.)*
4. User taps `Assign task` button on `StaffScreen` (or `New task` on Principal Home) → navigates to `/{role}/tasks`.
5. On `TaskAssignScreen`:
   - User searches teacher by name/ID/subject → live dropdown list of up to 8 matches appears → user taps a teacher (`Selected ✓`, `"To: {name}"`).
   - User enters `Title`, optional `Details`, optional `Due date YYYY-MM-DD`, taps `Assign task` → validates due date format → submits → toast `"Task assigned to {name} ✓"` → resets form & refreshes `OPEN TASKS` list.
   - To cancel an open task, user taps `Cancel` pill on a task row → toast `"Task cancelled."`.

### 2.5 Leave & Change Request Approvals
1. User opens `Approvals` (Admin Home/Profile or Principal `Verify` tab).
2. User selects category chip (`Leave` or `Changes`) and status chip (`Pending`, `Approved`, `Rejected`).
3. On `Leave` + `Pending`:
   - Tapping `Approve` → button shows `Saving…` → toast `"Leave approved ✓"` → card moves to Approved list.
   - Tapping `Reject` → toast `"Leave rejected"` → card moves to Rejected list.
4. On `Changes` + `Pending`:
   - Card displays action (`EDIT` / `DELETE`), entity name, requester, and up to 5 changed fields.
   - Tapping `Approve` on `edit` applies immediately; tapping `Approve` on `delete` opens `ConfirmDialog` (`"Approve delete?"`).
   - Tapping `Reject` rejects immediately.

### 2.6 Exam Management (Admin & Principal)
1. User opens `Exams` tab (`/{role}/exams`).
2. **Expand:** Tapping an exam row expands inline timetable papers + `Edit exam` and `Delete` buttons.
3. **Create:** Tapping `New exam` opens `BottomSheet` (`"New exam"`). User enters Exam name, Class, selects Exam type chip (`Unit test`, `Midterm`, `Final`, `Olympiad`, `Other`), Start date (`YYYY-MM-DD`), optional End date, and Maximum marks → taps `Create exam` → validates & saves → toast `"Exam created."`.
4. **Edit:** Tapping `Edit exam` opens `BottomSheet` pre-populated with exam values → `Save changes` → toast `"Exam updated."`.
5. **Delete:** Tapping `Delete` opens `ConfirmDialog` (`"Delete exam?"`, `Keep` / `Delete`) → confirms → toast `"Exam deleted."`.

### 2.7 Notices Management (Admin, Principal, Accountant)
1. **Admin / Principal** opens `Notices` tab/subpage:
   - List shows first 10 notices; if >10, `View all` / `Show less` button toggles full list.
   - Tapping `New notice` opens `BottomSheet` (`Title`, `Write the circular…` multiline body, `Category` chips: `School`, `Holiday`, `Exam`, `Event`, `Fee`, `Emergency`; `Audience` chips: `Everyone`, `Staff`, `Teachers`, `Drivers`, `Accountant`, `Parents`) → `Publish notice` → toast `"Notice published."`.
   - Tapping an existing notice opens Edit `BottomSheet` with `Save changes` and red `Delete notice` button → `Delete notice` closes sheet and opens `ConfirmDialog` (`"Delete notice?"`) → confirms → toast `"Notice deleted."`.
2. **Accountant** opens `Notices` tab:
   - Sees the exact same list without `New notice` button, without chevrons, and rows are not clickable (read-only).

---

## 3. Teacher Workflows

### 3.1 Attendance Check-In / Check-Out (GPS + Optional Selfie + Offline Queue)
1. Teacher taps `Check in` / `Check out` on Home Hero OR opens `Attend.` tab (`/teacher/attendance`).
2. Screen auto-requests foreground GPS permission and fetches `/api/attendance/config` (`requireSelfie`, campus coordinates, radius):
   - **Permission Denied:** Red card with `Open settings` button; `Check in` is disabled.
   - **Web Preview:** Shows *"Check-in needs the mobile app — this browser preview can't verify your location."* (`Check in` disabled unless bypass flag is on).
   - **GPS Reading:** Shows plain-language banner (`"Getting your location…"` / `"You're at campus"` / `"You're about X m from campus"` / `"You're outside campus..."` / `"Weak GPS signal..."`) + `PROXIMITY` bar when `<500m`.
   - **Bypass Mode (`ATTENDANCE_BYPASS_GPS_AND_TIME=true`):** Green banner allowing check-in anytime.
3. Teacher taps `Check in` (enabled when `canCheckIn`) or `Check out` (always enabled unless submitting):
   - If `requireSelfie` is true → `SelfieCaptureModal` opens → front camera preview → `Take selfie` captures & uploads photo → triggers submission.
   - Submission succeeds → Toast (`"Checked in — have a great day!"` or `"Checked out · see you tomorrow"`), ring & calendar update.
   - Network / 5xx error → queued in `AsyncStorage` (up to 20 items); amber banner appears (`"{N} attempt(s) pending sync"`, `Retry now` button).
4. Teacher can tap `Refresh location` anytime to re-poll GPS.

### 3.2 Face Attendance Kiosk / Self Check-In (`/teacher/face`, Unlinked Route)
1. On native, opens front `FaceCamera` with oval guide and loads TFLite `mobilefacenet` model + enrolled teacher gallery.
2. Live liveness check tracks: Blink once (`blinkPassed`), Turn head left & right (`turnPassed`), One face in frame.
3. When ready, user taps `Verify face` → captures photo → matches embedding against gallery.
4. On match → bottom sheet switches to `recognized` phase showing matched teacher name + confidence % + `Check in` / `Check out` buttons.
5. On submit → `success` phase shows confirmation and auto-resets after 4.5s (or user taps `Scan next teacher`).

### 3.3 Post Homework (`/teacher/academics` → `/teacher/homework`)
1. On `Academics` tab, teacher taps `Post homework` row → navigates to `/teacher/homework`.
2. Subject auto-fills from `teacher.subject`; active academic year loads in background.
3. Teacher selects `CLASS` chip (`Nur`–`10`), optional `SECTION` chip (`A`–`E` — tapping selected chip again deselects it), enters `Title`, `Description`, and `Due date` (defaults to tomorrow `YYYY-MM-DD`), and taps `Post homework`.
4. On validation failure → Toast; on success → Toast `"Homework posted ✓ Parents notified."`, clears title/description, resets due date, reloads `RECENTLY POSTED` list.

### 3.4 Complete Assigned Tasks (`/teacher` or `/teacher/profile` → `/teacher/tasks`)
1. Teacher taps `TASKS` preview or `Tasks` quick tile → navigates to `/teacher/tasks`.
2. Open tasks show `Mark done` button; tapping calls `PATCH /api/admin/tasks`, shows `"Task completed ✓"`, and refreshes row to `"Done"`.

### 3.5 View Attendance History (`/teacher` or `/teacher/profile` → `/teacher/history`)
1. Navigates to `/teacher/history`.
2. Shows 4 KPIs (`This month %`, `Present`, `Late`, `Absent`), `FilterChips` (`All`, `Present`, `Late`, `Absent`), and newest-first attendance list.

---

## 4. Parent Workflows

### 4.1 Multi-Child Switching (All Parent Tabs)
1. If a parent has 2+ linked children, `ChildSwitcher` renders horizontal first-name pill tabs at the top of `Home`, `Finance`, `Attend.`, `Homework`, `Hall Ticket`, `Messages`, and `Profile`.
2. Tapping another child's pill updates `SelectedChildProvider` context; all tabs immediately fetch/display that child's data.

### 4.2 View Fees Due & Share Payment Receipt
1. On `/parent` (`Home`), if `fees.due > 0`, blue `FEES DUE` hero appears. Tapping `Pay now` shows Toast: *"Please pay at the school office or web portal."*
2. Tapping `Receipts` service tile, `View all` receipts, or `Finance` tab opens `/parent/fees`.
3. On `/parent/fees`:
   - If multiple payment methods exist, `FilterChips` (`All`, `Cash`, `UPI`, `Card`, `Bank`, `Cheque`) filter the payment list.
   - Tapping a non-cancelled payment row fetches `/api/portal/payments/{id}/receipt` and opens native `Share` sheet with plain-text receipt details. (Cancelled payments show badge + strikethrough and are non-clickable.)

### 4.3 Inspect Monthly Attendance (`/parent/attendance`)
1. Parent opens `Attend.` tab → defaults to current `YYYY-MM`.
2. Parent taps `<` chevron to step back months, or `>` to step forward (disabled on current month).
3. `SUMMARY` tiles and `DAY BY DAY` list update per month.

### 4.4 Inspect Homework (`/parent/homework`)
1. Parent opens `Homework` tab (or taps a due homework row on Home).
2. Displays cards with 4-letter subject code (`MATH`, `SCI`, `ENG`, `HIN`, `SOC`, `TEL`), assigned date, due status badge (`Overdue` red, `Due today` / `Due tomorrow` / `Due {Day}` amber), and description.

### 4.5 View Exam Hall Ticket (`/parent` → `/parent/hall-ticket`)
1. Parent taps `Hall ticket` tile in Home `SERVICES` grid → navigates to `/parent/hall-ticket`.
2. Parent taps an exam card → expands inline ticket showing student avatar/admission/class, paper schedule (`subject`, `date · time`), and general instructions. Tapping again collapses it.

### 4.6 Read School Notices & Send Message to School (`/parent` → `/parent/messages`)
1. Parent taps `Message` tile or `Message the school` CTA → navigates to `/parent/messages`.
2. Views `SCHOOL INBOX` cards (read-only school notices).
3. Taps bottom-right floating `edit` FAB → `BottomSheet` (`"Message the school"`) opens → enters multiline message → taps `Send message` → `POST /api/portal/messages` → closes sheet, clears text, shows Toast `"Message sent to the school ✓"`.

### 4.7 Notification Preferences & Web Portal Links (`/parent/profile`)
1. Parent toggles any of the 5 `Switch` controls under `MESSAGE SETTINGS` (`Fee reminders`, `Attendance`, `Homework`, `Notices`, `Exam results`) → optimistic toggle + `PUT /api/push/preferences` (reverts + shows error toast on failure).
2. Tapping `Documents & receipts` (or `Report card` / `Timetable` on Home) opens `Alert.alert` (*"You are redirecting to the website"*) before opening browser.
3. Tapping `Help & support` navigates to `/support` where tapping `Call {phone}` launches `tel:` dialer.

---

## 5. Driver Workflows *(Additional Role)*

1. **Simulated Face Check:** Home → `Verify face` → `FaceCheckModal` → `Scan face` → 1.6s scan animation → `"Face matched"` → marks local `attendance.marked = true`.
2. **Location Permission Setup:** Home/Profile → `Enable location` or `How to` → `LocationTutorialModal` → `Open phone settings`.
3. **Start Journey:** Select `Morning pickup` or `Evening drop` chip → drag `SwipeToStart` >= 72% across track → Start confirmation `BottomSheet` → `Start journey` → starts foreground & background GPS tracking (`<=50m` precision).
4. **Count Students at Stops:** On Home next-stop card (`Count`/`Update`) or Route timeline (`STOP TIMELINE` row / `Correct a stop count`) → Stop Count `BottomSheet` → `-` / `+` stepper → `Save count` / `Save correction`.
5. **End Journey:** Drag red `SwipeToStart` (`Swipe to end journey`) → End confirmation `BottomSheet` → `End journey` → stops GPS updates, shows completed state with `Start evening drop` shortcut.
