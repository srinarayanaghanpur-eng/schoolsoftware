"use client";

import { PageHeader } from "@/components/PageHeader";
import { usePopup } from "@/components/CenterPopup";
import { useAdminSession } from "@/components/AdminSessionContext";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";
import { DEFAULT_PORTAL_CONFIG, normalizePortalConfig, type PortalConfig } from "@/lib/portalConfig";
import { PORTALS_UPDATED_EVENT } from "@/lib/usePortalConfig";
import {
  ATTENDANCE_WINDOWS,
  DEFAULT_SETTINGS,
  EMPLOYMENT_TYPE_LABELS,
  normalizeAttendanceWindows,
  type AttendanceWindowSlot,
  type AttendanceWindowsConfig,
  type EmploymentType,
  type SalaryRules
} from "@sri-narayana/shared";
import { Banknote, Clock3, Loader2, Lock, RotateCcw, Save, ScanFace, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { useEffect, useState } from "react";

type SwitchOption<G extends keyof PortalConfig> = {
  key: keyof PortalConfig[G];
  label: string;
  description: string;
};

const PORTAL_SWITCHES: SwitchOption<"portals">[] = [
  { key: "parentPortal", label: "Parent & Student Portal", description: "Master switch for all /portal pages." },
  { key: "teacherPortal", label: "Teacher Portal", description: "Master switch for all /teacher pages." },
  { key: "driverPortal", label: "Driver Bus Tracking", description: "Driver mobile trip start and live GPS sharing." }
];

const PARENT_TAB_SWITCHES: SwitchOption<"parentTabs">[] = [
  { key: "attendance", label: "Daily Attendance", description: "Monthly student attendance status and percentage." },
  { key: "homework", label: "Homework", description: "Daily class homework & assignments." },
  { key: "fees", label: "Fees & Payments", description: "Fee summary, online payment, and receipts." },
  { key: "exams", label: "Exams & Marks", description: "Exam schedules, marks, and hall tickets." },
  { key: "onlineExams", label: "Online Tests", description: "Online assessments inside the portal." },
  { key: "notices", label: "Notices & Circulars", description: "School announcements and circulars." },
  { key: "calendar", label: "School Calendar", description: "Academic events and holidays." },
  { key: "gallery", label: "Photo Gallery", description: "Shared school event photo albums." },
  { key: "ptm", label: "Parent-Teacher Meetings", description: "PTM slots and meeting records." },
  { key: "transport", label: "Transport & Live Bus", description: "Assigned route, bus info, and live trip status." },
  { key: "downloads", label: "Downloads", description: "Documents and downloadable resources." },
  { key: "contact", label: "Contact School", description: "Support contact and parent messages." }
];

const TEACHER_TAB_SWITCHES: SwitchOption<"teacherTabs">[] = [
  { key: "homework", label: "Homework", description: "Create and review class homework." },
  { key: "assignments", label: "My Classes", description: "Assigned subjects and class lists." },
  { key: "attendance", label: "Attendance", description: "Teacher attendance check-in and history." },
  { key: "lessonPlans", label: "Lesson Plans", description: "Daily lesson plan tracking." }
];

const ATTENDANCE_SOURCE_SWITCHES: SwitchOption<"attendanceSources">[] = [
  {
    key: "esslBiometric",
    label: "eSSL Biometric Device Sync",
    description: "Receive fingerprint/face machine punches via /api/biometric/log."
  },
  {
    key: "faceAttendance",
    label: "Face Biometric Kiosk & Mobile Face",
    description: "Synced master switch for Web Auto Face Kiosk & Mobile Face check-in. Can stay ON alongside eSSL."
  },
  {
    key: "gpsCheckIn",
    label: "Mobile GPS & Selfie Check-In",
    description: "Allow teacher/staff attendance via campus check-in on mobile & web."
  },
  {
    key: "requireGeofence",
    label: "Campus GPS Geofence Lock",
    description: "ON: require staff inside campus radius (150m). OFF: mark attendance without GPS distance check."
  },
  {
    key: "requireTimeWindow",
    label: "Check-In / Check-Out Time Lock",
    description: "ON: allow check-in/out only within configured shift hours. OFF: teachers can mark anytime."
  }
];

const SHIFT_TYPES: EmploymentType[] = ["full_time", "part_time_morning", "part_time_afternoon"];

const TIME_FIELDS: Array<{ key: keyof AttendanceWindowSlot; label: string }> = [
  { key: "checkInStart", label: "Check-In Open" },
  { key: "lateAfter", label: "Late After" },
  { key: "checkInEnd", label: "Check-In Close" },
  { key: "checkOutStart", label: "Check-Out Open" },
  { key: "checkOutEnd", label: "Check-Out Close" }
];

const PAYROLL_PAGE_SWITCHES: SwitchOption<"payrollPages">[] = [
  {
    key: "salaryGeneration",
    label: "Monthly Salary Generation",
    description: "Allow generating and recalculating monthly payroll reports."
  },
  {
    key: "salaryAdvances",
    label: "Salary Advances Page / Tab",
    description: "Show or hide the Advances tab and advance deduction recovery."
  },
  {
    key: "salaryApprovals",
    label: "Payroll Access Approvals Tab",
    description: "Show accountant payroll unlock request approvals tab."
  },
  {
    key: "salarySlipsPrint",
    label: "Salary Slips & Print Tab",
    description: "Show or hide printable A4 salary slips across the payroll page."
  }
];

const MODULE_SWITCHES: SwitchOption<"modules">[] = [
  { key: "students", label: "Students & Admissions", description: "Student directory, admissions, records, and ID cards." },
  { key: "parents", label: "Parents Directory", description: "Parent accounts and student linkage." },
  { key: "staff", label: "Staff Directory", description: "Teachers and staff profiles." },
  { key: "attendance", label: "Staff Attendance Module", description: "Master attendance calendar, logs, and leave tracking." },
  { key: "academics", label: "Academics & Timetable", description: "Subjects, timetable, calendar, and holidays." },
  { key: "exams", label: "Exams, Marks & Homework", description: "Exams, report cards, and homework management." },
  { key: "onlineExams", label: "Online Exams", description: "Online test builder and results." },
  { key: "promotions", label: "Student Promotions", description: "Year-end class promotion workflow." },
  { key: "fees", label: "Fees & Finance", description: "Fee collection, structures, challans, expenses, and ledger." },
  { key: "feeReminders", label: "Fee Reminders", description: "Automated fee reminder queue and logs." },
  { key: "transport", label: "Transport & Live Bus Map", description: "Vehicles, routes, drivers, trips, fuel, and live map." },
  { key: "busFinance", label: "Bus Finance & EMI", description: "Bus loans, EMIs, and vehicle finance reports." },
  { key: "communications", label: "Notices, Messages & SMS/WhatsApp", description: "Notices, parent messages, notifications, and bulk sender." },
  { key: "library", label: "Library", description: "Book catalog and issue/return records." },
  { key: "hostel", label: "Hostel", description: "Rooms and student hostel allotments." },
  { key: "inventory", label: "Inventory & Store", description: "Stock items, movements, and sales." },
  { key: "certificates", label: "Certificates", description: "Bonafide, TC, and custom certificates." },
  { key: "reports", label: "Reports", description: "Financial, student, and operational reports." },
  { key: "aiAgent", label: "AI Assistant", description: "School AI chat, fee summaries, and drafts." },
  { key: "academicYears", label: "Academic Years", description: "Academic session switching and setup." },
  { key: "templatesStudio", label: "Document & Template Studio", description: "Upload and customize Certificate, ID Card, Report Card, Receipt, and Admission templates." },
  { key: "multiSchool", label: "Multi-School & Multi-Branch Mode", description: "Enable multi-school tenant registry and campus branch switching (off by default for single day schools)." }
];

function ToggleSwitch({
  checked,
  disabled,
  label,
  description,
  onToggle
}: {
  checked: boolean;
  disabled: boolean;
  label: string;
  description: string;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-card p-3.5">
      <div className="min-w-0">
        <p className="text-sm font-bold text-foreground">{label}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={onToggle}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
          checked ? "bg-emerald-600" : "bg-muted-foreground/30"
        } ${disabled ? "cursor-not-allowed opacity-55" : "cursor-pointer"}`}
      >
        <span
          className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
            checked ? "translate-x-5" : ""
          }`}
        />
      </button>
    </div>
  );
}

