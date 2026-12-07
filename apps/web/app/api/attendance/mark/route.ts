import { NextResponse } from "next/server";
import {
  ATTENDANCE_BYPASS_GPS_AND_TIME,
  createAttendanceDocumentId,
  getDistanceFromCampus,
  isWithinCheckInWindow,
  isWithinCheckOutWindow,
  mergeAttendanceEvent,
  mobileAttendancePayloadSchema,
  nowIso,
  toDateKey
} from "@sri-narayana/shared";
import { FieldValue } from "firebase-admin/firestore";
import { managementHolidayMessage } from "@sri-narayana/shared";
import { adminDb, verifyBearerToken } from "@/lib/firebaseAdmin";
import { enforceBodyLimit, resolveRole } from "@/lib/apiUtils";
import { checkRateLimit } from "@/lib/quota/rateLimiter";
import { validateCapturedAt } from "./capturedAt";
import { shouldFlagAccuracy, shouldRejectMockLocation } from "./risk";
import { removeUndefinedFields } from "@/lib/firestoreSanitize";
import { getAttendanceRecord, getHolidayByDate, getSchoolSettings, getTeacherById } from "@/lib/firestoreServer";
import { getSchoolId } from "@/lib/schoolScope";

function getEffectiveGpsSettings(
  teacher: NonNullable<Awaited<ReturnType<typeof getTeacherById>>>,
  settings: Awaited<ReturnType<typeof getSchoolSettings>>
) {
  return {
    gpsRequired:
      !ATTENDANCE_BYPASS_GPS_AND_TIME &&
      settings.requireGeofence === true &&
      teacher.gpsEnabled !== false,
    settings: {
      ...settings,
      campusLatitude: teacher.gpsLatitude ?? settings.campusLatitude,
      campusLongitude: teacher.gpsLongitude ?? settings.campusLongitude,
      geofenceRadiusMeters: teacher.gpsRadiusMeters ?? settings.geofenceRadiusMeters
    }
  };
}

async function getActiveAcademicYearId() {
  const snapshot = await adminDb()
    .collection("academic_years")
    .where("isActive", "==", true)
    .limit(1)
    .get()
    .catch(() => null);

  return snapshot?.docs[0]?.id ?? "";
}

