import type { AutoBusTrackingSettings } from "@sri-narayana/shared";
import { auth } from "./firebase";
import { API_BASE_URL, API_REQUESTS_AVAILABLE, apiFetch, readJson, responseError } from "./api";
import { deduped } from "./fetchDedupe";

export type DriverTripMode = "first_day" | "daily" | "combined";
export type DriverDirection = "pickup" | "drop";

export type DriverAssignment = {
  driverId: string;
  name: string;
  employeeId?: string;
  phone?: string;
  vehicleId: string;
  busNo: string;
  busModel: string;
  capacity: number;
  routeId: string;
  routeName: string;
  routeCode?: string;
  routeKm?: number;
  mode: DriverTripMode;
  baselineDate?: string;
  stops: { index: number; name: string }[];
  schoolCampus?: {
    latitude: number;
    longitude: number;
    radiusMeters: number;
    timezone: string;
  };
  autoTracking?: AutoBusTrackingSettings;
  isHolidayToday?: boolean;
  todayAttendance?: {
    marked: boolean;
    checkInTime: string | null;
  };
};

export type DriverTrip = {
  id: string;
  date?: string;
  direction?: DriverDirection;
  mode?: DriverTripMode;
  status?: string;
  totalBoarded?: number;
  totalAlighted?: number;
  startedAt?: string;
  completedAt?: string;
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (!API_REQUESTS_AVAILABLE) {
    throw new Error("API URL not configured. Please set EXPO_PUBLIC_WEB_API_URL.");
  }
  const user = auth.currentUser;
  if (!user) throw new Error("Please sign in again.");
  const token = await user.getIdToken();
  const response = await apiFetch(
    `${API_BASE_URL}${path}`,
    {
      ...init,
      headers: {
        ...(init?.headers ?? {}),
        Authorization: `Bearer ${token}`,
        ...(init?.body ? { "Content-Type": "application/json" } : {})
      }
    },
    { retry: init?.method === "GET" || init?.method === undefined }
  );
  if (!response.ok) {
    throw await responseError(response, "Driver request failed");
  }
  return readJson<T>(response);
}

export async function getDriverAssignment(): Promise<DriverAssignment> {
  return deduped("GET /api/driver/assignment", async () => {
    const result = await request<{ ok: boolean; assignment: DriverAssignment }>("/api/driver/assignment");
    return result.assignment;
  });
}

export async function getDriverTrips(limit = 20): Promise<DriverTrip[]> {
  return deduped(`GET /api/driver/trips?limit=${limit}`, async () => {
    const result = await request<{ ok: boolean; trips: DriverTrip[] }>(`/api/driver/trips?limit=${limit}`);
    return result.trips ?? [];
  });
}

export type DriverTripStopRecord = {
  id?: string;
  stopIndex: number;
  stopName: string;
  boarded?: number;
  alighted?: number;
};

/** Latest active duty for this driver, if the app was closed or restarted. */
export async function getActiveDriverTrip(): Promise<DriverTrip | null> {
  return deduped("GET /api/driver/trips?active=1", async () => {
    const result = await request<{ ok: boolean; trips: DriverTrip[] }>("/api/driver/trips?active=1");
    return result.trips?.[0] ?? null;
  });
}

export async function getDriverTripDetail(tripId: string): Promise<{ trip: DriverTrip; stops: DriverTripStopRecord[] }> {
  return deduped(`GET /api/driver/trips/${tripId}`, async () => {
    const result = await request<{ ok: boolean; trip: DriverTrip; stops: DriverTripStopRecord[] }>(`/api/driver/trips/${tripId}`);
    return { trip: result.trip, stops: result.stops ?? [] };
  });
}

export async function startDriverTrip(direction: DriverDirection): Promise<DriverTrip> {
  const result = await request<{ ok: boolean; id?: string; trip?: DriverTrip }>("/api/driver/trips", {
    method: "POST",
    body: JSON.stringify({ direction })
  });
  return result.trip ?? ({ id: result.id ?? "", direction, status: "active" } as DriverTrip);
}

export async function saveDriverStop(params: {
  tripId: string;
  stopIndex: number;
  stopName: string;
  boarded: number;
  alighted: number;
}): Promise<void> {
  await request(`/api/driver/trips/${params.tripId}/stops`, {
    method: "POST",
    body: JSON.stringify({
      stopIndex: params.stopIndex,
      stopName: params.stopName,
      boarded: params.boarded,
      alighted: params.alighted
    })
  });
}

