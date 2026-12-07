# 03 — Navigation Map

This document maps the complete routing architecture, authentication/role guards, bottom tab bars, deep links, legacy redirects, and screen-to-screen transitions across `apps/mobile/`.

---

## 1. Navigation Architecture

- **Router:** `expo-router` file-based routing wrapped in a root `<Stack screenOptions={{ headerShown: false }} />` (`ThemedStack`).
- **Animation:** Workspace layouts (`/admin`, `/principal`, `/accountant`, `/teacher`, `/parent`, `/driver`) use `animation="fade"`.
- **Tab Bar Behavior:** Bottom tabs are **not** Expo Router's `<Tabs>` navigator; instead, each tab screen wraps itself in a workspace shell (`AdminShell`, `PrincipalShell`, `AccountantShell`, `TeacherShell`, `ParentShell`, `DriverShell`) which renders `AppShell` (`design-system/shell.tsx`).
  - Pressing a tab calls `router.replace(tab.href)` (replaces current route rather than pushing onto history).
  - Subpages (e.g., `/admin/students`, `/parent/hall-ticket`, `/teacher/homework`) remain wrapped in the same workspace shell so the bottom tab bar stays visible at all times—except `/support`, `/new-user`, `/desktop`, `/login`, and `/teacher/face`, which render without `AppShell`.

---

## 2. Entry & Guard Flow

```
App Launch (app/_layout.tsx)
  ├── ThemeProvider + Fonts hydrating? ──▶ FunLoader
  └── Ready ──▶ AppLockGate (native only, if enabled for role)
                  └── app/index.tsx
                        ├── session.status === "checking" ──▶ FunLoader
                        ├── unauthenticated / error ──▶ /login
                        └── authenticated ──▶ dashboardPathForRole(role):
                              ├── "super_admin" | "admin" ──▶ /admin
                              ├── "principal" ──▶ /principal
                              ├── "accountant" ──▶ /accountant
                              ├── "teacher" ──▶ /teacher
                              ├── "parent" ──▶ /parent
                              ├── "driver" ──▶ /driver
                              └── "settings_manager" ──▶ /desktop
```

### Deep Link & Workspace Guard (`lib/WorkspaceGuard.tsx`)
Every role `_layout.tsx` wraps its stack in `<WorkspaceGuard allowed={[...]}>`:
1. If `session.status !== "authenticated"`: saves current `path?query` into `LOGIN_RETURN_KEY` (except `/` and `/login`) and calls `router.replace("/login")`.
2. After login succeeds (`app/login.tsx`), checks `LOGIN_RETURN_KEY`; if it matches `fallback`, `fallback/*`, or `/support`, navigates there; otherwise navigates to `dashboardPathForRole(role)`.
3. If authenticated but `!allowed.includes(role)`: calls `router.replace(dashboardPathForRole(role))`.

---

## 3. Global & Public Routes

```
/login
  ├── "New user? Request an account" ──▶ /new-user ──▶ Back / Success ──▶ /login
  ├── "Forgot Password?" ──▶ Toast ("Contact the school office...")
  └── "Login" (success) ──▶ Role Dashboard (or saved LOGIN_RETURN_KEY)

/desktop (settings_manager)
  ├── "Open the web dashboard" ──▶ Alert ──▶ External Browser (SITE_URL + "/")
  └── "Logout from this device" ──▶ /login

/support (shared across all authenticated roles)
  ├── Back button ──▶ router.back()
  └── "Call {adminPhone}" ──▶ Linking.openURL("tel:...")
```

---

## 4. Role-by-Role Navigation Trees

### A. Admin & Super Admin (`/admin`)

**Bottom Dock Tabs (`ADMIN_TABS`):**
- `Home` (`/admin`)
- `Finance` (`/admin/fees`)
- `Exams` (`/admin/exams`)
- `Notices` (`/admin/notices`)
- `Profile` (`/admin/profile`)