export async function POST(req: Request) {
  try {
    const decodedToken = await verifyBearerToken(req);
    if (!decodedToken) {
      return NextResponse.json({ ok: false, error: "Authentication required" }, { status: 401 });
    }

    const bodyLimit = enforceBodyLimit(req, 8192);
    if (bodyLimit) return bodyLimit;

    const payload = mobileAttendancePayloadSchema.parse(await req.json());
    const teacher = await getTeacherById(payload.teacherId);
    if (!teacher || teacher.status !== "active") {
      return NextResponse.json({ ok: false, error: "Active teacher profile not found" }, { status: 404 });
    }

    // Use DB-resolved role (not stale token claim) so demotions apply within ~60s.
    const role = await resolveRole(decodedToken);
    const isAdmin = role === "super_admin" || role === "admin";
    if (!isAdmin && teacher.uid !== decodedToken.uid) {
      return NextResponse.json({ ok: false, error: "You can only mark your own attendance" }, { status: 403 });
    }

    // Device-ingest endpoint: throttle GPS-spam/retries per account.
    const markLimit = await checkRateLimit({
      key: `attendance-mark:${decodedToken.uid}`,
      maxRequests: 30,
      windowMinutes: 1
    });
    if (!markLimit.allowed) {
      return NextResponse.json({ ok: false, error: "Too many requests" }, { status: 429 });
    }

    // Offline-sync path: accept the client's captured moment only inside a
    // tight window around server time, then run every time-based check
    // (holiday date, windows, doc id) against it — never against sync time.
    const capturedCheck = validateCapturedAt(payload.capturedAt, Date.now());
    if (!capturedCheck.ok) {
      return NextResponse.json({ ok: false, error: capturedCheck.error }, { status: 400 });
    }
    const effectiveTimestamp = payload.capturedAt ?? payload.timestamp;
    const offlineSync = Boolean(payload.capturedAt);

    // A selfie path must live in the caller's own Storage namespace; never
    // trust a client-supplied path that points at another teacher.
    if (
      payload.selfieStoragePath &&
      !payload.selfieStoragePath.startsWith(`attendance-selfies/${payload.teacherId}/`)
    ) {
      return NextResponse.json(
        { ok: false, error: "Selfie path does not belong to this teacher" },
        { status: 403 }
      );
    }

    // Device-reported mock location: non-admin marks are rejected and surfaced
    // to admins. Admins keep the ability to submit test records.
    if (shouldRejectMockLocation(isAdmin, payload.isMockLocation)) {
      await adminDb()
        .collection("admin_notifications")
        .add({
          type: "mock_location_attendance",
          title: "Mock location blocked",
          message: `A ${payload.eventType} attempt from teacher ${payload.teacherId} used a mock location and was rejected.`,
          relatedCollection: "attendance_logs",
          teacherId: payload.teacherId,
          eventType: payload.eventType,
          status: "open",
          createdAt: nowIso()
        })
        .catch(() => {});
      return NextResponse.json(
        { ok: false, error: "Mock location detected. Attendance was not recorded." },
        { status: 403 }
      );
    }

    const schoolSettings = await getSchoolSettings();

    // ===== Management-declared holiday: no check-in or check-out required =====
    const attendanceDate = toDateKey(effectiveTimestamp, schoolSettings.timezone);
    const holidayToday = await getHolidayByDate(attendanceDate);
    if (!isAdmin && holidayToday?.type === "management_declared") {
      return NextResponse.json(
        { ok: false, error: managementHolidayMessage(holidayToday), holiday: holidayToday },
        { status: 403 }
      );
    }

    const { gpsRequired, settings } = getEffectiveGpsSettings(teacher, schoolSettings);
    const hasGps = typeof payload.latitude === "number" && typeof payload.longitude === "number";
    const gps = hasGps
      ? {
          latitude: payload.latitude as number,
          longitude: payload.longitude as number,
          accuracyMeters: payload.accuracyMeters
        }
      : undefined;

    const employmentType = teacher.employmentType ?? "full_time";

    // Server-side geofence: the mobile/web client check is only a fast-fail UX
    // guard. Without this, location is advisory and can be omitted entirely.
    let distanceFromCampus = 0;
    if (gpsRequired) {
      if (!gps) {
        return NextResponse.json(
          { ok: false, error: "Location is required to mark attendance." },
          { status: 400 }
        );
      }
      distanceFromCampus = getDistanceFromCampus(gps, settings);
      if (distanceFromCampus > settings.geofenceRadiusMeters) {
        return NextResponse.json(
          {
            ok: false,
            error: `You are ${distanceFromCampus} m from campus. Attendance can only be marked within ${settings.geofenceRadiusMeters} m.`
          },
          { status: 403 }
        );
      }
    }

    // Server-side time windows (previously enforced only in the web UI).
    if (!ATTENDANCE_BYPASS_GPS_AND_TIME) {
      const inWindow =
        payload.eventType === "checkin"
          ? isWithinCheckInWindow(effectiveTimestamp, settings, employmentType)
          : isWithinCheckOutWindow(effectiveTimestamp, settings, employmentType);
      if (!inWindow) {
        return NextResponse.json(
          {
            ok: false,
            error:
              payload.eventType === "checkin"
                ? "Check-in is not open right now. Please mark attendance during the check-in window."
                : "Check-out is not open right now. Please mark attendance during the check-out window."
          },
          { status: 403 }
        );
      }
    }

    // Low accuracy is a review signal, not a rejection: venue Wi-Fi and
    // indoor fixes can legitimately exceed 100 m.
    const accuracyFlagged = shouldFlagAccuracy(payload.accuracyMeters);

    const date = toDateKey(effectiveTimestamp, settings.timezone);
    const attendanceDocumentId = createAttendanceDocumentId(payload.teacherId, date);
    const db = adminDb();
    const idemKey =
      typeof payload.clientRequestId === "string" && /^[\w-]{8,100}$/.test(payload.clientRequestId)
        ? payload.clientRequestId
        : null;
    const idemRef = idemKey ? db.collection("attendance_idempotency").doc(idemKey) : null;

    // Fast-fail idempotent check; the transaction below also checks idemRef
    // atomically so concurrent retries cannot double-deduct CL balance.
    if (idemRef) {
      const idemEarly = await idemRef.get().catch(() => null);
      if (idemEarly?.exists) {
        const current = await getAttendanceRecord(attendanceDocumentId);
        return NextResponse.json({ ok: true, attendance: current, gpsRequired, deduped: true });
      }
    } else if (payload.clientRequestId) {
      const dupeSnap = await db.collection("attendance_logs")
        .where("clientRequestId", "==", payload.clientRequestId)
        .limit(1)
        .get()
        .catch(() => null);
      if (dupeSnap && !dupeSnap.empty) {
        const current = await getAttendanceRecord(attendanceDocumentId);
        return NextResponse.json({ ok: true, attendance: current, gpsRequired, deduped: true });
      }
    }

    const attendanceRef = db.collection("attendance").doc(attendanceDocumentId);
    const teacherRef = db.collection("teachers").doc(payload.teacherId);
    const schoolId = getSchoolId(decodedToken);
    const academicYearId = await getActiveAcademicYearId();

    let attendance: ReturnType<typeof mergeAttendanceEvent> | undefined;
    let dedupedInTxn = false;
    let conflictError: { status: number; message: string } | null = null;

    // Transactional idempotency + strict once-per-day checkin/checkout guard +
    // single-count CL balance update so duplicate taps never corrupt attendance or CL.
    await db.runTransaction(async (transaction) => {
      const [teacherSnap, attendanceSnap, idemSnap] = await Promise.all([
        transaction.get(teacherRef),
        transaction.get(attendanceRef),
        idemRef ? transaction.get(idemRef) : Promise.resolve(null)
      ]);

      if (idemSnap?.exists) {
        dedupedInTxn = true;
        attendance = attendanceSnap.exists ? (attendanceSnap.data() as ReturnType<typeof mergeAttendanceEvent>) : undefined;
        return;
      }

      const existing = attendanceSnap.exists ? (attendanceSnap.data() as Parameters<typeof mergeAttendanceEvent>[0]) : undefined;
      if (payload.eventType === "checkin" && existing?.checkInTime) {
        attendance = existing as ReturnType<typeof mergeAttendanceEvent>;
        conflictError = { status: 409, message: "Already checked in today. Duplicate check-in is not allowed." };
        return;
      }
      if (payload.eventType === "checkout") {
        if (!existing?.checkInTime) {
          attendance = existing as ReturnType<typeof mergeAttendanceEvent> | undefined;
          conflictError = { status: 400, message: "Please check in first before checking out." };
          return;
        }
        if (existing?.checkOutTime) {
          attendance = existing as ReturnType<typeof mergeAttendanceEvent>;
          conflictError = { status: 409, message: "Already checked out today. Duplicate check-out is not allowed." };
          return;
        }
      }

      attendance = mergeAttendanceEvent(
        existing,
        {
          teacherId: payload.teacherId,
          timestamp: effectiveTimestamp,
          source: "mobile",
          eventType: payload.eventType,
          gps,
          distanceFromCampus,
          deviceInfo: payload.deviceInfo
        },
        settings,
        employmentType
      );

      const attendancePayload = removeUndefinedFields({
        ...attendance,
        schoolId,
        academicYearId,
        // Offline-sync provenance for admin review (live marks omit these).
        capturedAt: payload.capturedAt,
        syncedAt: offlineSync ? nowIso() : undefined,
        syncedLate: offlineSync ? true : undefined,
        // Anti-fraud review signals (flag, never block).
        accuracyFlagged: accuracyFlagged || undefined,
        selfieStoragePath: payload.selfieStoragePath,
        isMockLocation: payload.isMockLocation
      });

      const latest = teacherSnap.data() ?? {};

      transaction.set(attendanceRef, attendancePayload, { merge: true });
      if (idemRef) {
        transaction.set(idemRef, {
          teacherId: payload.teacherId,
          date,
          eventType: payload.eventType,
          attendanceDocumentId,
          createdAt: nowIso()
        });
      }

      const clUpdate: Record<string, unknown> = { updatedAt: nowIso() };
      const newlyLateOnCheckin = payload.eventType === "checkin" && !existing?.isLate && attendance.isLate;
      const newlyShortHoursOnCheckout =
        payload.eventType === "checkout" &&
        existing?.status !== "short_hours" &&
        attendance.status === "short_hours" &&
        !existing?.isLate;

      if (newlyLateOnCheckin || newlyShortHoursOnCheckout) {
        const newLateCount = (latest.lateEntriesThisMonth ?? 0) + 1;
        clUpdate.lateEntriesThisMonth = newLateCount;
        // Every 3 lates = 1 CL deducted
        if (newLateCount % 3 === 0) {
          clUpdate.casualLeaveBalance = Math.max(0, (latest.casualLeaveBalance ?? 3) - 1);
        }
      } else if (attendance.status === "absent" && existing?.status !== "absent") {
        clUpdate.absentDaysThisMonth = (latest.absentDaysThisMonth ?? 0) + 1;
        clUpdate.casualLeaveBalance = Math.max(0, (latest.casualLeaveBalance ?? 3) - 1);
        clUpdate.casualLeaveUsedThisMonth = (latest.casualLeaveUsedThisMonth ?? 0) + 1;
      } else if (["present", "checked_in", "half_day"].includes(attendance.status)) {
        if (latest.lateEntriesThisMonth === undefined) clUpdate.lateEntriesThisMonth = 0;
        if (latest.absentDaysThisMonth === undefined) clUpdate.absentDaysThisMonth = 0;
        if (latest.casualLeaveUsedThisMonth === undefined) clUpdate.casualLeaveUsedThisMonth = 0;
        if (latest.casualLeaveBalance === undefined) clUpdate.casualLeaveBalance = 3;
      }

      transaction.set(teacherRef, clUpdate, { merge: true });
    });

    if (dedupedInTxn) {
      return NextResponse.json({ ok: true, attendance, gpsRequired, deduped: true });
    }
    if (conflictError !== null) {
      const err = conflictError as { status: number; message: string };
      return NextResponse.json(
        { ok: false, error: err.message, duplicate: err.status === 409, attendance },
        { status: err.status }
      );
    }

    // Best-effort attendance log outside the transaction (no critical data)
    await db.collection("attendance_logs").add(removeUndefinedFields({
      teacherId: payload.teacherId,
      date,
      timestamp: effectiveTimestamp,
      source: "mobile",
      eventType: payload.eventType,
      clientRequestId: payload.clientRequestId,
      capturedAt: payload.capturedAt,
      syncedLate: offlineSync ? true : undefined,
      schoolId,
      academicYearId,
      latitude: payload.latitude,
      longitude: payload.longitude,
      accuracyMeters: payload.accuracyMeters,
      accuracyFlagged: accuracyFlagged || undefined,
      isMockLocation: payload.isMockLocation,
      selfieStoragePath: payload.selfieStoragePath,
      distanceFromCampus,
      gpsRequired,
      deviceInfo: payload.deviceInfo,
      rawData: payload,
      createdAt: nowIso()
    })).catch(() => {});

    return NextResponse.json({ ok: true, attendance, gpsRequired });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to mark attendance";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
