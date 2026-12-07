import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { DEFAULT_SETTINGS, ROLES } from "@sri-narayana/shared";
import { adminDb } from "@/lib/firebaseAdmin";
import { enforceBodyLimit, json, requirePermission, resolveRole } from "@/lib/apiUtils";
import { writeAuditLog } from "@/lib/auditLog";
import { normalizeAutoBusTracking } from "@/lib/autoBusTracking";
import { invalidateSchoolSettingsCache } from "@/lib/firestoreServer";

export const dynamic = "force-dynamic";

const appLockSchema = z.object({
  enabled: z.boolean(),
  lockOnStartup: z.boolean(),
  timeoutMinutes: z.number().finite().min(0).max(240),
  allowDeviceFallback: z.boolean(),
  roles: z.array(z.enum(ROLES)).min(1, "Select at least one role for the app lock.")
});

const autoBusTrackingSchema = z.object({
  enabled: z.boolean(),
  morningStart: z.string().regex(/^\d{2}:\d{2}$/, "Invalid morning start (HH:MM)"),
  morningEnd: z.string().regex(/^\d{2}:\d{2}$/, "Invalid morning end (HH:MM)"),
  dropStart: z.string().regex(/^\d{2}:\d{2}$/, "Invalid drop start (HH:MM)"),
  dropEnd: z.string().regex(/^\d{2}:\d{2}$/, "Invalid drop end (HH:MM)"),
  minSpeedKmh: z.number().finite().min(5).max(60),
  idleStopMinutes: z.number().finite().min(5).max(60)
});

const schoolPatchSchema = z
  .object({
    schoolName: z.string().trim().min(1).max(200).optional(),
    campusLatitude: z.number().finite().min(-90).max(90).optional(),
    campusLongitude: z.number().finite().min(-180).max(180).optional(),
    geofenceRadiusMeters: z.number().finite().min(50).max(1000).optional(),
    schoolStartTime: z.string().regex(/^\d{2}:\d{2}$/, "Invalid start time format (HH:MM).").optional(),
    graceMinutes: z.number().finite().min(0).max(240).optional(),
    requireSelfie: z.boolean().optional(),
    timezone: z.string().trim().min(1).max(100).optional(),
    appLock: appLockSchema.optional(),
    autoBusTracking: autoBusTrackingSchema.optional()
  })
  .strict();

function pickPublicSchoolSettings(data: Record<string, unknown>) {
  return {
    schoolName: typeof data.schoolName === "string" ? data.schoolName : DEFAULT_SETTINGS.schoolName,
    campusLatitude: typeof data.campusLatitude === "number" ? data.campusLatitude : DEFAULT_SETTINGS.campusLatitude,
    campusLongitude: typeof data.campusLongitude === "number" ? data.campusLongitude : DEFAULT_SETTINGS.campusLongitude,
    geofenceRadiusMeters:
      typeof data.geofenceRadiusMeters === "number" ? data.geofenceRadiusMeters : DEFAULT_SETTINGS.geofenceRadiusMeters,
    schoolStartTime: typeof data.schoolStartTime === "string" ? data.schoolStartTime : DEFAULT_SETTINGS.schoolStartTime,
    graceMinutes: typeof data.graceMinutes === "number" ? data.graceMinutes : DEFAULT_SETTINGS.graceMinutes,
    requireSelfie: data.requireSelfie === true,
    timezone: typeof data.timezone === "string" ? data.timezone : DEFAULT_SETTINGS.timezone,
    appLock: data.appLock && typeof data.appLock === "object" ? data.appLock : DEFAULT_SETTINGS.appLock,
    autoBusTracking: normalizeAutoBusTracking(
      data.autoBusTracking && typeof data.autoBusTracking === "object"
        ? (data.autoBusTracking as Record<string, unknown>)
        : undefined
    )
  };
}

/**
 * GET /api/admin/settings/school
 * Returns only non-secret school campus & app-lock configuration. Never
 * exposes `biometricApiSecret` to any browser/client.
 */
export async function GET(req: Request) {
  const auth = await requirePermission(req, "settings.view");
  if (!auth) return json({ ok: false, error: "Access denied" }, { status: 403 });

  try {
    const snap = await adminDb().collection("settings").doc("school").get();
    const data = snap.exists ? ((snap.data() as Record<string, unknown>) ?? {}) : {};
    return json({ ok: true, settings: pickPublicSchoolSettings(data) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load school settings";
    return json({ ok: false, error: message }, { status: 500 });
  }
}

/**
 * PATCH /api/admin/settings/school
 * Updates campus GPS geofence or app-lock configuration via Admin SDK with
 * strict schema validation and audit logging. Never allows modifying `biometricApiSecret`.
 */
export async function PATCH(req: Request) {
  const auth = await requirePermission(req, "settings.edit");
  if (!auth) return json({ ok: false, error: "Access denied" }, { status: 403 });

  const bodyLimit = enforceBodyLimit(req, 16 * 1024);
  if (bodyLimit) return bodyLimit;

  try {
    const raw = (await req.json()) as Record<string, unknown>;
    if (raw && typeof raw === "object" && "biometricApiSecret" in raw) {
      return json({ ok: false, error: "biometricApiSecret cannot be modified through this endpoint." }, { status: 403 });
    }

    const parsed = schoolPatchSchema.parse(raw);
    if (Object.keys(parsed).length === 0) {
      return json({ ok: false, error: "No settings fields supplied." }, { status: 400 });
    }

    const ref = adminDb().collection("settings").doc("school");
    const existingSnap = await ref.get();
    const existing = existingSnap.exists ? ((existingSnap.data() as Record<string, unknown>) ?? {}) : {};

    await ref.set(
      {
        ...parsed,
        updatedBy: auth.uid,
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );
    invalidateSchoolSettingsCache();

    const role = (await resolveRole(auth)) ?? "unknown";
    const updatedKeys = Object.keys(parsed);
    const oldValues = Object.fromEntries(updatedKeys.map((k) => [k, existing[k] ?? null]));
    await writeAuditLog({
      action: "settings.updated",
      entityType: "settings",
      entityId: "school",
      actorId: auth.uid,
      actorRole: role,
      oldValues,
      newValues: parsed as Record<string, unknown>
    });

    const refreshed = await ref.get();
    const refreshedData = refreshed.exists ? ((refreshed.data() as Record<string, unknown>) ?? {}) : {};
    return json({ ok: true, settings: pickPublicSchoolSettings(refreshedData) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to save school settings";
    return json({ ok: false, error: message }, { status: 400 });
  }
}