**Full Route Graph:**
```
/admin (Home)
  ├── Header Avatar ──▶ /admin/profile
  ├── Hero "Details" ──▶ /admin/fees
  ├── KPI "STUDENTS" ──▶ /admin/students ──▶ /admin/student/[id] ──▶ /admin/receipt/[id]
  ├── KPI "PRESENT" (Staff) ──▶ /admin/staff ──▶ /admin/staff/[id]
  │                                       └── "Assign task" ──▶ /admin/tasks
  ├── KPI "DUE" ──▶ /admin/dues ──▶ /admin/student/[id] ──▶ /admin/receipt/[id]
  ├── "Students with dues" row ──▶ /admin/fees
  ├── "Expenses & cashflow" row ──▶ /admin/expenses
  ├── "PENDING APPROVALS" row ──▶ /admin/approvals
  ├── Quick Actions ──▶ /admin/fees | /admin/staff | /admin/approvals | /admin/notices
  └── "RECENT PAYMENTS" row ──▶ /admin/receipt/[id] ──▶ (Other payments) /admin/receipt/[otherId]
      └── "View all" ──▶ /admin/fees

/admin/fees (Finance)
  └── Income payment row ──▶ /admin/receipt/[id]

/admin/exams (Exams)
  ├── "New exam" ──▶ BottomSheet (Create)
  ├── Exam row ──▶ Expand inline timetable
  ├── "Edit exam" ──▶ BottomSheet (Edit)
  └── "Delete" ──▶ ConfirmDialog

/admin/notices (Notices)
  ├── "New notice" ──▶ BottomSheet (Create)
  └── Notice row ──▶ BottomSheet (Edit) ──▶ "Delete notice" ──▶ ConfirmDialog

/admin/profile (Profile)
  ├── Stat "STUDENTS" ──▶ /admin/students
  ├── Stat "STAFF" ──▶ /admin/staff
  ├── Stat "THIS MONTH" ──▶ /admin/fees
  ├── Manage Grid ──▶ /admin/staff | /admin/approvals | /admin/fees | /admin/notices
  ├── "Reports & exports" ──▶ Alert ──▶ Browser (/admin/reports)
  ├── "Help & support" ──▶ /support
  └── "Logout from this device" ──▶ ConfirmDialog ──▶ /login
```

---

### B. Principal (`/principal`)

**Bottom Dock Tabs (`PRINCIPAL_TABS`):**
- `Home` (`/principal`)
- `Verify` (`/principal/approvals`)
- `Staff` (`/principal/staff`)
- `Exams` (`/principal/exams`)
- `Profile` (`/principal/profile`)

**Full Route Graph:**
```
/principal (Home)
  ├── Header Avatar ──▶ /principal/profile
  ├── Staff Hero "View" ──▶ /principal/staff
  ├── KPI "ON ROLL" ──▶ /principal/staff ──▶ /principal/staff/[id]
  │                                  └── "Assign task" ──▶ /principal/tasks
  ├── KPI "STUDENTS" ──▶ /principal/students ──▶ /principal/student/[id] ──▶ /principal/receipt/[id]
  ├── KPI "AWAITING" ──▶ /principal/approvals
  ├── Assign Task Hero "New task" ──▶ /principal/tasks
  ├── "LEAVE APPROVALS" row ──▶ /principal/approvals
  ├── Quick Actions ──▶ /principal/staff | /principal/approvals | /principal/staff | /principal/profile
  ├── "RECENT NOTICES" "View all" ──▶ /principal/notices
  ├── "Send announcement to all staff" ──▶ /principal/notices
  └── "Expenses & cashflow" row ──▶ /principal/expenses

/principal/profile (Profile)
  ├── Stat "STUDENTS" ──▶ /principal/students
  ├── Stat "STAFF" ──▶ /principal/staff
  ├── Manage Grid ──▶ /principal/staff | /principal/approvals
  ├── "Reports & exports" ──▶ Alert ──▶ Browser (/admin/reports)
  ├── "Help & support" ──▶ /support
  └── "Logout from this device" ──▶ ConfirmDialog ──▶ /login
```

---

### C. Accountant (`/accountant`)

**Bottom Dock Tabs (`ACCOUNTANT_TABS`):**
- `Home` (`/accountant`)
- `Collections` (`/accountant/collections`)
- `Dues` (`/accountant/dues`)
- `Notices` (`/accountant/notices`)
- `Profile` (`/accountant/profile`)

**Full Route Graph:**
```
/accountant (Home)
  ├── Header Avatar ──▶ /accountant/profile
  ├── Hero "Receipts" ──▶ /accountant/collections
  ├── KPI "COLLECTED" ──▶ /accountant/collections
  ├── KPI "DUE" / "WITH DUES" ──▶ /accountant/dues ──▶ /accountant/student/[id] ──▶ /accountant/receipt/[id]
  ├── Quick Actions ──▶ /accountant/collections | /accountant/dues | /accountant/profile
  ├── "Expenses & cashflow" row ──▶ /accountant/expenses
  └── "RECENT RECEIPTS" row ──▶ /accountant/receipt/[id]
      └── "View all" ──▶ /accountant/collections

/accountant/collections (Collections)
  └── Income payment row ──▶ /accountant/receipt/[id]

/accountant/profile (Profile)
  ├── Stat "STUDENTS" ──▶ /accountant/students ──▶ /accountant/student/[id]
  ├── Stat "THIS MONTH" ──▶ /accountant/collections
  ├── Manage Grid ──▶ /accountant/collections | /accountant/dues
  ├── "Reports & exports" ──▶ Alert ──▶ Browser (/admin/reports)
  ├── "Help & support" ──▶ /support
  └── "Logout from this device" ──▶ ConfirmDialog ──▶ /login
```

---

### D. Teacher (`/teacher`)

