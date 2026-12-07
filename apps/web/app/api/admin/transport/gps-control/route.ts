import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { adminDb } from "@/lib/firebaseAdmin";
import { errorMessage, json, requirePermission, resolveRole } from "@/lib/apiUtils";
import { writeAuditLog } from "@/lib/auditLog";
import { normalizeAutoBusTracking } from "@/lib/autoBusTracking";
import { getSchoolSettings, invalidateSchoolSettingsCache } from "@/lib/firestoreServer";
import { sendPushToUsers } from "@/lib/push/sendPush";

export const dynamic = "force-dynamic";

const ONLINE_WINDOW_MS = 2 * 60 * 1000;

const autoBusPatchSchema = z.object({
  enabled: z.boolean(),
  morningStart: z.string().regex(/^\d{2}:\d{2}$/, "Invalid morning start (HH:MM)"),
  morningEnd: z.string().regex(/^\d{2}:\d{2}$/, "Invalid morning end (HH:MM)"),
  dropStart: z.string().regex(/^\d{2}:\d{2}$/, "Invalid drop start (HH:MM)"),
  dropEnd: z.string().regex(/^\d{2}:\d{2}$/, "Invalid drop end (HH:MM)"),
  minSpeedKmh: z.coerce.number().finite().min(5).max(60),
  idleStopMinutes: z.coerce.number().finite().min(5).max(60)
});

async function requireSuperAdminCaller(req: Request) {
  const token = await requirePermission(req, "transport.view");
  if (!token) return null;
  const role = await resolveRole(token);
  return role === "super_admin" ? token : null;
}

