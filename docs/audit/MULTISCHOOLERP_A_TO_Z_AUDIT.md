# MultiSchoolERP v3.8 — Complete A-to-Z Audit, Tech Architecture & NarayanaOS Blueprint

> **Source Inspected:** `https://demo.multischoolerp.com` (`YUG-SCHOOL v3.8.0`, School Admin panel at `1440×900` desktop viewport)  
> **Scope:** Frontend UI/UX System, Visible Backend/API Behavior, Complete 44-Module / 291-Screen Catalog, NarayanaOS Missing-Module Gap Map (Firebase Spark Safe), and Reusable Build Prompt.

---

## 1. Frontend & Backend Architecture Comparison

| Layer | `demo.multischoolerp.com` (Inspected) | NarayanaOS Current Stack | How NarayanaOS Will Outperform It |
|---|---|---|---|
| **Frontend Framework** | Server-rendered **Laravel Blade + AdminLTE + Bootstrap + jQuery DataTables + Chart.js** | **Next.js App Router + React + Tailwind CSS** (`apps/web`) + Electron (`apps/desktop`) | React client transitions + instant skeleton loaders (eliminates `multischoolerp`'s blank `tbody` flash before DataTables XHR completes). |
| **Database & Hosting** | Relational SQL (likely MySQL/MariaDB) behind **Cloudflare** (`POST /cdn-cgi/rum?`) | **Firebase Auth + Firestore (Spark Free Tier)** hosted on **Vercel** (`bom1`) | Zero monthly VPS/SQL hosting cost using Firestore `.count()`, summary docs, and bounded queries. |
| **Table Pagination & Search** | **Yajra / jQuery DataTables Server-Side** (`GET <route>?draw=N&columns[...]=...&search[value]=...`) | Direct Firestore queries (currently breaks cursor fallback & caps search at `200` on `/admin/parents`) | **In-memory deduped server cache (`serverCache.ts`, 60s TTL + write invalidation)** + joined family index serving 451+ rows in `< 100ms` (vs. `1.49s–2.49s` uncached SQL draws). |
| **Caching Strategy** | `cache-control: no-cache, private` (runs fresh SQL queries every draw) | Per-instance `serverCache.ts` + client `sessionStorage` cache | Near-zero repeat Firestore reads per session while invalidating immediately on writes/updates. |
| **API Payload Hygiene** | `/school/parents?draw=2` exposed raw attributes (`plain_password`, `otp`, `otp_expires_at`, `bound_device_uuid`) | RBAC-gated (`requirePermission`) explicit DTO projection | Strict server allowlisting of returned user/parent fields — never expose password/OTP/token fields. |
| **Unique Differentiators** | 44 modules, ERP Navigator, Rapid Fee Mode (`F2–F8`), 360° Student View, Undo Center | **Telegram Admin Bot Approvals**, `Ctrl+K` Command Palette, Electron WhatsApp/SMS Agent, Multi-Branch Switcher | Combining `multischoolerp`-grade DataTable/Ledger UX onto NarayanaOS's Telegram + Desktop + Spark engine. |

---

## 2. Frontend UI/UX Patterns Worth Adopting (and Defects to Avoid)

### High-Impact Patterns Observed
1. **Design Tokens & Visual Hierarchy**
   - Light `#f8fafc` workspace background, dark charcoal `#1e2430` collapsible sidebar, crisp white cards (`8–12px` radius, `1px` slate border), `#4f46e5` / `#6366f1` primary actions, soft `#eef2ff` DataTable headers (`11px` uppercase bold labels), and pill badges (`Created`, `Updated`, `Studying`, `Unpaid`).
2. **Unified DataTable Toolbar (Students, Parents, Dues, Audit Trail)**
   - Top metric summary chips (`218 Session Total · 281 All Time · 63 Unassigned` / `291 Parent Accounts`)
   - Compact multi-filter bar (`Class`, `Section`, `Siblings`, `Enrollment Status`)
   - Action toolbar: **`List / Grid` toggle**, **`Show 10 / 25 / 50 / 100`**, **`Copy / CSV / Excel / PDF / Print / Columns ▾`**, right-aligned instant search, plus row icon buttons (`View`, `Edit`, `Link`, `Status`).
   - **Inline Linked Children & Sibling Badges** directly inside directory rows (`Shlok (Class I), Rajesh (Class II)`).
3. **Executive Pro X Dashboard Layout**
   - Top 8-card color-coded KPI strip (`Students`, `Staff`, `Attendance %`, `Collected Today`, `Fees Due CRITICAL`, `Income`, `Leaves Today`, `Capacity Used`).
   - 3-column **Bento Module Grid** with internal tabs (`Overview / Recent / Dues`) and progress bars, plus `Financial Trend (15 Days)` & `Attendance (7 Days)` charts and a `Customize` widget reorder/hide toggle.
4. **Finance & Fee Collection UX (`Collect Fees` + `Rapid Tally Mode`)**
   - Shared horizontal sub-nav separating **Fee Collection** from **Accounting Books (`Day Book`, `Bank Accounts`, `Income/Expense`)**.
   - **Student Fee Ledger Page/Drawer**: `All Years / This Session` toggle, **6 mini KPI tiles** (`Total Assigned`, `Total Paid`, `Concession`, `Fine`, `Balance Due`, `Wallet Balance`), collapsible installment/group tables, inline `Apply Discount` / `Waive Fine`, `Collect Selected` modal with 6 modes + `Deposit To (Bank/Cash)` ledger selector + `Save & Print Receipt`.
   - **Rapid Fee Mode**: Keyboard-driven billing (`F2` Search, `F4` Auto-Fill, `F5` Save, `F6` Save & Print, `F7` Discount, `F8` Clear).
5. **Audit Trail Readability**
   - Prominent indigo top notice (*"Automatic cleanup is on..."*) + structured **Old → New value diff pills** (`Changed Paid Amount from 14000.00 to 19000.00`) + user & platform columns.
6. **ERP Navigator (`/school/explore`)**
   - Searchable catalog of all suites, 11-step school lifecycle journey bar, role filters, and 1-click quick task chips so no feature stays hidden.

### UI/UX Defects Found in `multischoolerp` (Do NOT Repeat)
- Blank `tbody` flash while DataTables loads over AJAX (replace with skeleton rows).
- Misaligned `<select>` dropdown carets rendering slightly below inputs.
- 7-digit Rupee KPIs wrapping onto two lines; overlapping checkbox text in Fine Rules.
- Floating bottom-right chat icon overlapping `F8 · CLEAR` in Rapid Mode.
- Currency bug on Transport Dashboard (`$1,240.00` instead of `₹`) and page title bug (`<title>Exam Dashboard</title>`).
- Slow `1.5s–2.5s` uncached DataTable draws & leaked `plain_password`/`otp` keys in `/school/parents` JSON.

---

## 3. Complete A-to-Z Catalog (All 44 Modules & 291 Extracted Screens)

Below is the verified inventory extracted from `/school/explore` and sidebar inspection across all **7 Suites**, mapped against **NarayanaOS's current routes** (`apps/web/app/admin/**`).

> **Legend:** `✅ Built` · `🔧 Needs UX Rebuild` · `🆕 Missing / High-Value Addition` · `⚪ Optional / Specialized`

### Suite 1: Finance & Fees (`22 Screens` in MultiSchoolERP)

#### 1. Fees Collection (15 Screens)
| MultiSchoolERP Screen | Route | NarayanaOS Equivalent & Status |
|---|---|---|
| Fees Dashboard | `/school/fees-dashboard` | 🔧 `/admin/finance` (needs 4-workspace Command Shell + Bento split) |
| Collect Fees (+ Individual Student Ledger & Rapid `F2–F8`) | `/school/collect-fees`, `/school/collect-fees/rapid` | 🔧 `/admin/payments` (add Student Fee Ledger drawer + Rapid keyboard mode + `Deposit To` bank/cash link) |
| Search Due Fees | `/school/due-fees` | 🔧 `/admin/finance/dues`, `/admin/finance/defaulters` |
| Online Transactions | `/school/online-payments` | 🔧 `/admin/finance/collections` / receipts filter |
| Fee Challans | `/school/fee-challans` | ✅ `/admin/fee-challans` |
| Assign Fees | `/school/assign-fees` | ✅ `/admin/fee-structures` / student fee assignment |
| Fees Carry Forward | `/school/fees-carry-forward` | ✅ `/admin/finance/carry-forward` |
| Fee Groups | `/school/fee-groups` | 🔧 Consolidated inside `/admin/fee-structures` |
| Fees Discount | `/school/fee-discounts` | 🔧 `/admin/fee-concessions` (add Fixed/Percentage rule presets) |
| Fee Types | `/school/fee-types` | ✅ `/admin/fee-structures` |
| Generate Due Slip | `/school/due-slips` | ✅ `/admin/finance/due-slips` |
| Due Slip History | `/school/due-slips/history` | 🆕 History tracking for generated due slips |
| Fee Data Audit | `/school/fee-audit` | 🆕 Automated integrity check (unlinked receipts / balance mismatches) |
| Import Center (Arrears / Advance CSV) | `/school/fee-imports` | 🆕 Dedicated Fee CSV batch importer (`admission_no`, `arrears_amount`, `advance_amount`) |
| Late Fine Rules | `/school/fee-fine-rules` | ✅ `/admin/fee-fine-rules` (note: enforce `Fine Waive` approval integration) |

#### 2. Accounts & Finance (7 Screens)
| MultiSchoolERP Screen | Route | NarayanaOS Equivalent & Status |
|---|---|---|
| All Transactions | `/school/transactions` | 🔧 `/admin/finance/ledger` |
| Accounts Dashboard | `/school/accounting/dashboard` | 🔧 `/admin/finance` (split Accounts KPIs clearly from Fees KPIs) |
| Income | `/school/accounts/incomes` | ✅ `/admin/finance/income` |
| Expense | `/school/accounts/expenses` | ✅ `/admin/finance/expenses` (+ `/admin/finance/debit-vouchers`) |
| Income Heads / Expense Heads | `/school/accounts/income-heads`, `/school/accounts/expense-heads` | ✅ `/admin/masters` |
| Bank Accounts | `/school/bank-accounts` | ✅ `/admin/finance/banking`, `/admin/finance/branch-accounts` (+ cash-book, trial-balance, profit-loss, payables, receivables, deleted-bills, statements) |

---

### Suite 2: Students (`30 Screens` in MultiSchoolERP)

#### 3. Student Information (13 Screens)
| MultiSchoolERP Screen | Route | NarayanaOS Status |
|---|---|---|
| Student Dashboard | `/school/student-dashboard` | 🆕 Dedicated enrollment / class distribution / strength overview |
| Student Admission (5-Step Wizard) | `/school/students/create` | 🔧 `/admin/students` modal (upgrade to clean multi-step admission + Admission Form) |
| Student List (DataTable + Bulk Edit/Delete + Photo Cards) | `/school/students` | 🔧 `/admin/students` (add List/Grid, `Show N`, siblings pill, column picker) |
| Search by Photo | `/school/students-face-search` | ⚪ Face matching search across student photos (reuses `face-attendance` models if needed) |
| Parents & Guardians (Directory + Child Pills + Credentials) | `/school/parents` | 🔧 `/admin/parents` (critical rebuild for 451+ parents + Slide-Over Family Drawer) |
| Student Attendance | `/school/student-attendance` | ✅ `/admin/student-attendance` |
| Behavior Records | `/school/student-behavior` | 🆕 Discipline / commendation points log per student |
| Student Houses | `/school/student-houses` | 🆕 School House management & points |
| Student Categories | `/school/student-categories` | ✅ Handled via Masters/Student attributes |
| TC & Exit | `/school/student-exits` | ✅ `/admin/certificates` + promotions |
| Deleted Students (Recycle Bin) | `/school/students-recycle-bin` | 🆕 Soft-delete recycle bin with restore vs permanent purge |
| Custom Fields / Admission Settings | `/school/custom-fields`, `/school/admission-settings` | ✅ `AdmissionApprovalSettings` + Settings |

#### 4. Alumni (5 Screens)
- `Alumni Dashboard` (`/school/alumni/dashboard`), `Alumni Directory` (`/school/alumni`), `Alumni Guide` (`/school/alumni/guide`), `Alumni Events` (`/school/alumni/events`), `Event Check-in` (`/school/alumni/checkin`) → ⚪ *Optional expansion (low immediate priority).*

#### 5. Certificates & Documents (4 Screens)
- `Upload Marksheet`, `Manage Uploads`, `Certificate Templates` (`/school/certificate-templates`), `Certificates & Documents` (`/school/generate-document`) → ✅ Covered by `/admin/certificates`, `/admin/certificates/manual-template`, `/admin/templates`, `/admin/report-cards`.

#### 6. ID Cards (4 Screens)
- `Staff ID Card`, `Student ID Cards`, `Staff ID Cards`, `Card Designs` → ✅ Covered by `/admin/id-cards` (can enhance designer templates).

#### 7. Lead Management (3 Screens)
- `Lead Dashboard` (`/school/leads/dashboard`), `Lead Pipeline Board` (`/school/leads/board` Kanban), `Lead Sources & Stages` (`/school/leads/settings`) → 🆕 *High-value admission funnel addition.*

#### 8. Student Health Records (1 Screen)
- `Health Records` (`/school/student-health`) → 🆕 *Helpful tab inside Student 360° Profile (`BMI`, allergies, vaccination, nurse notes).*

---

### Suite 3: Academics (`93 Screens` in MultiSchoolERP)

#### 9. Academics (11 Screens)
- `Academic Dashboard`, `Academic Sessions`, `Classes`, `Sections`, `Subjects`, `Assign Subjects`, `Assign Electives`, `Assign Class Teacher`, `Manage Periods`, `Class Timetable`, `Promote Students` → ✅ Built across `/admin/academics`, `/admin/academic-years`, `/admin/masters`, `/admin/timetable`, `/admin/promotions` (add unified `Academic Dashboard` + elective assignment UI).

#### 10. Offline Examinations (12 Screens)
- `Exam Dashboard`, `Manage Offline Exams`, `Exam Types`, `Schedule & Marks Setup`, `Enter Marks`, `Cocurricular Areas`, `Cocurricular Grades`, `Manage Grades`, `Report Card Setups`, `Generate Marksheet`, `Teacher Remarks`, `Datesheet` → ✅ Mostly built (`/admin/exams`, `/admin/report-cards`), 🆕 add `Datesheet` builder + `Cocurricular Areas/Grades` UI.

#### 11. Online Examinations (4 Screens) & Assessment (4 Screens)
- `Online Exam Dashboard`, `Manage Online Exams`, `Question Bank`, `Chapters & Topics`, `Assessment Dashboard`, `Assessments`, `Assessment Guide`, `Assessment Reports` → 🔧 Partially built (`/admin/online-exams`); unify Question Bank & chapter tagging.

#### 12. Classroom Management (12 Screens)
- `Classroom List`, `Buildings & Blocks`, `Room Label Matching`, `Room Plan`, `Capacity Report`, `Room Timetable`, `Free Rooms`, `Room Usage`, `Room Clashes`, `Room Bookings`, `Room Maintenance`, `Classroom Guide` → ⚪ *Optional campus infrastructure suite.*

#### 13. Lesson Planner (8 Screens) & Study Center (4 Screens) & Homework (1 Screen) & Live Classes (2 Screens)
- `Lesson Planner Dashboard`, `Lesson Plans`, `Review`, `Approvals`, `Coverage`, `Reports`, `Settings`, `Guide` → 🆕 *Great teacher workflow addition tied to Telegram Approval alerts.*
- `Study Center`, `Classwork & Logbook`, `Manage Syllabus`, `Manage Resources`, `Homework & Assignments`, `Manage Live Classes` → 🔧 `/admin/homework`, `/admin/academics/assignments` (add Syllabus tracker & Study Materials vault).

#### 14. Labs (7 Screens), CBC / Competency Academics (6 Screens), Digital Evaluation / OSM (6 Screens), Holistic Progress Card (5 Screens), Online Courses (11 Screens)
- **Lab Management** (`Lab List`, `Practical Register`, `Incidents`, `Issue Desk`, `Batches`, `Reports`), **CBC** (`Strands`, `Competencies`, `Pathways`), **Holistic Progress Card** (`NEP 2020`), **OSM** (`Digital Answer Sheet Evaluation`), **Online Courses** (`LMS`, `Coupons`, `Orders`) → ⚪ *Specialized academic add-ons depending on board/curriculum.*

---

### Suite 4: Staff (`15 Screens` in MultiSchoolERP)

#### 15. Human Resource (15 Screens)
| MultiSchoolERP Screen | Route | NarayanaOS Status |
|---|---|---|
| HR Dashboard | `/school/hr-dashboard` | 🆕 Unified HR overview (Staff by Dept donut, Leaves today, Payroll status) |
| Staff Directory | `/school/staff` | 🔧 `/admin/teachers` & `/admin/users` (ensure strict Teachers vs Drivers vs Office separation) |
| Staff Attendance | `/school/staff-attendance` | ✅ `/admin/attendance`, `/admin/face-attendance`, `/admin/biometric` |
| Payroll & Set Salary & Salary Templates & Manage Staff Loans | `/school/payroll`, `/school/staff-salary`, `/school/salary-templates`, `/school/loans` | ✅ `/admin/salary` (`SalaryAdvancesPanel`) — add **Salary Templates** & clean Teacher/Driver payroll split |
| Approve Leave & Leave Types | `/school/approve-leave`, `/school/leave-types` | 🔧 `/admin/approvals` (connect **Leave Requests** directly to **Telegram Inline Approvals**!) |
| Departments / Designations / HR Settings | `/school/departments`, `/school/designations`, `/school/hr-settings` | ✅ Handled via Masters / Settings |
| Appraisals (`Cycles`, `Criteria`, `Appraisals`) | `/school/appraisal-*` | ⚪ Optional HR performance review module |

---

### Suite 5: Operations (`71 Screens` in MultiSchoolERP)

- **Front Office (8 Screens)** (`/school/front-office/*`): `Dashboard`, `Admission Enquiries`, `Visitor Book`, `Complaints`, `Postal Records`, `Gate Passes`, `Gate Terminal` (QR scanner kiosk), `Campus Workers` → 🆕 *High-utility daily school desk module.*
- **Transport (6 Screens)** (`/school/transport/*`): `Transport Dashboard`, `Manage Vehicles`, `Live Operations`, `Manage Routes`, `Live Vehicle Tracking`, `Drivers` → ✅ Built in `/admin/transport/**` (plus `daily-km`, `fuel-logs`, `insurance`, `maintenance`, `bus-finance` which NarayanaOS already does even deeper!).
- **Inventory (11 Screens)** (`/school/inventory/*`): `Dashboard`, `Issue Item`, `Add Stock`, `Item List`, `Categories`, `Suppliers`, `Point of Sale`, `Sales History`, `Purchase Orders`, `GRNs`, `Supplier Payments` → 🔧 `/admin/inventory` (can upgrade to PO + GRN + Stock Issue).
- **Asset Management (9 Screens)** (`/school/assets/*`): `Dashboard`, `Register`, `Categories`, `Assignments`, `Depreciation`, `Maintenance`, `Disposals`, `Audits`, `Reports` → ⚪ Fixed asset registry.
- **Library (4 Screens)** (`/school/library/*`): `Dashboard`, `Issue/Return Book`, `Manage Books`, `Categories` → ✅ `/admin/library` (upgrade with DataTable + barcode search).
- **Hostel (5 Screens)** (`/school/hostel/*`): `Dashboard`, `Student Allocation`, `Rooms`, `Room Types`, `Hostels` → ✅ `/admin/hostel`.
- **Biometric (4 Screens)** + **QR Code Attendance (4 Screens)**: ✅ `/admin/biometric` + `/admin/face-attendance` (can add fast **QR Card Attendance Scanner** mode).
- **Canteen & Cashless Campus (17 Screens)** & **CCTV / Surveillance (3 Screens)**: ⚪ Optional campus add-ons.

---

### Suite 6: Engagement (`26 Screens` in MultiSchoolERP)

- **Parent–Teacher Meetings (`PTM`, 6 Screens)**: `PTM Dashboard`, `Schedule Meetings`, `Attendance & Remarks`, `Follow-ups`, `Reports`, `Guide` → 🆕 *Great addition connecting Parents & Teachers.*
- **Communications (5 Screens)**: `Notice Board`, `Events & Holidays`, `Compose Broadcast`, `Broadcast History`, `Comms Wallet` → ✅ `/admin/notices`, `/admin/holidays`, `/admin/communications`, `/admin/messages` + Electron Desktop Agent.
- **Engagement & Creatives (5 Screens)**: `Image Gallery`, `Creatives`, `Birthday Manager`, `Festival Greetings`, `Auto-send Settings` → 🆕 *Automated birthday/festival greeting cards.*
- **Surveys & Feedback (5 Screens)**, **Knowledge Base & Chatbot (3 Screens)**, **Student–Teacher Chat & Moderation (2 Screens)**: ✅ NarayanaOS already has `/admin/ai-agent/**` (`AIChatPanel`); Surveys & Help Center optional.

---

### Suite 7: Admin & Settings (`34 Screens` in MultiSchoolERP + Main Nav Utilities)

- **Main Nav Cross-Cutting Utilities**:
  - **ERP Navigator** (`/school/explore`) → 🔧 `/admin/explore` exists; upgrade with 7-suite grouped catalog + quick-task chips.
  - **Import Hub** (`/school/import-hub`) → 🆕 Unified multi-module CSV importer (`Students`, `Parents`, `Fee Arrears`, `Staff`, `Books`) with validation preview.
  - **Undo Center** (`/school/undo-center`) → 🆕 Dedicated rollback center showing recent reversible edits/deletes with 1-click Restore.
  - **Platform Updates** (`/school/platform-updates`) → 🆕 Pairs cleanly with NarayanaOS's **After-Login ERP Workflow Spotlight Popup**.
- **System & Governance**:
  - `School Settings`, `Roles & Permissions` (`/school/roles`), `Payment Gateway`, `Notification Settings`, `Admission Form Fields`, `Module Settings`, `Backup Management` → ✅ Built in `/admin/settings`, `/admin/backup`, `/admin/schools`, `/admin/branches`, `/admin/portal`.
  - **Audit Trail** (`/school/audit-trail`) → 🔧 `/admin/settings/activity-logs` (upgrade with **Old → New diff pills**, export toolbar, and **3-day / 72h auto-cleanup** per your rule).
  - **Reports Hub (`Reports & Analytics`)** (`/school/reports`) → 🔧 `/admin/reports` (unify `Fees 360`, `Attendance 360`, `Marksheet Register`, `Transport 360`).
  - **Compliance & Governance** (12 Screens: `/school/compliance/*`, profile, checklist, document vault, inspections, calendar) → *Specialized regulatory/accreditation compliance pack.*

---

## 4. Top Missing Features Recommended for NarayanaOS (Spark-Safe Priority Order)

1. **Parents Directory 451+ Complete Rebuild (`/admin/parents`)**
   - Full server-cached Family ↔ Student index, search across all 451+ families (parent name, phone, login ID, child name, admission no), DataTable + inline Child Pills + Slide-Over Family Drawer.
2. **Finance Command Shell + Individual Student Fee Ledger + Rapid Mode (`/admin/finance`, `/admin/payments`)**
   - Separate **Fee Desk** vs **Accounts Books**, 6-metric Student Fee Ledger, `Deposit To` bank/cash account selector, optional `F2–F8` Rapid mode, and **No-Data CSV Guard** across all finance exports.
3. **All-Approval Hub + Two-Way Telegram Sync (`/admin/approvals`)**
   - Extend Telegram alerts + inline `✅ Approve / ❌ Reject` buttons to **every** approval type (Concessions, Receipt Cancel, Payroll Unlock, Password Override, Attendance Override, Promotions, **Leave Requests**, **Change Requests**), with live Telegram card updates when decided on Web/Desktop.
4. **Audit Trail Upgrade + 3-Day Automatic Cleanup (`/admin/settings/activity-logs`)**
   - Old → New diff badges, retention notice banner, bounded batch auto-purge (`> 72h` via cron + throttled sweep).
5. **After-Login ERP Workflow Banner + Settings On/Off Toggle**
   - Built-in interactive multi-slide spotlight modal after login (Web & Desktop) + complete toggle for `settings_manager` / `super_admin`.
6. **High-Value New Modules Worth Adding Next (Post-Core Rebuild)**
   - **Undo Center** (reversible delete/edit safety net alongside Student Recycle Bin)
   - **Front Office & Lead Management** (Admission Enquiries Kanban, Visitor Log, Gate Passes)
   - **Reports Hub 360°** (`Fees 360`, `Attendance 360`, `Transport 360`, `Marksheet Register`)
   - **PTM Scheduler & Lesson Planner Approvals** (integrates directly with Telegram Admin Approvals)

---

## 5. Copy-Ready Engineering Prompt (To Guide Future Module Builds)

```text
Build/upgrade modules in NarayanaOS (Next.js App Router + Tailwind + Electron Desktop + Firebase Auth/Firestore Spark Free Tier) using the following design and engineering standard:

1. UI/UX Standard:
   - Clean high-contrast workspace (#f8fafc light / #0c1020 dark, #4748a9 indigo accents, crisp 1px borders, 12–16px radius).
   - Replace oversized multi-column cards on large directories (450+ rows) with high-density Enterprise DataTables:
     * Top KPI summary strip + multi-filter bar (Class, Section, Status, Role, Date Range).
     * Toolbar with List/Grid toggle, Show 25/50/100 rows, Column visibility toggle, instant search, and Export CSV (ALWAYS disabled when dataset has 0 rows — never download blank CSVs).
     * Tinted table headers (#eef2ff / uppercase 11px labels), skeleton loading rows (no blank flash), inline relation pills (e.g., linked children, siblings, payment mode), and a Right Slide-Over Drawer for viewing/editing/collecting without losing table scroll position.
   - Keep Finance split cleanly between Fee Desk (Student Fee Ledger w/ Assigned/Paid/Concession/Fine/Balance tiles, Deposit-To bank/cash link, Print Receipt, and F2–F8 Rapid Entry) and Accounting Books (Cash Book, Bank Accounts, General Ledger, Expenses, P&L).

2. Firebase Spark Safety Rules (50K reads / 20K writes / 20K deletes per day):
   - Use serverCache.ts `cached()` with write invalidation + client sessionStorage cache per active school/branch/range.
   - Perform server-side batched joins (in chunks of 30) — zero N+1 client reads.
   - Use Firestore `.count()` aggregations and summary documents for dashboard KPIs; fetch only active tabs lazily.
   - Never expose sensitive fields (passwords, OTPs, secrets, device tokens) in directory JSON responses.
   - Enforce RBAC (`requirePermission` / `requireRole`) on every API route and separate Staff roles cleanly (Teachers vs Drivers vs Office).

3. Governance, Sync & Retention:
   - All admin approval types (Fee Concessions, Receipt Cancellations, Payroll Unlocks, Password Overrides, Attendance Overrides, Promotions, Leave Requests, Change Requests) sync two-ways between Web/Desktop (/admin/approvals) and Telegram Admin Bot inline cards (`editMessageText` removes stale buttons on cross-channel decision).
   - Activity Logs show structured Old -> New field diffs and automatically delete logs older than 3 days (72h) via bounded Spark-safe batch sweeps + cron endpoint.
```
