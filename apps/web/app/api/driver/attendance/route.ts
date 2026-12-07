import { NextResponse } from "next/server";
import {
  createAttendanceDocumentId,
  managementHolidayMessage,
  mergeAttendanceEvent,
  nowIso,
  toDateKey
} from "@sri-narayana/shared";
import { adminDb } from "@/lib/firebaseAdmin";
import { errorMessage, json, requireDriver } from "@/lib/apiUtils";
import { loadDriverByUid, resolveDriverStaffDocId } from "@/lib/driverAdmin";
import { removeUndefinedFields } from "@/lib/firestoreSanitize";
import { getHolidayByDate, getSchoolSettings } from "@/lib/firestoreServer";
import { checkRateLimit } from "@/lib/quota/rateLimiter";
import { getSchoolId } from "@/lib/schoolScope";

export async function POST(req: Request) {
  const token = await requireDriver(req);
  if (!token) return json({ ok: false, error: "Driver access required" }, { status: 403 });

  const limit = await checkRateLimit({ key: `driver-attendance:${token.uid}`, maxRequests: 20, windowMinutes: 1 });
  if (!limit.allowed) return json({ ok: false, error: "Too many requests" }, { status: 429 });

  try {
    const driver = await loadDriverByUid(token.uid);
    if (!driver) return json({ ok: false, error: "Driver profile not found" }, { status: 404 });
    if ((driver.status ?? "active") !== "active") {
      return json({ ok: false, error: "Driver account is inactive" }, { status: 403 });
    }

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const settings = await getSchoolSettings();
    const timestamp = nowIso();
    const date = toDateKey(timestamp, settings.timezone);

    const holidayToday = await getHolidayByDate(date);
    if (holidayToday?.type === "management_declared") {
      return NextResponse.json(
        { ok: false, error: managementHolidayMessage(holidayToday), holiday: holidayToday },
        { status: 403 }
      );
    }

    const staffId = await resolveDriverStaffDocId(token.uid, driver.id, driver.employeeId);
    const attendanceDocumentId = createAttendanceDocumentId(staffId, date);
    const db = adminDb();
    const attendanceRef = db.collection("attendance").doc(attendanceDocumentId);
    const schoolId = getSchoolId(token);

    const gps =
      typeof body.latitude === "number" && typeof body.longitude === "number"
        ? {
            latitude: body.latitude,
            longitude: body.longitude,
            accuracyMeters: typeof body.accuracyMeters === "number" ? body.accuracyMeters : undefined
          }
        : undefined;

    let alreadyMarked = false;
    let checkInTime = timestamp;

    await db.runTransaction(async (transaction) => {
      const snap = await transaction.get(attendanceRef);
      const existing = snap.exists ? (snap.data() as Parameters<typeof mergeAttendanceEvent>[0]) : undefined;
      if (existing?.checkInTime) {
        alreadyMarked = true;
        checkInTime = existing.checkInTime;
        return;
      }
      const merged = mergeAttendanceEvent(
        existing,
        {
          teacherId: staffId,
          timestamp,
          source: "mobile",
          eventType: "checkin",
          gps,
          deviceInfo: typeof body.deviceInfo === "string" ? body.deviceInfo.slice(0, 120) : "driver-mobile"
        },
        settings,
        "full_time"
      );
      checkInTime = merged.checkInTime ?? timestamp;
      transaction.set(
        attendanceRef,
        removeUndefinedFields({
          ...merged,
          driverId: driver.id,
          schoolId
        }),
        { merge: true }
      );
    });

    if (alreadyMarked) {
      return json({ ok: true, alreadyMarked: true, checkInTime, attendanceDocumentId });
    }

    await db
      .collection("attendance_logs")
      .add(
        removeUndefinedFields({
          teacherId: staffId,
          driverId: driver.id,
          role: "driver",
          date,
          timestamp,
          source: "mobile",
          eventType: "checkin",
          schoolId,
          latitude: gps?.latitude,
          longitude: gps?.longitude,
          createdAt: timestamp
        })
      )
      .catch(() => {});

    return json({ ok: true, alreadyMarked: false, checkInTime, attendanceDocumentId });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Unable to save driver attendance") }, { status: 400 });
  }
}