/** GET /api/admin/transport/gps-control — live fleet GPS control & policy summary. */
export async function GET(req: Request) {
  const token = await requirePermission(req, "transport.view");
  if (!token) return json({ ok: false, error: "Access denied" }, { status: 403 });

  try {
    const db = adminDb();
    const [settings, driversSnap, vehiclesSnap, routesSnap, locationsSnap, statusSnap] = await Promise.all([
      getSchoolSettings(),
      db.collection("drivers").limit(100).get(),
      db.collection("vehicles").limit(100).get(),
      db.collection("transport_routes").limit(100).get(),
      db.collection("driver_locations").limit(100).get(),
      db.collection("driver_gps_status").limit(100).get()
    ]);

    const vehicleById = new Map<string, Record<string, unknown>>();
    vehiclesSnap.docs.forEach((d) => vehicleById.set(d.id, d.data() as Record<string, unknown>));

    const routeById = new Map<string, Record<string, unknown>>();
    routesSnap.docs.forEach((d) => routeById.set(d.id, d.data() as Record<string, unknown>));

    const locByDriver = new Map<string, Record<string, unknown>>();
    locationsSnap.docs.forEach((d) => locByDriver.set(d.id, d.data() as Record<string, unknown>));

    const statusByDriver = new Map<string, Record<string, unknown>>();
    statusSnap.docs.forEach((d) => statusByDriver.set(d.id, d.data() as Record<string, unknown>));

    const now = Date.now();
    const buses = driversSnap.docs
      .map((doc) => {
        const d = doc.data() as Record<string, unknown>;
        if (String(d.status ?? "active") !== "active") return null;
        const vehicle = d.vehicleId ? vehicleById.get(String(d.vehicleId)) : undefined;
        const route = d.routeId ? routeById.get(String(d.routeId)) : undefined;
        const loc = locByDriver.get(doc.id);
        const st = statusByDriver.get(doc.id);
        const lastLocMs = typeof loc?.updatedAtMs === "number" ? loc.updatedAtMs : null;
        const isLive = lastLocMs !== null && now - lastLocMs <= ONLINE_WINDOW_MS;
        const rawGpsStatus = String(st?.gpsStatus ?? "");
        const gpsState = isLive
          ? "live"
          : rawGpsStatus === "gps_off" || rawGpsStatus === "permission_denied"
            ? rawGpsStatus
            : "offline";

        return {
          driverId: doc.id,
          driverUid: String(d.uid ?? ""),
          driverName: String(d.name ?? "Driver"),
          phone: String(d.phone ?? ""),
          vehicleRegNo: String(vehicle?.regNo ?? ""),
          routeName: String(route?.name ?? ""),
          gpsState,
          direction: String(loc?.direction ?? st?.direction ?? ""),
          autoStarted: loc?.autoStarted === true,
          lastSeenMs: lastLocMs ?? (typeof st?.lastSeenMs === "number" ? st.lastSeenMs : null),
          wakeRequestedAtMs: typeof st?.wakeRequestedAtMs === "number" ? st.wakeRequestedAtMs : null,
          latitude: typeof loc?.latitude === "number" ? loc.latitude : null,
          longitude: typeof loc?.longitude === "number" ? loc.longitude : null,
          speedKmh: typeof loc?.speed === "number" && loc.speed >= 0 ? Math.round(loc.speed * 3.6) : null
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    return json({
      ok: true,
      autoTracking: normalizeAutoBusTracking(settings.autoBusTracking),
      schoolCampus: {
        latitude: settings.campusLatitude,
        longitude: settings.campusLongitude,
        radiusMeters: settings.geofenceRadiusMeters || 150,
        timezone: settings.timezone || "Asia/Kolkata"
      },
      buses
    });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Unable to load GPS control summary") }, { status: 500 });
  }
}

/** PATCH /api/admin/transport/gps-control — Super Admin auto-tracking toggle & duty schedule. */
export async function PATCH(req: Request) {
  const token = await requireSuperAdminCaller(req);
  if (!token) {
    return json({ ok: false, error: "Only Super Admin can change automatic bus GPS settings." }, { status: 403 });
  }

  try {
    const parsed = autoBusPatchSchema.parse(await req.json());
    await adminDb().collection("settings").doc("school").set(
      {
        autoBusTracking: parsed,
        updatedBy: token.uid,
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );
    invalidateSchoolSettingsCache();

    await writeAuditLog({
      action: "transport.auto_gps_updated",
      entityType: "settings",
      entityId: "school",
      actorId: token.uid,
      actorRole: "super_admin",
      newValues: parsed
    });

    return json({ ok: true, autoTracking: parsed });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Invalid auto-GPS settings") }, { status: 400 });
  }
}

/** POST /api/admin/transport/gps-control — Super Admin remote GPS wake request for one or all buses. */
export async function POST(req: Request) {
  const token = await requireSuperAdminCaller(req);
  if (!token) {
    return json({ ok: false, error: "Only Super Admin can trigger remote bus GPS." }, { status: 403 });
  }

  try {
    const body = (await req.json().catch(() => ({}))) as { driverId?: string };
    const driverId = typeof body.driverId === "string" ? body.driverId.trim() : "";
    const db = adminDb();
    const now = Date.now();

    const targets: Array<{ id: string; uid: string; name: string; vehicleId: string; routeId: string }> = [];
    if (driverId) {
      const snap = await db.collection("drivers").doc(driverId).get();
      if (!snap.exists) return json({ ok: false, error: "Driver not found" }, { status: 404 });
      const d = snap.data() as Record<string, unknown>;
      targets.push({
        id: snap.id,
        uid: String(d.uid ?? ""),
        name: String(d.name ?? "Driver"),
        vehicleId: String(d.vehicleId ?? ""),
        routeId: String(d.routeId ?? "")
      });
    } else {
      const snap = await db.collection("drivers").limit(100).get();
      snap.docs.forEach((doc) => {
        const d = doc.data() as Record<string, unknown>;
        if (String(d.status ?? "active") !== "active") return;
        targets.push({
          id: doc.id,
          uid: String(d.uid ?? ""),
          name: String(d.name ?? "Driver"),
          vehicleId: String(d.vehicleId ?? ""),
          routeId: String(d.routeId ?? "")
        });
      });
    }

    const batch = db.batch();
    const uids: string[] = [];
    let skippedNoLogin = 0;
    for (const target of targets) {
      batch.set(
        db.collection("driver_gps_status").doc(target.id),
        {
          driverId: target.id,
          driverUid: target.uid,
          driverName: target.name,
          vehicleId: target.vehicleId,
          routeId: target.routeId,
          wakeRequestedAtMs: now,
          wakeRequestedBy: token.uid,
          updatedAtMs: now,
          updatedAt: FieldValue.serverTimestamp()
        },
        { merge: true }
      );
      if (target.uid) uids.push(target.uid);
      else skippedNoLogin += 1;
    }
    if (targets.length > 0) await batch.commit();

    if (uids.length > 0) {
      await sendPushToUsers(uids, {
        title: "School Admin: Turn On Bus GPS",
        body: "Live bus tracking requested for your route. Keep phone Location ON.",
        category: "notices",
        soundType: "alert",
        route: "/driver",
        data: { action: "bus_gps_wake" }
      });
    }

    return json({
      ok: true,
      wokenCount: uids.length,
      skippedNoLoginCount: skippedNoLogin,
      message:
        uids.length > 0
          ? `Remote GPS wake sent to ${uids.length} driver device(s).`
          : "No active driver login accounts linked."
    });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Unable to send GPS wake request") }, { status: 400 });
  }
}
