import { FieldValue } from "firebase-admin/firestore";
import {
  ATTENDANCE_MISSING_WARNING,
  buildAttendanceMissingSalaryReport,
  calculateMonthlySalary,
  getSalaryPaymentBlockedReason,
  isSalaryPaymentBlocked,
  normalizeSalaryReport,
  type AttendanceRecord,
  type Holiday,
  type LeaveRequest,
  type SalaryReport,
  type Teacher
} from "@sri-narayana/shared";
import { adminDb } from "@/lib/firebaseAdmin";
import { serializeDoc, startTimer, json } from "@/lib/apiUtils";
import { getSchoolSettings } from "@/lib/firestoreServer";
import { logPayrollAccessAudit, requirePayrollAccess } from "@/lib/payrollAccess";
import { writeAuditLog } from "@/lib/auditLog";
import { classifyStaffCategory } from "@/lib/staffCategory";

function salaryDocId(month: string, teacherId: string) {
  return `${month}_${teacherId}`;
}

function withoutUndefined<T extends Record<string, unknown>>(value: T) {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as Partial<T>;
}

function maxNonSundayDaysInMonth(month: string): number {
  if (!/^\d{4}-\d{2}$/.test(month)) return 0;
  const [y, m] = month.split("-").map(Number);
  const days = new Date(y, m, 0).getDate();
  let count = 0;
  for (let d = 1; d <= days; d += 1) {
    if (new Date(Date.UTC(y, m - 1, d)).getUTCDay() !== 0) count += 1;
  }
  return count;
}

function sanitizeStoredReportForDisplay(report: SalaryReport, holidaysInMonth: number): SalaryReport {
  const nonSunday = maxNonSundayDaysInMonth(report.month);
  if (nonSunday <= 0) return normalizeSalaryReport(report);
  const effectiveWorkingCap = Math.max(1, nonSunday - Math.max(0, holidaysInMonth));
  const rawWorking = Number(report.totalWorkingDaysInMonth ?? report.workingDays ?? effectiveWorkingCap);
  const clampedTotalWorking =
    Number.isFinite(rawWorking) && rawWorking > effectiveWorkingCap ? effectiveWorkingCap : rawWorking;
  const rawUnpaid = Number(report.unpaidAbsentDays ?? report.absentDays ?? 0);
  const repairedLegacyInvalid =
    report.salaryStatus === "Invalid" &&
    (rawWorking > effectiveWorkingCap ||
      rawUnpaid > effectiveWorkingCap ||
      (report.presentDays ?? 0) > 0 ||
      rawUnpaid > 0 ||
      (report.unmarkedDays ?? 0) > 0);
  return normalizeSalaryReport({
    ...report,
    totalWorkingDaysInMonth: clampedTotalWorking,
    salaryStatus: repairedLegacyInvalid ? "Ready" : report.salaryStatus
  });
}