**Bottom Dock Tabs (`TeacherShell` — feature-flag gated):**
- `Home` (`/teacher`)
- `Attend.` (`/teacher/attendance` — if `teacherTabs.attendance`)
- `Academics` (`/teacher/academics` — if `teacherTabs.homework || teacherTabs.assignments`)
- `Inbox` (`/teacher/inbox`)
- `Profile` (`/teacher/profile`)

**Full Route Graph:**
```
/teacher (Home)
  ├── Bell Icon ──▶ /teacher/inbox
  ├── Avatar ──▶ /teacher/profile
  ├── Check-in / Check-out Hero button ──▶ /teacher/attendance
  ├── "Timetable" link ──▶ /teacher/academics
  ├── "TASKS" ("View all" or task row) ──▶ /teacher/tasks
  ├── Quick Actions ──▶ /teacher/attendance | /teacher/academics | /teacher/tasks | /teacher/inbox
  ├── "View full school calendar" row ──▶ /teacher/academics
  └── "View full history" CTA ──▶ /teacher/history

/teacher/attendance (Attend.)
  ├── "Open settings" (permission denied) ──▶ Linking.openSettings()
  └── "Check in" / "Check out" (when requireSelfie=true) ──▶ SelfieCaptureModal

/teacher/academics (Academics)
  ├── "Post homework" row ──▶ /teacher/homework
  └── "View exam timetables" row ──▶ /teacher/exams (Stub screen)

/teacher/profile (Profile)
  ├── "Attendance history" ──▶ /teacher/history
  ├── "My tasks" ──▶ /teacher/tasks
  ├── "Documents & payslips" ──▶ Alert ──▶ Browser (/teacher/salary)
  ├── "Help & support" ──▶ /support
  └── "Logout from this device" ──▶ ConfirmDialog ──▶ /login

/teacher/face (Unlinked in UI; deep-link / push route only)
  └── Back button ──▶ router.back()
```

---

### E. Parent (`/parent`)

**Bottom Dock Tabs (`ParentShell` — feature-flag gated):**
- `Home` (`/parent`)
- `Finance` (`/parent/fees` — if `parentTabs.fees`)
- `Attend.` (`/parent/attendance` — if `parentTabs.attendance`)
- `Homework` (`/parent/homework` — if `parentTabs.homework`)
- `Profile` (`/parent/profile`)

**Full Route Graph:**
```
/parent (Home)
  ├── ChildSwitcher (persists selected studentId across tabs)
  ├── Fees Due Hero "Pay now" ──▶ Toast ("Please pay at the school office or web portal.")
  ├── Services Grid:
  │     ├── "Receipts" ──▶ /parent/fees
  │     ├── "Report card" ──▶ Alert ──▶ Browser (/portal/exams)
  │     ├── "Timetable" ──▶ Alert ──▶ Browser (/portal/calendar)
  │     ├── "Message" ──▶ /parent/messages
  │     └── "Hall ticket" ──▶ /parent/hall-ticket
  ├── "RECENT RECEIPTS" "View all" ──▶ /parent/fees
  ├── "HOMEWORK" item row ──▶ /parent/homework
  └── "Message the school" CTA ──▶ /parent/messages

/parent/fees (Finance)
  ├── "Pay now" ──▶ Toast
  └── Payment row (non-cancelled) ──▶ Native Share Sheet (Receipt text)

/parent/hall-ticket (Subpage)
  └── Exam row ──▶ Expand inline Hall Ticket Card

/parent/messages (Subpage)
  └── Floating Action Button (edit) ──▶ BottomSheet ("Message the school")

/parent/profile (Profile)
  ├── "Documents & receipts" ──▶ Alert ──▶ Browser (/portal/downloads)
  ├── "Help & support" ──▶ /support
  └── "Logout from this device" ──▶ ConfirmDialog ──▶ /login
```

---

### F. Driver (`/driver`) *(Additional Role in Codebase)*

**Bottom Dock Tabs (`DriverShell`):**
- `Home` (`/driver`)
- `Route` (`/driver/route`)
- `Profile` (`/driver/profile`)

**Route Graph:**
```
/driver (Home)
  ├── Avatar ──▶ /driver/profile
  ├── "Verify face" ──▶ FaceCheckModal
  ├── "Enable location" / "How to" ──▶ LocationTutorialModal ──▶ Phone Settings
  ├── SwipeToStart (Start) ──▶ BottomSheet (Confirm Start)
  ├── Next stop "Count"/"Update" ──▶ BottomSheet (Stop Count Stepper)
  └── SwipeToStart (End) ──▶ BottomSheet (Confirm End)

/driver/route (Route)
  └── Stop timeline row / "Correct a stop count" ──▶ BottomSheet (Stop Count Stepper)

/driver/profile (Profile)
  ├── "Show me how" ──▶ LocationTutorialModal
  └── "Sign out" ──▶ ConfirmDialog ──▶ /login
```