export async function completeDriverTrip(tripId: string): Promise<void> {
  await request(`/api/driver/trips/${tripId}/complete`, { method: "POST", body: JSON.stringify({}) });
}

export async function markDriverAttendance(input?: {
  latitude?: number;
  longitude?: number;
  accuracyMeters?: number;
}): Promise<{ checkInTime: string; alreadyMarked: boolean }> {
  return request<{ ok: boolean; checkInTime: string; alreadyMarked: boolean }>("/api/driver/attendance", {
    method: "POST",
    body: JSON.stringify(input ?? {})
  });
}

export type DriverLocationPing = {
  latitude: number;
  longitude: number;
  accuracy?: number | null;
  speed?: number | null;
  heading?: number | null;
  tripId?: string | null;
  isMockLocation?: boolean;
  autoStart?: boolean;
  source?: string;
};

export type DriverLocationAck = {
  updatedAtMs?: number;
  tripId?: string;
  direction?: string;
  autoStarted?: boolean;
  autoCompleted?: boolean;
};

export type DriverFuelLog = {
  id: string;
  date: string;
  liters: number;
  costPerLiter: number;
  totalCost?: number;
  odometerReading?: number;
  station?: string;
  notes?: string;
};

export type DriverDailyKmLog = {
  id: string;
  date: string;
  startOdometer: number;
  endOdometer: number;
  kmRun?: number;
  notes?: string;
};

export type DriverLeaveItem = {
  id: string;
  startDate: string;
  endDate: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  adminNote?: string;
  requestedAt?: string;
};

export type DriverNoticeItem = {
  id: string;
  title: string;
  body: string;
  category?: string;
  createdAt?: string;
};

export type DriverLogsPayload = {
  vehicle: { id: string; regNo: string; model?: string };
  driver: { id: string; name: string };
  fuelLogs: DriverFuelLog[];
  dailyKmLogs: DriverDailyKmLog[];
  leaves: DriverLeaveItem[];
  notices: DriverNoticeItem[];
};

export async function getDriverLogs(): Promise<DriverLogsPayload> {
  return request<DriverLogsPayload>("/api/driver/logs");
}

export async function submitDriverFuelLog(input: {
  date: string;
  liters: number;
  costPerLiter: number;
  odometerReading?: number;
  station?: string;
  notes?: string;
}): Promise<{ id: string; totalCost: number; message?: string }> {
  return request("/api/driver/logs", {
    method: "POST",
    body: JSON.stringify({ kind: "fuel", ...input })
  });
}

export async function submitDriverKmLog(input: {
  date: string;
  startOdometer: number;
  endOdometer: number;
  notes?: string;
}): Promise<{ id: string; kmRun: number; message?: string }> {
  return request("/api/driver/logs", {
    method: "POST",
    body: JSON.stringify({ kind: "km", ...input })
  });
}

export async function submitDriverLeave(input: {
  startDate: string;
  endDate: string;
  reason: string;
}): Promise<{ requestId: string; message?: string }> {
  return request("/api/driver/logs", {
    method: "POST",
    body: JSON.stringify({ kind: "leave", ...input })
  });
}

/** Report device GPS/permission off state so Super Admin sees the exact blocker. */
export async function reportDriverGpsStatus(
  gpsStatus: "gps_off" | "permission_denied" | "ready"
): Promise<void> {
  await request("/api/driver/location", {
    method: "POST",
    body: JSON.stringify({ statusOnly: true, gpsStatus })
  }).catch(() => undefined);
}

/** Share the latest bus position with the school admin while a trip is active (or auto-start). */
export async function sendDriverLocation(ping: DriverLocationPing): Promise<DriverLocationAck> {
  return request<DriverLocationAck>("/api/driver/location", {
    method: "POST",
    body: JSON.stringify({
      latitude: ping.latitude,
      longitude: ping.longitude,
      accuracy: ping.accuracy ?? null,
      speed: ping.speed ?? null,
      heading: ping.heading ?? null,
      tripId: ping.tripId ?? null,
      autoStart: ping.autoStart === true,
      ...(ping.source ? { source: ping.source } : {}),
      ...(typeof ping.isMockLocation === "boolean" ? { isMockLocation: ping.isMockLocation } : {})
    })
  });
}
