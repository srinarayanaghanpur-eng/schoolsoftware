import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createAttendanceDocumentId, managementHolidayMessage, processBiometricLog, toDateKey } from "@sri-narayana/shared";
import { adminDb } from "@/lib/firebaseAdmin";
import { removeUndefinedFields } from "@/lib/firestoreSanitize";
import { getAttendanceRecord, getHolidayByDate, getSchoolSettings, getTeacherByBiometricUserId } from "@/lib/firestoreServer";
import { checkRateLimit } from "@/lib/quota/rateLimiter";
import { sendSecurityAlert } from "@/lib/security/securityAlerts";

/**
 * Timing-safe device-secret check. Lives here (server-only) rather than in
 * the shared package because node:crypto cannot be bundled into the mobile
 * app. Secrets are hashed first so timingSafeEqual always sees equal lengths.
 */
function validateBiometricSecret(requestSecret: string | null, configuredSecret?: string): boolean {
  if (!configuredSecret || !requestSecret) return false;
  const requestHash = createHash("sha256").update(requestSecret).digest();
  const configuredHash = createHash("sha256").update(configuredSecret).digest();
  return timingSafeEqual(requestHash, configuredHash);
}

export async function POST(req: Request) {
  try {
    // Throttle BEFORE the secret check so a guessed/stolen x-biometric-secret
    // can't be brute-forced, and device floods can't write unbounded docs.
    // Generous window: devices share the school's NAT IP and batch punches.
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const limit = await checkRateLimit({ key: `biometric_log:${ip}`, maxRequests: 120, windowMinutes: 1 });
    if (!limit.allowed) {
      return NextResponse.json({ ok: false, error: "Too many requests" }, { status: 429 });
    }

    const settings = await getSchoolSettings();
    const requestSecret = req.headers.get("x-biometric-secret");
    if (!validateBiometricSecret(requestSecret, settings.biometricApiSecret)) {
      await sendSecurityAlert({
        event: "security.biometric_secret_rejected",
        severity: "high",
        actorId: "biometric-device",
        actorName: "Biometric Device",
        actorRole: "unauthenticated",
        ipAddress: ip,
        req,
        summary: "Biometric webhook rejected due to an invalid API secret."
      });
      return NextResponse.json({ ok: false, error: "Invalid biometric API secret" }, { status: 401 });
    }

    const payload = await req.json();
    const teacher = await getTeacherByBiometricUserId(payload.biometricUserId);

    // Management-declared holiday: keep the raw device log for history but do
    // not create attendance — the day is not a working day.
    if (payload.timestamp) {
      const holidayToday = await getHolidayByDate(toDateKey(payload.timestamp, settings.timezone));
      if (holidayToday?.type === "management_declared") {
        const rawLogRef = await adminDb().collection("biometric_logs").add(removeUndefinedFields({
          ...payload,
          processed: false,
          errorMessage: managementHolidayMessage(holidayToday),
          createdAt: new Date().toISOString()
        }));
        return NextResponse.json({
          ok: false,
          biometricLogId: rawLogRef.id,
          error: managementHolidayMessage(holidayToday)
        });
      }
    }

    const existingAttendance =
      teacher && payload.timestamp
        ? await getAttendanceRecord(createAttendanceDocumentId(teacher.id, toDateKey(payload.timestamp, settings.timezone)))
        : undefined;

    const result = processBiometricLog({
      payload,
      teachers: teacher ? [teacher] : [],
      existingAttendance,
      settings
    });

    const db = adminDb();
    const rawLogRef = await db.collection("biometric_logs").add(removeUndefinedFields(result.rawLog));

    if (result.attendance && result.attendanceDocumentId) {
      await db.collection("attendance").doc(result.attendanceDocumentId).set(removeUndefinedFields(result.attendance), { merge: true });
      await db.collection("attendance_logs").add(removeUndefinedFields({
        teacherId: result.attendance.teacherId,
        date: result.attendance.date,
        timestamp: payload.timestamp,
        source: "biometric",
        eventType: payload.eventType,
        deviceInfo: payload.deviceId,
        rawData: payload,
        createdAt: result.rawLog.createdAt
      }));
    }

    return NextResponse.json({
      ok: result.rawLog.processed,
      biometricLogId: rawLogRef.id,
      attendanceDocumentId: result.attendanceDocumentId,
      error: result.rawLog.errorMessage
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to process biometric log";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
