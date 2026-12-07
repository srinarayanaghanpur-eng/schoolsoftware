import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { normalizeAttendanceWindows } from "@sri-narayana/shared";
import { adminDb, verifyBearerToken } from "@/lib/firebaseAdmin";
import { errorMessage, json, requirePermission, resolveRole } from "@/lib/apiUtils";
import { normalizePortalConfig } from "@/lib/portalConfig";
import { getPortalConfigServer, setPortalConfigServerCache } from "@/lib/portalConfigServer";
import { getFaceAttendanceSettings } from "@/lib/faceAttendance";
import { getSchoolSettings, invalidateSchoolSettingsCache } from "@/lib/firestoreServer";
import { getSchoolId } from "@/lib/schoolScope";

export const dynamic = "force-dynamic";

const COLLECTION = "settings";
const DOC_ID = "portals";

const boolMapSchema = z.record(z.boolean()).optional();
const clockSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "Invalid time format (HH:MM)");
const windowSlotSchema = z.object({
  checkInStart: clockSchema,
  checkInEnd: clockSchema,
  lateAfter: clockSchema,
  checkOutStart: clockSchema,
  checkOutEnd: clockSchema
});
const attendanceWindowsSchema = z
  .object({
    full_time: windowSlotSchema,
    part_time_morning: windowSlotSchema,
    part_time_afternoon: windowSlotSchema
  })
  .optional();

const portalConfigSchema = z.object({
  portals: boolMapSchema,
  parentTabs: boolMapSchema,
  teacherTabs: boolMapSchema,
  modules: boolMapSchema,
  attendanceSources: boolMapSchema,
  payrollPages: boolMapSchema,
  attendanceWindows: attendanceWindowsSchema
});

export async function GET(req: Request) {
  const token = await verifyBearerToken(req);
  if (!token) {
    return json({ ok: false, error: "Authentication required" }, { status: 401 });
  }
  const role = await resolveRole(token);
  if (!role) {
    return json({ ok: false, error: "Access denied" }, { status: 403 });
  }

  try {
    const [config, faceSettings, schoolSettings] = await Promise.all([
      getPortalConfigServer(),
      getFaceAttendanceSettings(),
      getSchoolSettings()
    ]);
    // Single source of truth: mirror school.faceAttendance.enabled, requireGeofence, requireTimeWindow.
    const syncedConfig = normalizePortalConfig({
      ...config,
      attendanceSources: {
        ...config.attendanceSources,
        faceAttendance: faceSettings.enabled,
        requireGeofence: schoolSettings.requireGeofence === true,
        requireTimeWindow: schoolSettings.requireTimeWindow !== false
      }
    });
    return json({
      ok: true,
      config: syncedConfig,
      attendanceWindows: normalizeAttendanceWindows(schoolSettings.attendanceWindows)
    });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Unable to load portal settings") }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  const auth = await requirePermission(req, "settings.edit");
  if (!auth) {
    return json({ ok: false, error: "Access denied" }, { status: 403 });
  }

  try {
    const [parsed, existingConfig, actorRole, schoolSettings] = await Promise.all([
      portalConfigSchema.parseAsync(await req.json()),
      getPortalConfigServer(),
      resolveRole(auth),
      getSchoolSettings()
    ]);
    const requested = normalizePortalConfig(parsed);
    const isSettingsManager = actorRole === "settings_manager";

    // Payroll module & page toggles are exclusive to Settings Manager.
    const nextConfig = normalizePortalConfig({
      ...requested,
      teacherTabs: {
        ...requested.teacherTabs,
        salary: isSettingsManager ? requested.teacherTabs.salary : existingConfig.teacherTabs.salary
      },
      modules: {
        ...requested.modules,
        payroll: isSettingsManager ? requested.modules.payroll : existingConfig.modules.payroll
      },
      payrollPages: isSettingsManager ? requested.payrollPages : existingConfig.payrollPages
    });

    const nextAttendanceWindows = parsed.attendanceWindows
      ? normalizeAttendanceWindows(parsed.attendanceWindows)
      : normalizeAttendanceWindows(schoolSettings.attendanceWindows);

    const db = adminDb();
    const faceSettings = await getFaceAttendanceSettings();
    const nextFaceEnabled = nextConfig.attendanceSources.faceAttendance;

    await Promise.all([
      db
        .collection(COLLECTION)
        .doc(DOC_ID)
        .set(
          {
            ...nextConfig,
            schoolId: getSchoolId(auth),
            updatedBy: auth.uid,
            updatedByName: String(auth.name || auth.email || ""),
            updatedAt: FieldValue.serverTimestamp()
          },
          { merge: true }
        ),
      // Keep school attendance switches & time windows synchronized as one source of truth.
      db
        .collection(COLLECTION)
        .doc("school")
        .set(
          {
            requireGeofence: nextConfig.attendanceSources.requireGeofence,
            requireTimeWindow: nextConfig.attendanceSources.requireTimeWindow,
            attendanceWindows: nextAttendanceWindows,
            faceAttendance: {
              ...faceSettings,
              enabled: nextFaceEnabled
            }
          },
          { merge: true }
        )
    ]);
    invalidateSchoolSettingsCache();
    setPortalConfigServerCache(nextConfig);
    return json({ ok: true, config: nextConfig, attendanceWindows: nextAttendanceWindows });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Unable to save portal settings") }, { status: 400 });
  }
}
