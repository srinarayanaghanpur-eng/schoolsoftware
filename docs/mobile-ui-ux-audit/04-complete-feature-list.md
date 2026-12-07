# 04 — Complete Feature List

This document catalogs every feature implemented in the NarayanaOS mobile frontend, organized by module, and explicitly notes whether each feature is **Fully Functional**, **Read-Only**, **Web-Redirected**, **Simulated/Demo**, or **Incomplete/Placeholder**.

---

## 1. Authentication, Session & Security

| Feature | Status | Roles | Implementation Details |
|---|---|---|---|
| **Login with ID or Email** | Functional | All | `app/login.tsx`. Accepts uppercase Employee/Login ID (converted via `employeeIdToInternalEmail`) or email + password. Includes show/hide password toggle, shake animation on error, and inline Firebase error mapping. |
| **Remember Me** | Functional | All | `app/login.tsx` + `lib/mobileSession.tsx`. Persists `REMEMBER_CHOICE_KEY` (`"1"` / `"0"`). If `"0"`, signs out automatically on next cold start. |
| **Forgot Password** | Informational Only | All | `app/login.tsx`. Shows toast: *"Contact the school office to reset your password."* No reset form on mobile. |
| **New User Account Request** | Functional | Public | `app/new-user.tsx`. Submits `POST /api/user-requests` for roles `teacher`, `parent`, `accountant`, `driver`, `principal`. Validates required fields, teacher subject, 8+ char password, and matching confirmation. |
| **Biometric / Device App Lock** | Functional (Native) | Configurable per role | `lib/AppLockGate.tsx`. Fetches `/api/settings/app-lock`. Locks app on startup or after `timeoutMinutes` in background; unlocks via `expo-local-authentication` or allows `Sign out`. |
| **Role-Based Routing & Guard** | Functional | All | `lib/WorkspaceGuard.tsx` + `lib/roleRouting.ts`. Enforces allowed roles per workspace and preserves deep-link return URL across login. |
| **Desktop-Only Role Gate** | Functional | `settings_manager` | `app/desktop.tsx`. Explains settings management requires web dashboard, offers browser link and logout. |
| **Light / Dark Theme Toggle** | Functional | All | `lib/Theme.tsx`. Persistent Light/Dark toggle on `/login` and inside `AppHeader` across all authenticated workspaces. Defaults to Light. |
| **Push Notification Deep Linking** | Functional (Native) | Authenticated | `lib/pushNotifications.ts`. Registers Expo push token, configures Android notification channels (`alerts_v2`, `updates_v2`, `default`), and routes taps matching `ALLOWED_ROUTE_ROOTS`. |

---

## 2. Dashboards & Analytics

| Feature | Status | Roles | Implementation Details |
|---|---|---|---|
| **Finance-First Dashboard** | Functional | Super Admin, Admin, Accountant | `app/admin/index.tsx`, `app/accountant/index.tsx`. Displays monthly fee collection hero, 7-day daily payment `BarChart`, KPI cards, collection progress bar, and recent transactions. |
| **Staff-First Dashboard** | Functional | Principal | `app/principal/index.tsx`. Displays staff attendance hero (`present / total`, `late`, `absent`), KPI cards (`ON ROLL`, `STUDENTS`, `AWAITING`), task assignment hero, leave approvals preview, quick actions, recent notices, announcement CTA, and secondary fee summary. |
| **Teacher Home Dashboard** | Partial (Timetable Placeholder) | Teacher | `app/teacher/index.tsx`. Live check-in status hero, live assigned tasks preview, live month attendance KPIs, live next holiday notice, and quick actions. **`TODAY'S CLASSES` is a static EmptyState placeholder.** |
| **Parent Home Dashboard** | Functional | Parent | `app/parent/index.tsx`. Linked child switcher, student identity card, conditional Fees Due hero (with office/web notice on tap), 5-tile Services grid, recent receipts, due homework preview, school notices, and Message CTA. |
| **Driver Home Dashboard** | Functional (Face Check Simulated) | Driver | `app/driver/index.tsx`. Assigned bus & route hero, simulated on-device face check, background/precise GPS readiness checker, swipe-to-start/end journey controls, live trip timer/distance/speed/stops, stop count stepper, and GPS status card. |

