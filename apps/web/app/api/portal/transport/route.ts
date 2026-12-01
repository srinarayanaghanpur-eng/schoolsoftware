import { NextResponse } from "next/server";
import { hasPermission, type Role } from "@sri-narayana/shared";
import { adminDb, verifyBearerToken } from "@/lib/firebaseAdmin";
import { resolveRole } from "@/lib/apiUtils";
import { getPortalLinkedStudents, verifyStudentLinked } from "@/lib/portalHelpers";
import { requirePortalFeature } from "@/lib/portalConfigServer";

export async function GET(req: Request) {
  const token = await verifyBearerToken(req);
  if (!token) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const role = await resolveRole(token);
  if (!hasPermission(role, "portal.view")) {
    return NextResponse.json({ ok: false, error: "Access denied" }, { status: 403 });
  }
  const disabled = await requirePortalFeature((c) => c.portals.parentPortal && c.parentTabs.transport && c.modules.transport);
  if (disabled) return disabled;

  const { searchParams } = new URL(req.url);
  const studentId = searchParams.get("studentId");

  if (!studentId) return NextResponse.json({ ok: false, error: "studentId required" }, { status: 400 });

  const linked = await verifyStudentLinked(token, studentId);
  if (!linked) return NextResponse.json({ ok: false, error: "Student not linked" }, { status: 403 });

  const db = adminDb();
  const studentSnap = await db.collection("students").doc(studentId).get();
  if (!studentSnap.exists) return NextResponse.json({ ok: false, error: "Student not found" }, { status: 404 });
  const student = studentSnap.data() as Record<string, unknown>;

  let routeId = (student.transportRouteId as string | undefined) || "";
  let stopId = (student.transportStopId as string | undefined) || "";
  let assignedStopName = (student.transportStopName as string | undefined) || "";

  if (!routeId) {
    const assignSnap = await db
      .collection("transport_assignments")
      .where("studentId", "==", studentId)
      .limit(1)
      .get();
    if (!assignSnap.empty) {
      const assign = assignSnap.docs[0].data() as Record<string, unknown>;
      routeId = String(assign.routeId || "");
      assignedStopName = String(assign.stopName || "");
    }
  }

  if (!routeId) {
    return NextResponse.json({ ok: true, transport: null, message: "No transport assigned." });
  }

  const routeSnap = await db.collection("transport_routes").doc(routeId).get();
  const route = routeSnap.exists ? (routeSnap.data() as Record<string, unknown>) : null;

  let stop: Record<string, unknown> | null = null;
  if (route) {
    const stops = (route.stops as Array<Record<string, unknown>>) || [];
    if (stopId) {
      stop = stops.find((s) => String(s.id ?? "") === stopId) || null;
    }
    if (!stop && assignedStopName) {
      const target = assignedStopName.trim().toLowerCase();
      stop = stops.find((s) => String(s.name ?? "").trim().toLowerCase() === target) || null;
    }
    if (!stop && assignedStopName) {
      stop = { name: assignedStopName };
    }
  }

  const vehicleId = route?.vehicleId as string | undefined;
  const [vehicleSnap, activeTripSnap] = await Promise.all([
    vehicleId ? db.collection("vehicles").doc(vehicleId).get() : Promise.resolve(null),
    db
      .collection("transport_trips")
      .where("routeId", "==", routeId)
      .where("status", "==", "active")
      .limit(1)
      .get()
  ]);

  const vehicle = vehicleSnap?.exists ? (vehicleSnap.data() as Record<string, unknown>) : null;
  const activeTripDoc = activeTripSnap.empty ? null : activeTripSnap.docs[0];
  const activeTrip = activeTripDoc ? (activeTripDoc.data() as Record<string, unknown>) : null;

  let liveLocation: {
    latitude: number;
    longitude: number;
    speed: number | null;
    heading: number | null;
    lastSeenMs: number | null;
    online: boolean;
  } | null = null;

  if (activeTrip?.driverId) {
    const locSnap = await db.collection("driver_locations").doc(String(activeTrip.driverId)).get();
    if (locSnap.exists) {
      const loc = locSnap.data() as Record<string, unknown>;
      const lat = typeof loc.latitude === "number" ? loc.latitude : null;
      const lng = typeof loc.longitude === "number" ? loc.longitude : null;
      const lastSeenMs = typeof loc.updatedAtMs === "number" ? loc.updatedAtMs : null;
      if (lat !== null && lng !== null) {
        liveLocation = {
          latitude: lat,
          longitude: lng,
          speed: typeof loc.speed === "number" ? loc.speed : null,
          heading: typeof loc.heading === "number" ? loc.heading : null,
          lastSeenMs,
          online: lastSeenMs !== null && Date.now() - lastSeenMs <= 2 * 60 * 1000
        };
      }
    }
  }

  return NextResponse.json({
    ok: true,
    transport: {
      route: route ? {
        id: routeSnap.id,
        name: route.name,
        driverName: route.driverName || vehicle?.driverName || null,
        driverPhone: route.driverPhone || vehicle?.driverPhone || null,
      } : null,
      stop: stop ? {
        name: stop.name,
        time: stop.time,
        pickupTime: stop.pickupTime,
        dropTime: stop.dropTime,
      } : null,
      vehicle: vehicle ? {
        number: vehicle.regNo ?? vehicle.vehicleNumber ?? "",
        model: vehicle.model ?? "",
        type: vehicle.type ?? vehicle.model ?? "",
        capacity: vehicle.capacity,
      } : null,
      activeTrip: activeTripDoc && activeTrip ? {
        id: activeTripDoc.id,
        direction: activeTrip.direction ?? "pickup",
        status: activeTrip.status ?? "active",
      } : null,
      liveLocation,
    },
  });
}
