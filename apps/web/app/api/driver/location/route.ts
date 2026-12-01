import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebaseAdmin";
import { errorMessage, json, requireDriver } from "@/lib/apiUtils";
import { loadDriverByUid } from "@/lib/driverAdmin";
import { requirePortalFeature } from "@/lib/portalConfigServer";

/**
 * Latest known position for a driver's bus.
 *
 * One document per driver, keyed by the driver record id, so every ping
 * overwrites the previous fix instead of growing a trail. The admin live map
 * (`/api/admin/transport/live-locations`) reads this collection.
 *
 * The mobile driver app posts here only while a trip is active.
 */
const COLLECTION = "driver_locations";

function toFiniteNumber(value: unknown): number | null {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

export async function POST(req: Request) {
  const token = await requireDriver(req, { recordActivity: false });
  if (!token) return json({ ok: false, error: "Driver access required" }, { status: 403 });
  const disabled = await requirePortalFeature((c) => c.portals.driverPortal && c.modules.transport, "Driver tracking is disabled.");
  if (disabled) return disabled;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return json({ ok: false, error: "Invalid request body" }, { status: 400 });

    const latitude = toFiniteNumber(body.latitude);
    const longitude = toFiniteNumber(body.longitude);
    if (latitude === null || longitude === null || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
      return json({ ok: false, error: "Valid latitude and longitude are required" }, { status: 400 });
    }

    const driver = await loadDriverByUid(token.uid);
    if (!driver) return json({ ok: false, error: "Driver profile not found" }, { status: 404 });
    if ((driver.status ?? "active") !== "active") {
      return json({ ok: false, error: "Driver account is inactive" }, { status: 403 });
    }

    // Only accept fixes while a trip is actually running. Without this guard a
    // leftover app session can keep writing positions (and stale markers on the
    // admin map) long after the journey ended. Resolve the current active trip
    // on the server instead of trusting the id the phone sends: an app session
    // that resumed an old trip may still post a finished trip id, and rejecting
    // those would drop every fix and leave the live map empty.
    const active = await adminDb()
      .collection("transport_trips")
      .where("driverUid", "==", token.uid)
      .where("status", "==", "active")
      .limit(1)
      .get();
    if (active.empty) {
      return json({ ok: false, error: "No active trip" }, { status: 409 });
    }
    const tripId = active.docs[0].id;

    const ref = adminDb().collection(COLLECTION).doc(driver.id);
    const updatedAtMs = Date.now();

    await ref.set(
      {
        driverId: driver.id,
        driverUid: token.uid,
        driverName: driver.name ?? "",
        vehicleId: driver.vehicleId ?? "",
        routeId: driver.routeId ?? "",
        tripId,
        latitude,
        longitude,
        accuracy: toFiniteNumber(body.accuracy),
        speed: toFiniteNumber(body.speed),
        heading: toFiniteNumber(body.heading),
        source: typeof body.source === "string" ? body.source.slice(0, 20) : "gps",
        updatedAt: FieldValue.serverTimestamp(),
        updatedAtMs
      },
      { merge: true }
    );

    return json({ ok: true, updatedAtMs });
  } catch (error) {
    return json({ ok: false, error: errorMessage(error, "Unable to save location") }, { status: 400 });
  }
}