---

## 3. Attendance & Biometrics

| Feature | Status | Roles | Implementation Details |
|---|---|---|---|
| **Teacher GPS Check-In / Check-Out** | Functional | Teacher | `app/teacher/attendance.tsx` + `useAttendanceMarking.ts`. Requests foreground GPS, checks distance vs `geofenceRadiusMeters` (or respects `ATTENDANCE_BYPASS_GPS_AND_TIME`), shows plain-language proximity banner and proximity bar, submits `checkin`/`checkout` to `/api/attendance/mark`. |
| **Mandatory Attendance Selfie** | Functional (Native) | Teacher | `SelfieCaptureModal.tsx`. If server `requireSelfie` is true, captures front camera photo and uploads to Firebase Storage before marking attendance (or queues local URI offline). |
| **Offline Attendance Queue & Sync** | Functional | Teacher | `lib/offlineQueue.ts` + `useAttendanceMarking.ts`. Queues up to 20 network/5xx failed attempts in `AsyncStorage`, auto-drains on foreground, and displays a manual `Retry now` card. |
| **Teacher Attendance Calendar & History** | Functional | Teacher | `app/teacher/attendance.tsx` (`MonthCalendar`), `app/teacher/history.tsx`. Month grid (P/A/L) + filterable list (`All`, `Present`, `Late`, `Absent`). |
| **Face Recognition Kiosk / Self Attendance** | Functional (Native, Unlinked in UI) | Teacher | `app/teacher/face.tsx` + `FaceAttendanceScreen.native.tsx`. On-device TFLite (`mobilefacenet.tflite`) embedding + liveness detection (blink + head turn left/right) + device approval status check. Not linked from any button in the Teacher UI. Web renders unsupported notice. |
| **Staff Attendance Summary & Detail** | Functional (Read-Only) | Super Admin, Admin, Principal | `StaffScreen.tsx` & `StaffDetailScreen.tsx`. Today's staff present/late/absent/total KPIs + individual teacher monthly attendance breakdown. |
| **Parent Child Attendance Viewer** | Functional (Read-Only) | Parent | `app/parent/attendance.tsx`. Month navigator (`<` / `>`), Present/Absent/Late/Percentage summary, and day-by-day check-in/out list per child. |
| **Driver Attendance Check** | **Demo / Simulated Only** | Driver | `features/driver/FaceCheckModal.tsx`. Captures photo, runs 1.6s scan animation, and marks local state only; no backend validation. |

---

## 4. Finance, Fees, Dues & Expenses

| Feature | Status | Roles | Implementation Details |
|---|---|---|---|
| **Fee Collection & Cashflow Overview** | Functional (Read-Only) | Super Admin, Admin, Accountant | `app/admin/fees.tsx`, `app/accountant/collections.tsx`. Total collected, outstanding, monthly collection, collection rate progress, income vs expense vs net position, and `All`/`Cash`/`Online` filtered transaction stream with pagination. |
| **Outstanding Dues by Class** | Functional (Read-Only) | Super Admin, Admin, Accountant | `DuesListScreen.tsx`. Grand total due, students with dues, average due, collection progress, and class-grouped `SectionList` of students with balances. |
| **Expenses & Linked Debit Vouchers** | Functional (Read-Only) | Super Admin, Admin, Principal, Accountant | `ExpensesScreen.tsx`. Cash book Income/Expense/Balance summary + paginated expense list; tapping a row expands inline metadata and fetches linked debit vouchers. |
| **Receipt Detail & Share Link** | Functional | Super Admin, Admin, Principal, Accountant | `ReceiptDetailScreen.tsx`. Receipt number, status badge (`cancelled` strikethrough), amount paid, balance due, student/parent info, payment mode, itemized fee heads, student payment history, and `Share receipt link` (generates shareable URL via API and opens OS share sheet). |
| **Record Fee Payment / Collect Fee** | **Not Implemented on Mobile** | — | Explicitly omitted from mobile (`app/accountant/index.tsx` comment); Accountant/Admin can only view receipts and dues. |
| **Parent Fee Summary & Receipt Share** | Functional (Read-Only) | Parent | `app/parent/fees.tsx`. Outstanding fee banner (`Pay now` shows office/web portal toast), method filter chips, and tap-to-share text receipt via `/api/portal/payments/[id]/receipt`. |

