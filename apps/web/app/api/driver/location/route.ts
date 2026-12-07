import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebaseAdmin";
import { errorMessage, json, requireDriver } from "@/lib/apiUtils";
import { haversineMeters, resolveAutoDutyDirection } from "@/lib/autoBusTracking";
import { loadDriverByUid, resolveDriverAssignment } from "@/lib/driverAdmin";
import { getSchoolSettings, isHolidayDate } from "@/lib/firestoreServer";
import { requirePortalFeature } from "@/lib/portalConfigServer";
import { notifyManagementUpdate } from "@/lib/push/sendPush";

/**
 * Latest known position for a driver's bus (`driver_locations/{driverId}`).
 *
 * Accepts fixes while a trip is active OR auto-opens a trip when `autoStart`
 * is requested inside an allowed school-day window / Super Admin remote wake.
 */
const COLLECTION = "driver_locations";
const GPS_STATUS_COLLECTION = "driver_gps_status";
const MAX_PRECISE_ACCURACY_METERS = 100;
const WAKE_GRACE_MS = 15 * 60 * 1000;

function toFiniteNumber(value: unknown): number | null {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

function startedAtMs(value: unknown): number {
  if (!value) return 0;
  if (typeof value === "number") return value;
  if (typeof value === "string") return new Date(value).getTime() || 0;
  if (typeof value === "object" && "toDate" in value && typeof (value as { toDate: () => Date }).toDate === "function") {
    return (value as { toDate: () => Date }).toDate().getTime();
  }
  return 0;
}

export async function POST(req: Request) {
  const token = await requireDriver(req, { recordActivity: false });
  if (!token) return json({ ok: false, error: "Driver access required" }, { status: 403 });
  const disabled = await requirePortalFeature((c) => c.portals.driverPortal && c.modules.transport, "Driver tracking is disabled.");
  if (disabled) return disabled;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return json({ ok: false, error: "Invalid request body" }, { status: 400 });

    const driver = await loadDriverByUid(token.uid);
    if (!driver) return json({ ok: false, error: "Driver profile not found" }, { status: 404 });
    if ((driver.status ?? "active") !== "active") {
      return json({ ok: false, error: "Driver account is inactive" }, { status: 403 });
    }

    const db = adminDb();
    const updatedAtMs = Date.now();

    // Non-coordinate health / GPS-off status report from the driver phone (e.g., after remote wake).
    if (body.statusOnly === true) {
      const gpsStatus =
        body.gpsStatus === "gps_off" || body.gpsStatus === "permission_denied" || body.gpsStatus === "ready"
          ? body.gpsStatus
          : "gps_off";
      await db.collection(GPS_STATUS_COLLECTION).doc(driver.id).set(
        {
          driverId: driver.id,
          driverUid: token.uid,
          driverName: driver.name ?? "",
          vehicleId: driver.vehicleId ?? "",
          routeId: driver.routeId ?? "",
          gpsStatus,
          updatedAtMs,
          updatedAt: FieldValue.serverTimestamp()
        },
        { merge: true }
      );
      if (gpsStatus !== "ready") {
        const reason = gpsStatus === "gps_off" ? "Phone GPS is turned OFF" : "Location permission denied";
        await notifyManagementUpdate({
          title: "Bus GPS Unavailable",
          body: `${driver.name || "Driver"}: ${reason}`,
          category: "notices",
          soundType: "alert",
          routeSuffix: "/transport"
        });
      }
      return json({ ok: true, gpsStatus, updatedAtMs });
    }

    const latitude = toFiniteNumber(body.latitude);
    const longitude = toFiniteNumber(body.longitude);
    if (latitude === null || longitude === null || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
      return json({ ok: false, error: "Valid latitude and longitude are required" }, { status: 400 });
    }
    if (body.isMockLocation === true) {
      return json({ ok: false, error: "Mock location is not permitted for bus tracking" }, { status: 400 });
    }
    const accuracy = toFiniteNumber(body.accuracy);
    if (accuracy === null || accuracy <= 0 || accuracy > MAX_PRECISE_ACCURACY_METERS) {
      return json(
        { ok: false, error: `Precise GPS location is required (accuracy must be ≤${MAX_PRECISE_ACCURACY_METERS}m)` },
        { status: 400 }
      );
    }

    const speed = toFiniteNumber(body.speed);
    const speedKmh = speed !== null && speed >= 0 ? speed * 3.6 : 0;
    const source = typeof body.source === "string" ? body.source.slice(0, 24) : "gps";
    const autoStart = body.autoStart === true || source === "auto_geofence" || source === "admin_wake";

    const [active, settings] = await Promise.all([
      db.collection("transport_trips").where("driverUid", "==", token.uid).where("status", "==", "active").limit(1).get(),
      getSchoolSettings()
    ]);

    let tripId = "";
    let direction = "pickup";
    let autoStarted = false;
    let isAutoTrip = false;
    let tripStartedAtMs = 0;

    if (!active.empty) {
      const tripDoc = active.docs[0];
      const tripData = tripDoc.data() as Record<string, unknown>;
      tripId = tripDoc.id;
      direction = String(tripData.direction ?? "pickup");
      isAutoTrip = tripData.autoStarted === true;
      tripStartedAtMs = startedAtMs(tripData.startedAt);
    } else if (autoStart) {
      const statusSnap = await db.collection(GPS_STATUS_COLLECTION).doc(driver.id).get();
      const statusData = statusSnap.exists ? ((statusSnap.data() as Record<string, unknown>) ?? {}) : {};
      const wakeAt = typeof statusData.wakeRequestedAtMs === "number" ? statusData.wakeRequestedAtMs : 0;
      const hasRecentWake = wakeAt > 0 && updatedAtMs - wakeAt <= WAKE_GRACE_MS;

      const { dateKey, nowMinutes, direction: windowDirection, autoConfig } = resolveAutoDutyDirection(settings, false);
      const holidayToday = windowDirection || hasRecentWake ? await isHolidayDate(dateKey) : false;

      if (holidayToday && !hasRecentWake) {
        return json({ ok: false, error: "School holiday today — auto-tracking paused" }, { status: 409 });
      }
      if (!autoConfig.enabled && !hasRecentWake) {
        return json({ ok: false, error: "Auto-tracking disabled by Super Admin" }, { status: 409 });
      }

      const resolvedDirection = windowDirection ?? (hasRecentWake ? (nowMinutes >= 12 * 60 ? "drop" : "pickup") : null);
      if (!resolvedDirection) {
        return json({ ok: false, error: "Outside scheduled bus duty hours" }, { status: 409 });
      }

      if (!hasRecentWake && source !== "admin_wake") {
        const campusDist = haversineMeters(
          latitude,
          longitude,
          settings.campusLatitude,
          settings.campusLongitude
        );
        const campusRadius = Math.max(settings.geofenceRadiusMeters || 150, 200);
        if (resolvedDirection === "drop" && campusDist <= campusRadius && speedKmh < autoConfig.minSpeedKmh) {
          return json({ ok: false, error: "Bus still parked at school campus" }, { status: 409 });
        }
        if (speed !== null && speedKmh < autoConfig.minSpeedKmh) {
          return json({ ok: false, error: "Waiting for driving speed to start auto-route" }, { status: 409 });
        }
      }

      const assignment = await resolveDriverAssignment(token.uid);
      const tripRef = await db.collection("transport_trips").add({
        driverId: assignment.driver.id,
        driverUid: token.uid,
        driverName: assignment.driver.name ?? "",
        vehicleId: assignment.vehicle.id,
        routeId: assignment.route.id,
        date: dateKey,
        direction: resolvedDirection,
        mode: assignment.mode,
        status: "active",
        autoStarted: true,
        startedBy: hasRecentWake ? "admin_wake" : source,
        startedAt: FieldValue.serverTimestamp(),
        totalBoarded: 0,
        totalAlighted: 0
      });
      tripId = tripRef.id;
      direction = resolvedDirection;
      autoStarted = true;
      isAutoTrip = true;
      tripStartedAtMs = updatedAtMs;
    } else {
      return json({ ok: false, error: "No active trip" }, { status: 409 });
    }

    // Auto-complete morning auto-pickup once the bus arrives back at school campus (> 3 min after start).
    if (isAutoTrip && direction === "pickup" && tripStartedAtMs > 0 && updatedAtMs - tripStartedAtMs >= 3 * 60_000) {
      const campusDist = haversineMeters(
        latitude,
        longitude,
        settings.campusLatitude,
        settings.campusLongitude
      );
      if (campusDist <= Math.max(settings.geofenceRadiusMeters || 150, 180)) {
        const batch = db.batch();
        batch.update(db.collection("transport_trips").doc(tripId), {
          status: "completed",
          completedBy: "auto_campus_geofence",
          completedAt: FieldValue.serverTimestamp()
        });
        batch.delete(db.collection(COLLECTION).doc(driver.id));
        batch.set(
          db.collection(GPS_STATUS_COLLECTION).doc(driver.id),
          {
            driverId: driver.id,
            driverUid: token.uid,
            gpsStatus: "ready",
            lastSeenMs: updatedAtMs,
            activeTripId: "",
            updatedAtMs,
            updatedAt: FieldValue.serverTimestamp()
          },
          { merge: true }
        );
        await batch.commit();
        return json({ ok: true, updatedAtMs, tripId, direction, autoCompleted: true });
      }
    }

    const batch = db.batch();
    batch.set(
      db.collection(COLLECTION).doc(driver.id),
      {
        driverId: driver.id,
        driverUid: token.uid,
        driverName: driver.name ?? "",
        vehicleId: driver.vehicleId ?? "",
        routeId: driver.routeId ?? "",
        tripId,
        direction,
        autoStarted: isAutoTrip,
        latitude,
        longitude,
        accuracy,
        speed,
        heading: toFiniteNumber(body.heading),
        source,
        updatedAt: FieldValue.serverTimestamp(),
        updatedAtMs
      },
      { merge: true }
    );
    batch.set(
      db.collection(GPS_STATUS_COLLECTION).doc(driver.id),
      {
        driverId: driver.id,
        driverUid: token.uid,
        driverName: driver.name ?? "",
        vehicleId: driver.vehicleId ?? "",
        routeId: driver.routeId ?? "",
        gpsStatus: "ready",
        lastSeenMs: updatedAtMs,
        activeTripId: tripId,
        direction,
        updatedAtMs,
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );
    await batch.commit();

    return json({ ok: true, updatedAtMs, tripId, direction, autoStarted });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Unable to save location") }, { status: 400 });
  }
}
