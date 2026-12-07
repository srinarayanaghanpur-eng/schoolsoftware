import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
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

const portalConfigSchema = z.object({
  portals: boolMapSchema,
  parentTabs: boolMapSchema,
  teacherTabs: boolMapSchema,
  modules: boolMapSchema,
  attendanceSources: boolMapSchema,
  payrollPages: boolMapSchema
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
    // Single source of truth: mirror school.faceAttendance.enabled and school.requireGeofence.
    const syncedConfig = normalizePortalConfig({
      ...config,
      attendanceSources: {
        ...config.attendanceSources,
        faceAttendance: faceSettings.enabled,
        requireGeofence: schoolSettings.requireGeofence === true
      }
    });
    return json({ ok: true, config: syncedConfig });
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
    const [parsed, existingConfig, actorRole] = await Promise.all([
      portalConfigSchema.parseAsync(await req.json()),
      getPortalConfigServer(),
      resolveRole(auth)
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
      // Keep school.faceAttendance.enabled and school.requireGeofence synchronized as one toggle source of truth.
      db
        .collection(COLLECTION)
        .doc("school")
        .set(
          {
            requireGeofence: nextConfig.attendanceSources.requireGeofence,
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
    return json({ ok: true, config: nextConfig });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Unable to save portal settings") }, { status: 400 });
  }
}