---

## 5. Students & Staff Management

| Feature | Status | Roles | Implementation Details |
|---|---|---|---|
| **Student Search & Class List** | Functional (Read-Only) | Super Admin, Admin, Principal, Accountant | `StudentSearchScreen.tsx`. Search by name, admission number, or phone (requires tapping `Search` or keyboard submit), paginated `SectionList` grouped by class, showing paid badge or due amount. |
| **Student Profile Detail** | Functional (Read-Only) | Super Admin, Admin, Principal, Accountant | `StudentDetailScreen.tsx`. Fee KPI cards, student personal/parent/contact details, fee summary (committed/paid/concession/due), fee head breakdown, and clickable payment history. **No Edit/Add Student UI.** |
| **Staff Directory** | Functional (Read-Only) | Super Admin, Admin, Principal | `StaffScreen.tsx`. Live search, `All`/`Active`/`Inactive` chips, grouped sections (`Teaching`, `Drivers`, `Support`, `Admin/Office`, `Other/Unassigned`). |
| **Staff Profile Detail** | Functional (Read-Only) | Super Admin, Admin, Principal | `StaffDetailScreen.tsx`. Available for **Teaching staff only** (driver/office rows are non-clickable). Shows base salary, joining date, employment type, phone, and monthly attendance records. |

---

## 6. Approvals & Task Delegation

| Feature | Status | Roles | Implementation Details |
|---|---|---|---|
| **Leave Request Approvals** | Functional | Super Admin, Admin, Principal | `ApprovalsScreen.tsx` (`Leave` tab). Filter by `Pending`, `Approved`, `Rejected`. Pending cards have `Approve` and `Reject` buttons. |
| **Entity Change Request Approvals** | Functional | Super Admin, Admin, Principal | `ApprovalsScreen.tsx` (`Changes` tab). Filter by `Pending`, `Approved`, `Rejected`. Displays edit patch preview or delete target; `Approve` on `delete` requires `ConfirmDialog`. |
| **Assign & Cancel Teacher Tasks** | Functional | Super Admin, Admin, Principal | `TaskAssignScreen.tsx`. Live search teacher picker, title, optional details, optional due date (`YYYY-MM-DD`), list of open tasks with `Cancel` button. |
| **Teacher Task Inbox & Completion** | Functional | Teacher | `app/teacher/tasks.tsx`. Lists tasks assigned to the teacher with `Mark done` button. |

---

## 7. Academics, Homework & Exams

| Feature | Status | Roles | Implementation Details |
|---|---|---|---|
| **Post & View Homework** | Functional | Teacher | `app/teacher/homework.tsx`. Form with Subject, Class (`Nur`–`10`) and Section (`A`–`E`) chips, Title, Description, Due Date; lists recently posted homework. |
| **View Child Homework** | Functional | Parent | `app/parent/homework.tsx`. Per-child list of homework cards with subject code badges and due/overdue pills. |
| **Teacher Academics Overview** | Partial (3 Placeholders) | Teacher | `app/teacher/academics.tsx`. Live assignment info, attendance progress, links to Homework/Exams, and upcoming School Calendar. **`TODAY'S TIMETABLE`, `SYLLABUS PROGRESS`, and `HOMEWORK TO REVIEW` are static `EmptyState` placeholders.** |
| **Exam Management (CRUD)** | Functional | Super Admin, Admin, Principal | `ExamsScreen.tsx`. Expandable exam cards with timetable papers, `New exam` / `Edit exam` `BottomSheet` (Name, Class, Exam type chips, Start/End dates, Max marks), and `Delete` `ConfirmDialog`. *(Note: Timetable papers are view-only on mobile; adding/editing individual papers is not in the mobile form.)* |
| **Teacher Exam Timetables** | **Incomplete / Stub** | Teacher | `app/teacher/exams.tsx`. Shows only a static notice (*"Timetable view only — create/edit actions are restricted to administrators."*). |
| **Parent Hall Tickets** | Functional | Parent | `app/parent/hall-ticket.tsx`. Lists published exams for selected child; tap to expand hall ticket with student details, paper schedule, and instructions. |
| **Report Card & Timetable** | Web-Redirected | Parent | `app/parent/index.tsx`. Services tiles open confirmation alert → external browser (`/portal/exams`, `/portal/calendar`). |

