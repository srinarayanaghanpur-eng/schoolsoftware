import type {
  Driver,
  TransportBaseline,
  TransportRoute,
  TransportTripMode,
  Vehicle
} from "@sri-narayana/shared";
import { adminDb } from "./firebaseAdmin";

export type DriverRecord = Driver & { id: string; employeeId?: string };
export type VehicleRecord = Vehicle & { id: string };
export type RouteRecord = TransportRoute & { id: string; code?: string; km?: number; totalKm?: number };
export type BaselineRecord = TransportBaseline & { id: string };

export type DriverAssignmentContext = {
  driver: DriverRecord;
  vehicle: VehicleRecord;
  route: RouteRecord;
  mode: TransportTripMode;
};

export type AssignmentStop = { index: number; name: string };

export class DriverAssignmentError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "DriverAssignmentError";
    this.status = status;
  }
}

function withId<T extends { id?: string }>(id: string, data: T): T & { id: string } {
  return { ...(data as T), id };
}

function asText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

const DRIVER_UID_CACHE_TTL_MS = 5 * 60 * 1000;
const driverUidCache = new Map<string, { driver: DriverRecord; expiresAt: number }>();

export async function loadDriverByUid(uid: string): Promise<DriverRecord | null> {
  if (!uid) return null;
  const cached = driverUidCache.get(uid);
  if (cached && cached.expiresAt > Date.now()) return cached.driver;

  const snap = await adminDb().collection("drivers").where("uid", "==", uid).limit(1).get();
  if (snap.empty) return null;
  const doc = snap.docs[0];
  const driver = withId(doc.id, doc.data() as Driver);
  if (driverUidCache.size > 500) driverUidCache.clear();
  driverUidCache.set(uid, { driver, expiresAt: Date.now() + DRIVER_UID_CACHE_TTL_MS });
  return driver;
}

export async function loadDriverById(id: string): Promise<DriverRecord | null> {
  if (!id) return null;
  const snap = await adminDb().collection("drivers").doc(id).get();
  if (!snap.exists) return null;
  return withId(snap.id, snap.data() as Driver);
}

/**
 * Resolves the staff attendance document key for a driver account
 * (`users/{uid}.teacherId` -> `teachers.uid` -> `teachers.employeeId` -> `driverId`).
 */
export async function resolveDriverStaffDocId(
  uid: string,
  driverId: string,
  employeeId?: string
): Promise<string> {
  const db = adminDb();
  const userSnap = await db.collection("users").doc(uid).get().catch(() => null);
  const userData = userSnap?.exists ? (userSnap.data() as Record<string, unknown>) : undefined;
  if (typeof userData?.teacherId === "string" && userData.teacherId.trim()) {
    return userData.teacherId.trim();
  }
  const byUid = await db.collection("teachers").where("uid", "==", uid).limit(1).get().catch(() => null);
  if (byUid && !byUid.empty) return byUid.docs[0].id;
  if (employeeId?.trim()) {
    const byEmp = await db.collection("teachers").where("employeeId", "==", employeeId.trim()).limit(1).get().catch(() => null);
    if (byEmp && !byEmp.empty) return byEmp.docs[0].id;
  }
  return driverId;
}

export async function loadBaseline(routeId: string): Promise<BaselineRecord | null> {
  if (!routeId) return null;
  const snap = await adminDb().collection("transport_baselines").doc(routeId).get();
  if (!snap.exists) return null;
  return withId(snap.id, snap.data() as TransportBaseline);
}

export function routeStops(route: RouteRecord): AssignmentStop[] {
  const stops = Array.isArray(route.stops) ? route.stops : [];
  return stops.map((stop, index) => ({ index, name: stop.name }));
}

export async function resolveDriverAssignment(uid: string): Promise<DriverAssignmentContext> {
  const driver = await loadDriverByUid(uid);
  if (!driver) throw new DriverAssignmentError("Driver profile not found", 404);
  if ((driver.status ?? "active") !== "active") {
    throw new DriverAssignmentError("Driver account is inactive", 403);
  }
  if (!driver.vehicleId) {
    throw new DriverAssignmentError("Driver is not linked to a vehicle", 403);
  }

  // These three reads are independent once the driver is known. Running them
  // together keeps the driver app's "start trip" latency low on mobile data.
  const [vehicleSnap, userSnap, linkedRoute] = await Promise.all([
    adminDb().collection("vehicles").doc(driver.vehicleId).get(),
    adminDb().collection("users").doc(uid).get().catch(() => null),
    driver.routeId
      ? adminDb().collection("transport_routes").doc(driver.routeId).get()
      : Promise.resolve(null)
  ]);
  if (!vehicleSnap.exists) {
    throw new DriverAssignmentError("Assigned vehicle not found", 404);
  }
  const vehicle = withId(vehicleSnap.id, vehicleSnap.data() as Vehicle);

  // Driver records imported from staff often lack employee ID and phone.
  // The admin users record and vehicle are the source of truth for those.
  const user = userSnap?.exists ? userSnap.data() ?? {} : {};
  const driverWithDetails: DriverRecord = {
    ...driver,
    name: driver.name?.trim() || asText(user.displayName) || driver.name || "",
    employeeId:
      driver.employeeId?.trim() ||
      asText(user.employeeId) ||
      "",
    phone:
      driver.phone?.trim() ||
      asText(user.phone) ||
      asText(user.mobile) ||
      asText(vehicle.driverPhone) ||
      ""
  };

  const routeDoc = linkedRoute?.exists
    ? linkedRoute
    : (
        await adminDb()
          .collection("transport_routes")
          .where("vehicleId", "==", driver.vehicleId)
          .limit(1)
          .get()
      ).docs[0];
  if (!routeDoc) {
    throw new DriverAssignmentError("No route assigned to this driver or vehicle", 404);
  }
  const route = withId(routeDoc.id, routeDoc.data() as TransportRoute);

  return {
    driver: driverWithDetails,
    vehicle,
    route,
    mode: driver.mode ?? "daily"
  };
}