export default function PortalPage() {
  const { role, hasPermission } = useAdminSession();
  const popup = usePopup();
  const canEdit = role === "super_admin" || hasPermission("settings.edit");
  const isSettingsManager = role === "settings_manager";

  const [config, setConfig] = useState<PortalConfig>(DEFAULT_PORTAL_CONFIG);
  const [attendanceWindows, setAttendanceWindows] = useState<AttendanceWindowsConfig>(() =>
    normalizeAttendanceWindows(ATTENDANCE_WINDOWS)
  );
  const [salaryRules, setSalaryRules] = useState<SalaryRules>({ ...DEFAULT_SETTINGS.salaryRules });
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingPayroll, setSavingPayroll] = useState(false);

  useEffect(() => {
    Promise.all([
      adminApiRequest<{ ok: boolean; config: PortalConfig; attendanceWindows?: AttendanceWindowsConfig }>(
        "/api/settings/portals",
        undefined,
        { fresh: true }
      ),
      adminApiRequest<{ ok: boolean; salaryRules: SalaryRules }>("/api/settings/payroll", undefined, { fresh: true }).catch(() => null)
    ])
      .then(([res, payRes]) => {
        if (res?.config) {
          setConfig(normalizePortalConfig(res.config));
          setLoadFailed(false);
        }
        if (res?.attendanceWindows) {
          setAttendanceWindows(normalizeAttendanceWindows(res.attendanceWindows));
        }
        if (payRes?.salaryRules) {
          setSalaryRules({ ...DEFAULT_SETTINGS.salaryRules, ...payRes.salaryRules });
        }
      })
      .catch(() => {
        setLoadFailed(true);
        popup.error("Could not load portal switches", "Saving is disabled until configuration loads.");
      })
      .finally(() => setLoading(false));
  }, []);

  const savePayrollSection = async () => {
    if (!isSettingsManager || loadFailed) return;
    setSavingPayroll(true);
    try {
      await adminApiRequest("/api/settings/payroll", {
        method: "PATCH",
        body: JSON.stringify({
          salaryRules,
          payrollModuleEnabled: config.modules.payroll,
          teacherSalaryTabEnabled: config.teacherTabs.salary,
          payrollPages: config.payrollPages
        })
      });
      window.dispatchEvent(new Event(PORTALS_UPDATED_EVENT));
      popup.success("Payroll settings saved", "Calculation rules and payroll page switches are synced across the ERP.");
    } catch (error) {
      popup.error("Payroll save failed", error instanceof AdminApiError ? error.message : "Could not save payroll settings.");
    } finally {
      setSavingPayroll(false);
    }
  };

  const toggle = <G extends keyof PortalConfig>(group: G, key: keyof PortalConfig[G]) => {
    if (!canEdit) return;
    setConfig((current) => ({
      ...current,
      [group]: {
        ...current[group],
        [key]: !current[group][key]
      }
    }));
  };

  const updateWindowField = (
    shift: EmploymentType,
    field: keyof AttendanceWindowSlot,
    value: string
  ) => {
    if (!canEdit) return;
    setAttendanceWindows((cur) => ({
      ...cur,
      [shift]: {
        ...cur[shift],
        [field]: value
      }
    }));
  };

  const save = async () => {
    if (!canEdit || loadFailed) return;
    setSaving(true);
    try {
      const res = await adminApiRequest<{
        ok: boolean;
        config: PortalConfig;
        attendanceWindows?: AttendanceWindowsConfig;
      }>("/api/settings/portals", {
        method: "PUT",
        body: JSON.stringify({ ...config, attendanceWindows })
      });
      if (res?.config) setConfig(normalizePortalConfig(res.config));
      if (res?.attendanceWindows) setAttendanceWindows(normalizeAttendanceWindows(res.attendanceWindows));
      window.dispatchEvent(new Event(PORTALS_UPDATED_EVENT));
      popup.success("Saved", "Portal switches and attendance time windows updated.");
    } catch (error) {
      popup.error("Save failed", error instanceof AdminApiError ? error.message : "Could not save portal settings.");
    } finally {
      setSaving(false);
    }
  };

  const applyDaySchoolPreset = () => {
    if (!canEdit) return;
    setConfig({
      ...DEFAULT_PORTAL_CONFIG,
      modules: {
        ...DEFAULT_PORTAL_CONFIG.modules,
        hostel: false,
        multiSchool: false
      }
    });
  };

  const enableMultiSchoolPreset = () => {
    if (!canEdit) return;
    setConfig((prev) => ({
      ...prev,
      modules: {
        ...prev.modules,
        multiSchool: true
      }
    }));
  };

  const resetDefaults = () => {
    if (!canEdit) return;
    setConfig(DEFAULT_PORTAL_CONFIG);
    setAttendanceWindows(normalizeAttendanceWindows(ATTENDANCE_WINDOWS));
  };

  return (
    <>
      <PageHeader
        title="Portal & Module Switches"
        description="Turn portals, parent/teacher tabs, and every ERP module on or off for this school."
        action={
          canEdit ? (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn-secondary inline-flex items-center gap-2" onClick={applyDaySchoolPreset} disabled={saving || loading}>
                Day School preset
              </button>
              <button type="button" className="btn-secondary inline-flex items-center gap-2" onClick={enableMultiSchoolPreset} disabled={saving || loading}>
                Enable Multi-School
              </button>
              <button type="button" className="btn-secondary inline-flex items-center gap-2" onClick={resetDefaults} disabled={saving || loading}>
                <RotateCcw size={15} /> Reset defaults
              </button>
              <button type="button" className="btn-primary inline-flex items-center gap-2" onClick={() => void save()} disabled={saving || loading}>
                {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Save switches
              </button>
            </div>
          ) : undefined
        }
      />

      <section className="space-y-6 p-4 md:p-7">
        <div className="card flex items-start gap-3 p-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            {canEdit ? <SlidersHorizontal size={20} /> : <ShieldCheck size={20} />}
          </span>
          <div>
            <h2 className="text-sm font-extrabold text-foreground">Live workspace customization</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {canEdit
                ? "School-wide toggles: turn any portal, tab, or module on/off across web & mobile. (To control individual role actions like Create/Edit/Approve, use Users & Roles.)"
                : "Read-only view. Super Admin or Settings Manager permission (settings.edit) is required to modify switches."}
            </p>
          </div>
        </div>

        {loading ? (
          <div className="card flex items-center gap-3 p-6 text-sm text-muted-foreground">
            <Loader2 size={18} className="animate-spin" /> Loading portal configuration...
          </div>
        ) : (
          <>
            <div className="space-y-3">
              <h2 className="text-base font-extrabold text-foreground">Portals (Master On / Off)</h2>
              <div className="grid gap-3 md:grid-cols-3">
                {PORTAL_SWITCHES.map((item) => (
                  <ToggleSwitch
                    key={String(item.key)}
                    checked={config.portals[item.key]}
                    disabled={!canEdit || saving}
                    label={item.label}
                    description={item.description}
                    onToggle={() => toggle("portals", item.key)}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ScanFace size={18} className="text-primary" />
                  <h2 className="text-base font-extrabold text-foreground">Attendance &amp; Biometric Modes (Single Synced Source)</h2>
                </div>
                <span className="text-xs font-semibold text-muted-foreground">
                  Both eSSL Biometric &amp; Face Attendance can remain ON together
                </span>
              </div>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
                {ATTENDANCE_SOURCE_SWITCHES.map((item) => (
                  <ToggleSwitch
                    key={String(item.key)}
                    checked={config.attendanceSources[item.key]}
                    disabled={!canEdit || saving || !config.modules.attendance}
                    label={item.label}
                    description={item.description}
                    onToggle={() => toggle("attendanceSources", item.key)}
                  />
                ))}
              </div>

              <div className="rounded-2xl border border-border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                      <Clock3 size={18} />
                    </span>
                    <div>
                      <h3 className="text-sm font-extrabold text-foreground">
                        Check-In &amp; Check-Out Time Windows ({config.attendanceSources.requireTimeWindow ? "Enforced" : "Off — Any Time Allowed"})
                      </h3>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Configure shift hours in 24-hour format (IST). Applies immediately to Mobile GPS, Web Check-In, and Face Kiosk.
                      </p>
                    </div>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      className="btn-primary inline-flex items-center gap-1.5 text-xs"
                      disabled={saving || loading}
                      onClick={() => void save()}
                    >
                      {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                      Save Timings
                    </button>
                  )}
                </div>

                <div className="mt-4 space-y-3">
                  {SHIFT_TYPES.map((shift) => (
                    <div
                      key={shift}
                      className={`rounded-xl border border-border bg-muted/20 p-3 transition-opacity ${
                        config.attendanceSources.requireTimeWindow ? "" : "opacity-65"
                      }`}
                    >
                      <p className="text-xs font-extrabold uppercase tracking-wide text-foreground">
                        {EMPLOYMENT_TYPE_LABELS[shift]}
                      </p>
                      <div className="mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                        {TIME_FIELDS.map((field) => (
                          <label key={field.key} className="text-[11px] font-bold text-muted-foreground">
                            {field.label}
                            <input
                              type="time"
                              value={attendanceWindows[shift][field.key]}
                              disabled={!canEdit || saving}
                              onChange={(e) => updateWindowField(shift, field.key, e.target.value)}
                              className="field mt-1 w-full py-1.5 text-xs font-semibold text-foreground"
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div id="payroll-switches" className="space-y-4 rounded-2xl border border-border bg-muted/20 p-4 md:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                    {isSettingsManager ? <Banknote size={18} /> : <Lock size={18} />}
                  </span>
                  <div>
                    <h2 className="text-base font-extrabold text-foreground">
                      Payroll Pages &amp; Rules (Settings Manager Exclusive)
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {isSettingsManager
                        ? "Toggle payroll pages, Option A/B formula, unmarked-day policy, and zero-present CL rule. Changes sync immediately to Payroll & Teacher Slips."
                        : "Locked to Settings Manager role only. Other roles can view current active settings here."}
                    </p>
                  </div>
                </div>
                {isSettingsManager && (
                  <button
                    type="button"
                    className="btn-primary inline-flex items-center gap-2 text-xs"
                    disabled={savingPayroll || loading}
                    onClick={() => void savePayrollSection()}
                  >
                    {savingPayroll ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                    {savingPayroll ? "Saving Payroll..." : "Save Payroll Switches"}
                  </button>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                <ToggleSwitch
                  checked={config.modules.payroll}
                  disabled={!isSettingsManager || savingPayroll}
                  label="Admin Salary & Payroll Module"
                  description="Master switch for /admin/salary across the back office."
                  onToggle={() => toggle("modules", "payroll")}
                />
                <ToggleSwitch
                  checked={config.teacherTabs.salary}
                  disabled={!isSettingsManager || savingPayroll || !config.modules.payroll}
                  label="Teacher Portal Salary Slips Tab"
                  description="Show monthly salary breakdown in teacher web & mobile portals."
                  onToggle={() => toggle("teacherTabs", "salary")}
                />
                {PAYROLL_PAGE_SWITCHES.map((item) => (
                  <ToggleSwitch
                    key={String(item.key)}
                    checked={config.payrollPages[item.key]}
                    disabled={!isSettingsManager || savingPayroll || !config.modules.payroll}
                    label={item.label}
                    description={item.description}
                    onToggle={() => toggle("payrollPages", item.key)}
                  />
                ))}
              </div>

              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                <ToggleSwitch
                  checked={(salaryRules.payrollCalculationMode ?? "standard_monthly") === "standard_monthly"}
                  disabled={!isSettingsManager || savingPayroll}
                  label="Option A: Standard Monthly Formula"
                  description="ON = Base Salary − Deductions + Bonus (recommended). OFF = Elapsed Till-Date prorated pay."
                  onToggle={() =>
                    setSalaryRules((cur) => ({
                      ...cur,
                      payrollCalculationMode:
                        (cur.payrollCalculationMode ?? "standard_monthly") === "standard_monthly"
                          ? "elapsed_till_date"
                          : "standard_monthly"
                    }))
                  }
                />
                <ToggleSwitch
                  checked={salaryRules.deductOnlyMarkedAbsent !== false}
                  disabled={!isSettingsManager || savingPayroll}
                  label="Separate Unmarked Days from Absent"
                  description="ON = Only explicitly marked Absent (A) deducts salary; unmarked days do not reduce pay."
                  onToggle={() =>
                    setSalaryRules((cur) => ({
                      ...cur,
                      deductOnlyMarkedAbsent: cur.deductOnlyMarkedAbsent === false
                    }))
                  }
                />
                <ToggleSwitch
                  checked={salaryRules.blockPaidClWhenZeroPresent !== false}
                  disabled={!isSettingsManager || savingPayroll}
                  label="Block Paid CL When Present = 0"
                  description="ON by default: Approved CL converts to unpaid if staff worked 0 days this month."
                  onToggle={() =>
                    setSalaryRules((cur) => ({
                      ...cur,
                      blockPaidClWhenZeroPresent: cur.blockPaidClWhenZeroPresent === false
                    }))
                  }
                />
                <ToggleSwitch
                  checked={salaryRules.sandwichLeaveRule === true}
                  disabled={!isSettingsManager || savingPayroll}
                  label="Sandwich Leave Deduction Rule"
                  description="When ON, CL adjacent to marked absent working days counts as unpaid."
                  onToggle={() =>
                    setSalaryRules((cur) => ({
                      ...cur,
                      sandwichLeaveRule: !cur.sandwichLeaveRule
                    }))
                  }
                />
                <ToggleSwitch
                  checked={salaryRules.lateDeductionEnabled !== false}
                  disabled={!isSettingsManager || savingPayroll}
                  label="Late Check-In Salary Deduction"
                  description="When ON, every 3 late check-ins deduct 1 day at daily rate."
                  onToggle={() =>
                    setSalaryRules((cur) => ({
                      ...cur,
                      lateDeductionEnabled: cur.lateDeductionEnabled === false
                    }))
                  }
                />
              </div>
            </div>

            <div className="space-y-3">
              <h2 className="text-base font-extrabold text-foreground">ERP Modules (All On / Off)</h2>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {MODULE_SWITCHES.map((item) => (
                  <ToggleSwitch
                    key={String(item.key)}
                    checked={config.modules[item.key]}
                    disabled={!canEdit || saving}
                    label={item.label}
                    description={item.description}
                    onToggle={() => toggle("modules", item.key)}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <h2 className="text-base font-extrabold text-foreground">Parent Portal Tabs</h2>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {PARENT_TAB_SWITCHES.map((item) => (
                  <ToggleSwitch
                    key={String(item.key)}
                    checked={config.parentTabs[item.key]}
                    disabled={!canEdit || saving || !config.portals.parentPortal}
                    label={item.label}
                    description={item.description}
                    onToggle={() => toggle("parentTabs", item.key)}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <h2 className="text-base font-extrabold text-foreground">Teacher Portal Tabs</h2>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {TEACHER_TAB_SWITCHES.map((item) => (
                  <ToggleSwitch
                    key={String(item.key)}
                    checked={config.teacherTabs[item.key]}
                    disabled={!canEdit || saving || !config.portals.teacherPortal}
                    label={item.label}
                    description={item.description}
                    onToggle={() => toggle("teacherTabs", item.key)}
                  />
                ))}
              </div>
            </div>
          </>
        )}
      </section>
    </>
  );
}