---

## 8. Communication, Notices & Settings

| Feature | Status | Roles | Implementation Details |
|---|---|---|---|
| **Notices / Circulars CRUD** | Functional | Super Admin, Admin, Principal | `app/admin/notices.tsx`. Create/Edit `BottomSheet` (Title, Message, Category chips, Audience chips) + Delete `ConfirmDialog`. |
| **Notices Read-Only View** | Functional | Accountant | `app/accountant/notices.tsx`. Same list without Create/Edit/Delete controls. |
| **Teacher Inbox & School Calendar** | Functional | Teacher | `app/teacher/inbox.tsx`. Displays `management_declared` holidays as office announcements and other upcoming holidays as events. |
| **Parent Messages & School Inbox** | Partial (One-Way Compose) | Parent | `app/parent/messages.tsx`. Lists `summary.notices` under `SCHOOL INBOX` (no 2-way chat thread GET endpoint exists yet). Bottom-right FAB opens `BottomSheet` to send a one-way enquiry to the school. |
| **Parent Push Notification Preferences** | Functional | Parent | `app/parent/profile.tsx`. 5 `Switch` toggles (`fees`, `attendance`, `homework`, `notices`, `exams`) persisted via `PUT /api/push/preferences`. |
| **Multi-Child Switcher** | Functional | Parent | `ChildSwitcher.tsx` + `SelectedChild.tsx`. Appears on all parent screens when `linkedStudents.length >= 2`. |
| **Web Portal Handoffs** | Web-Redirected | Admin, Principal, Accountant, Teacher, Parent, Settings Manager | `lib/openWebsite.ts`. Shows confirmation alert before opening browser for Reports & exports (`/admin/reports`), Teacher payslips (`/teacher/salary`), Parent downloads (`/portal/downloads`), Report card (`/portal/exams`), Timetable (`/portal/calendar`), and Settings Manager (`/`). |
| **Help & Support (Tap-to-Call)** | Functional | All Authenticated | `app/support.tsx`. Displays school admin phone number with native `tel:` call button. |

---

## 9. Transport & Bus Tracking *(Additional Existing Module)*

| Feature | Status | Roles | Implementation Details |
|---|---|---|---|
| **Bus Assignment & Route Timeline** | Functional | Driver | `app/driver/index.tsx`, `app/driver/route.tsx`. Displays bus, capacity, route code/name, distance, and ordered stops. |
| **Swipe-to-Start / End Trip** | Functional | Driver | `SwipeToStart.tsx` + confirmation `BottomSheet`. Enforces background + precise GPS (`<= 50m`) before starting, supports `morning` (pickup) and `evening` (drop) modes, and disables start in `first_day` baseline mode. |
| **Stop Student Boarding/Drop Count** | Functional | Driver | Stop count `BottomSheet` with `+/-` stepper (`0` allowed), accessible from Home next-stop card or Route timeline. Queues offline ops if network fails. |
| **Background GPS Location Pings** | Functional (Native) | Driver | `DriverDemoContext.tsx`. Sends precise non-mock GPS fixes every 20s to `/api/driver/location`. |
| **Location Permission Tutorial** | Functional | Driver | `LocationTutorialModal.tsx`. Interactive mock Android settings walkthrough + `Open phone settings` link. |