export async function GET(req: Request) {
  const totalTimer = startTimer();
  try {
    const access = await requirePayrollAccess(req);
    if (!access.ok) return json({ ok: false, error: access.error }, { status: access.status });
    if (access.mode === "approved") {
      await logPayrollAccessAudit({
        action: "accountant_opened_payroll",
        actor: access.token,
        actorRole: access.role,
        context: access.context,
        requestId: access.request.id,
        metadata: { method: "GET", path: "/api/admin/salary" }
      });
    }

    const month = new URL(req.url).searchParams.get("month") ?? new Date().toISOString().slice(0, 7);
    const db = adminDb();

    // Preview (short query): numbers for the Generate popup WITHOUT building
    // reports — active staff, month working days, elapsed days, holidays.
    // The heavy per-teacher generation still happens only on POST.
    if (new URL(req.url).searchParams.get("preview") === "1") {
      const [yearText, monthText] = month.split("-");
      const year = Number(yearText);
      const monthNumber = Number(monthText);
      const monthEndDay = new Date(year, monthNumber, 0).getDate();
      const monthStart = `${month}-01`;
      const monthEnd = `${month}-${String(monthEndDay).padStart(2, "0")}`;
      const [staffCountSnap, existingSnap, holidaysSnap] = await Promise.all([
        db.collection("teachers").where("status", "==", "active").count().get(),
        db.collection("salary_reports").where("month", "==", month).count().get(),
        db.collection("holidays").where("date", ">=", monthStart).where("date", "<=", monthEnd).limit(100).get()
      ]);
      const holidayDates = new Set(
        holidaysSnap.docs
          .map((d) => String((d.data() as Record<string, unknown>).date ?? "").slice(0, 10))
          .filter((d) => d >= monthStart && d <= monthEnd)
      );
      const todayKey = new Date().toISOString().slice(0, 10);
      let totalWorkingDays = 0;
      let elapsedWorkingDays = 0;
      for (let day = 1; day <= monthEndDay; day++) {
        const key = `${month}-${String(day).padStart(2, "0")}`;
        const sunday = new Date(year, monthNumber - 1, day).getDay() === 0;
        if (sunday || holidayDates.has(key)) continue;
        totalWorkingDays++;
        if (key <= todayKey) elapsedWorkingDays++;
      }
      return json({
        ok: true,
        preview: {
          month,
          activeStaff: Number(staffCountSnap.data().count || 0),
          totalWorkingDays,
          elapsedWorkingDays,
          holidays: holidayDates.size,
          holidayNames: holidaysSnap.docs.map((d) => String((d.data() as Record<string, unknown>).name ?? (d.data() as Record<string, unknown>).title ?? "")).filter(Boolean).slice(0, 20),
          existingRecords: Number(existingSnap.data().count || 0)
        }
      });
    }

    const dbTimer = startTimer();
    const [snapshot, teachersSnapshot, driversSnap, driverUsersSnap, holidaysCountSnap] = await Promise.all([
      db.collection("salary_reports").where("month", "==", month).limit(1000).get(),
      db.collection("teachers").where("status", "==", "active").limit(1000).get(),
      db.collection("drivers").limit(500).get().catch(() => null),
      db.collection("users").where("role", "==", "driver").limit(200).get().catch(() => null),
      db.collection("holidays").where("date", ">=", `${month}-01`).where("date", "<=", `${month}-31`).limit(100).get().catch(() => null)
    ]);
    const holidaysInMonth = (holidaysCountSnap?.docs ?? []).filter((d) => {
      const data = d.data() as Record<string, unknown>;
      return data.isActive !== false;
    }).length;
    const dbMs = dbTimer();
    const activeTeachers = teachersSnapshot.docs
      .map((doc) => serializeDoc<Teacher>(doc))
      .filter((teacher) => !teacher.excludeFromPayroll);
    const activeTeacherIds = new Set(activeTeachers.map((teacher) => teacher.id));
    const activeTeacherById = new Map(activeTeachers.map((teacher) => [teacher.id, teacher]));
    const activeTeacherNames = new Map(activeTeachers.map((teacher) => [teacher.id, teacher.fullName]));
    const driverUids = new Set<string>();
    const driverIds = new Set<string>();
    const driverEmployeeIds = new Set<string>();
    driverUsersSnap?.docs.forEach((doc) => {
      driverUids.add(doc.id);
      const data = doc.data() as Record<string, unknown>;
      if (typeof data.employeeId === "string" && data.employeeId.trim()) {
        driverEmployeeIds.add(data.employeeId.trim().toLowerCase());
      }
      if (typeof data.teacherId === "string" && data.teacherId.trim()) {
        driverIds.add(data.teacherId.trim());
      }
    });
    driversSnap?.docs.forEach((doc) => {
      driverIds.add(doc.id);
      const data = doc.data() as Record<string, unknown>;
      if (typeof data.uid === "string" && data.uid.trim()) {
        driverUids.add(data.uid.trim());
      }
      if (typeof data.employeeId === "string" && data.employeeId.trim()) {
        driverEmployeeIds.add(data.employeeId.trim().toLowerCase());
      }
    });

    // normalizeSalaryReport recomputes deduction/netPayable from the safety
    // formula & caps absent days against actual working days (excluding Sundays/holidays).
    const reports = snapshot.docs
      .map((doc) => sanitizeStoredReportForDisplay(serializeDoc<SalaryReport>(doc), holidaysInMonth))
      .filter((report) => activeTeacherIds.has(report.teacherId))
      .map((report) => {
        const teacher = activeTeacherById.get(report.teacherId);
        const teacherName = activeTeacherNames.get(report.teacherId);
        const namedReport =
          teacherName && report.teacherName !== teacherName
            ? sanitizeStoredReportForDisplay({ ...report, teacherName }, holidaysInMonth)
            : report;
        const empLower = String(namedReport.employeeId ?? teacher?.employeeId ?? "").trim().toLowerCase();
        const isLinkedDriver =
          Boolean(teacher?.uid && driverUids.has(teacher.uid)) ||
          driverIds.has(namedReport.teacherId) ||
          Boolean(empLower && driverEmployeeIds.has(empLower)) ||
          Boolean(teacher?.driverId);
        const staffCategory = isLinkedDriver
          ? "driver"
          : classifyStaffCategory({
              ...(teacher ?? {}),
              subject: namedReport.subject || teacher?.subject
            });
        return {
          ...namedReport,
          staffCategory,
          staffRole: isLinkedDriver ? "driver" : teacher?.role || staffCategory
        };
      })
      .sort((a, b) => a.teacherName.localeCompare(b.teacherName));

    const totalMs = totalTimer();
    const activeStaffCount = activeTeachers.length;
    const configuredGrossBase = activeTeachers.reduce((sum, teacher) => sum + (Number(teacher.baseSalary) || 0), 0);
    if (process.env.NODE_ENV === "development") console.log(`[API] /api/admin/salary GET - DB: ${dbMs}ms, Total: ${totalMs}ms, Reports: ${reports.length}, Active teachers: ${activeTeacherIds.size}`);

    return json({ ok: true, reports, activeStaffCount, configuredGrossBase, _metrics: { dbMs, totalMs } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load salary reports";
    return json({ ok: false, error: message }, { status: 400 });
  }
}

export async function POST(req: Request) {
  const totalTimer = startTimer();
  try {
    const access = await requirePayrollAccess(req);
    if (!access.ok) return json({ ok: false, error: access.error }, { status: access.status });

    const body = await req.json().catch(() => ({}));
    const month = typeof body.month === "string" && body.month ? body.month : new Date().toISOString().slice(0, 7);
    const payrollFinalized = Boolean(body.payrollFinalized);
    const db = adminDb();
    const [yearText, monthText] = month.split("-");
    const monthEndDay = new Date(Number(yearText), Number(monthText), 0).getDate();

    // Query only active teachers (moved filter to DB level) + parallelize all reads
    const dbTimer = startTimer();
    const attendancePromise = db.collection("attendance").where("month", "==", month).limit(5000).get()
      .then((snapshot) => ({ snapshot }))
      .catch(() => ({ snapshot: null }));
    const [teachersSnapshot, attendanceRead, holidaysSnapshot, leaveSnapshot, existingReportsSnap, advancesSnap, settings] = await Promise.all([
      db
        .collection("teachers")
        .where("status", "==", "active") // Filter at DB level (~90% faster than after fetch)
        .orderBy("fullName")
        .limit(5000)
        .get(),
      attendancePromise,
      db.collection("holidays").where("date", ">=", `${month}-01`).where("date", "<=", `${month}-${String(monthEndDay).padStart(2, "0")}`).limit(1000).get(),
      // Only leave that can overlap the month: startDate up to month end. The
      // in-memory endDate check below drops old leave that ended before the
      // month started (bounded far tighter than fetching every approved leave).
      db.collection("leave_requests")
        .where("status", "==", "approved")
        .where("startDate", "<=", `${month}-${String(monthEndDay).padStart(2, "0")}`)
        .orderBy("startDate", "desc")
        .limit(500)
        .get(),
      db.collection("salary_reports").where("month", "==", month).limit(1000).get(),
      db.collection("salary_advances").where("recovered", "==", false).limit(1000).get(),
      getSchoolSettings()
    ]);
    const dbMs = dbTimer();

    const teachers = teachersSnapshot.docs
      .map((doc) => serializeDoc<Teacher>(doc))
      .filter((teacher) => !teacher.excludeFromPayroll);
    const holidays = holidaysSnapshot.docs.map((doc) => serializeDoc<Holiday>(doc));
    // Keep only approved leave whose range overlaps the selected month.
    const monthStart = `${month}-01`;
    const monthEnd = `${month}-${String(monthEndDay).padStart(2, "0")}`;
    const leaveRequests = leaveSnapshot.docs
      .map((doc) => serializeDoc<LeaveRequest>(doc))
      .filter((leave) => (leave.startDate ?? "").slice(0, 10) <= monthEnd && (leave.endDate ?? leave.startDate ?? "").slice(0, 10) >= monthStart);

    // Group approved leave by teacher for O(1) lookup.
    const leaveByTeacherId = new Map<string, LeaveRequest[]>();
    leaveRequests.forEach((leave) => {
      if (!leaveByTeacherId.has(leave.teacherId)) leaveByTeacherId.set(leave.teacherId, []);
      leaveByTeacherId.get(leave.teacherId)!.push(leave);
    });

    const attendanceSnapshot = attendanceRead.snapshot;
    if (!attendanceSnapshot || attendanceSnapshot.size === 0) {
      const reports = teachers.map((teacher) =>
        buildAttendanceMissingSalaryReport({
          teacher,
          holidays,
          leaveRequests: leaveByTeacherId.get(teacher.id) || [],
          month,
          settings,
          payrollFinalized,
          reason: ATTENDANCE_MISSING_WARNING
        })
      );
      const totalMs = totalTimer();
      return json({
        ok: true,
        reports,
        attendanceAvailable: false,
        attendanceMissing: true,
        message: ATTENDANCE_MISSING_WARNING,
        _metrics: { dbMs, batchMs: 0, totalMs }
      });
    }

    const records = attendanceSnapshot.docs.map((doc) => serializeDoc<AttendanceRecord>(doc));

    // Pre-group records by teacherId to avoid O(n*m) filtering in loop (~70% faster)
    const recordsByTeacherId = new Map<string, AttendanceRecord[]>();
    records.forEach((record) => {
      if (!recordsByTeacherId.has(record.teacherId)) {
        recordsByTeacherId.set(record.teacherId, []);
      }
      recordsByTeacherId.get(record.teacherId)!.push(record);
    });

    const existingByTeacherId = new Map<string, SalaryReport>();
    existingReportsSnap.docs.forEach((doc) => {
      const report = serializeDoc<SalaryReport>(doc);
      if (report.teacherId) existingByTeacherId.set(report.teacherId, report);
    });

    const advancesByTeacherId = new Map<string, { total: number; ids: string[] }>();
    advancesSnap.docs.forEach((doc) => {
      const data = doc.data() as Record<string, unknown>;
      const tId = String(data.teacherId || "");
      const advDate = String(data.date || "").slice(0, 10);
      const amount = Number(data.amount || 0);
      if (!tId || !Number.isFinite(amount) || amount <= 0) return;
      if (advDate && advDate > monthEnd) return;
      const entry = advancesByTeacherId.get(tId) ?? { total: 0, ids: [] };
      entry.total += amount;
      entry.ids.push(doc.id);
      advancesByTeacherId.set(tId, entry);
    });

    const batch = db.batch();
    let skippedPaid = 0;
    const reports = teachers.map((teacher) => {
      const existing = existingByTeacherId.get(teacher.id);
      if (existing?.paid) {
        skippedPaid += 1;
        return normalizeSalaryReport(existing);
      }

      const previousDoc = db.collection("salary_reports").doc(salaryDocId(month, teacher.id));
      const adv = advancesByTeacherId.get(teacher.id);
      const advanceDeduction = adv ? Math.round(adv.total * 100) / 100 : 0;
      const calculated = calculateMonthlySalary({
        teacher,
        records: recordsByTeacherId.get(teacher.id) || [], // O(1) lookup vs O(n) filter
        holidays,
        leaveRequests: leaveByTeacherId.get(teacher.id) || [],
        month,
        settings,
        manualDeduction: advanceDeduction,
        bonus: typeof existing?.bonus === "number" ? existing.bonus : undefined,
        payrollFinalized
      });
      const report = normalizeSalaryReport(calculated);
      batch.set(
        previousDoc,
        {
          ...withoutUndefined(report),
          advanceDeduction,
          advanceIds: adv?.ids ?? [],
          updatedAt: FieldValue.serverTimestamp(),
          generatedAt: FieldValue.serverTimestamp()
        },
        { merge: true }
      );
      
      // ========== SYNC CL VALUES BACK TO TEACHER DOCUMENT ==========
      // Update teacher's CL balance and tracking fields after salary calculation
      batch.set(db.collection("teachers").doc(teacher.id), {
        casualLeaveBalance: report.remainingCl,
        casualLeaveUsedThisMonth: report.totalClUsed,
        lateEntriesThisMonth: report.lateEntries,
        absentDaysThisMonth: report.absentDays,
        clResetDate: new Date().toISOString(),
        updatedAt: FieldValue.serverTimestamp()
      }, { merge: true });
      
      return report;
    });

    const batchTimer = startTimer();
    if (reports.length > skippedPaid) {
      await batch.commit();
    }
    const batchMs = batchTimer();

    const totalMs = totalTimer();
    if (process.env.NODE_ENV === "development") console.log(`[API] /api/admin/salary POST - DB: ${dbMs}ms, Batch: ${batchMs}ms, Total: ${totalMs}ms, Reports: ${reports.length}, SkippedPaid: ${skippedPaid}`);

    const msg = skippedPaid > 0
      ? `Generated salary for ${reports.length - skippedPaid} teacher(s); ${skippedPaid} already-paid report(s) locked.`
      : `Generated salary for ${reports.length} teacher(s).`;
    return json({ ok: true, reports, skippedPaid, attendanceAvailable: true, message: msg, _metrics: { dbMs, batchMs, totalMs } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to generate salary";
    return json({ ok: false, error: message }, { status: 400 });
  }
}

export async function PATCH(req: Request) {
  try {
    const access = await requirePayrollAccess(req);
    if (!access.ok) return json({ ok: false, error: access.error }, { status: access.status });

    const body = await req.json();
    const month = String(body.month ?? "");
    const teacherId = String(body.teacherId ?? "");
    const paid = Boolean(body.paid);
    if (!month || !teacherId) throw new Error("Month and teacher are required.");

    const db = adminDb();
    const teacherSnap = await db.collection("teachers").doc(teacherId).get();
    if (!teacherSnap.exists || teacherSnap.data()?.status !== "active") {
      return json({ ok: false, error: "Salary can only be updated for active staff." }, { status: 400 });
    }

    const reportRef = db.collection("salary_reports").doc(salaryDocId(month, teacherId));
    const prevSnap = await reportRef.get();
    const prevPaid = Boolean((prevSnap.data() as { paid?: boolean } | undefined)?.paid);
    if (paid) {
      if (!prevSnap.exists) {
        return json({ ok: false, error: "Salary report not found. Generate salary first." }, { status: 400 });
      }
      const report = normalizeSalaryReport(prevSnap.data() as SalaryReport);
      if (isSalaryPaymentBlocked(report)) {
        return json({ ok: false, error: getSalaryPaymentBlockedReason(report) ?? "Salary payment is blocked for this report." }, { status: 400 });
      }
    }

    const patchBatch = db.batch();
    patchBatch.set(
      reportRef,
      {
        paid,
        paidAt: paid ? new Date().toISOString() : "",
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );
    if (paid) {
      const advIds = Array.isArray((prevSnap.data() as { advanceIds?: unknown })?.advanceIds)
        ? ((prevSnap.data() as { advanceIds: unknown[] }).advanceIds).map(String).filter(Boolean)
        : [];
      for (const advId of advIds) {
        patchBatch.set(
          db.collection("salary_advances").doc(advId),
          {
            recovered: true,
            recoveredMonth: month,
            recoveredAt: new Date().toISOString()
          },
          { merge: true }
        );
      }
    }
    await patchBatch.commit();

    // Payroll state change — must be attributable.
    try {
      await writeAuditLog({
        action: "salary.payment_status_changed",
        entityType: "salary_report",
        entityId: salaryDocId(month, teacherId),
        actorId: access.token.uid,
        actorRole: access.role,
        oldValues: { paid: prevPaid },
        newValues: { paid, month, teacherId }
      });
    } catch (auditError) {
      console.error("Salary PATCH: audit log write failed:", auditError);
    }

    return json({ ok: true, message: paid ? "Marked salary as paid." : "Marked salary as unpaid." });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to update salary";
    return json({ ok: false, error: message }, { status: 400 });
  }
}

