/**
 * Driver workspace state.
 *
 * Trips and stop counts are persisted through /api/driver/*. While a trip is
 * active the latest GPS fix is also sent to /api/driver/location so the school
 * admin can follow the bus on the live map. Face checks stay local to the
 * device. Drivers never receive student names or identifiers, only aggregate
 * counts.
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { AppState, Linking, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import * as TaskManager from "expo-task-manager";
import {
  DEFAULT_SETTINGS,
  getTimePartsInZone,
  isSundayDateKey,
  minutesFromClock,
  toDateKey,
  type AutoBusTrackingSettings
} from "@sri-narayana/shared";
import { auth } from "@/lib/firebase";
import { ApiRequestError } from "@/lib/api";
import {
  completeDriverTrip,
  getActiveDriverTrip,
  getDriverAssignment,
  getDriverTripDetail,
  markDriverAttendance,
  reportDriverGpsStatus,
  saveDriverStop,
  sendDriverLocation,
  startDriverTrip,
  type DriverAssignment,
  type DriverTrip,
  type DriverTripMode
} from "@/lib/driverApi";
import { mobileCache } from "@/lib/cache/mobileCache";

export const PRECISE_ACCURACY_MAX_METERS = 50;
const DRIVER_LOCATION_TASK = "narayana-driver-bus-location";
const DRIVER_CAMPUS_GEOFENCE_TASK = "narayana-driver-campus-geofence";
const ACTIVE_TRIP_STORAGE_KEY = "@sri-narayana:driver-active-trip";
const AUTO_CONFIG_STORAGE_KEY = "@sri-narayana:driver-auto-config";
const PENDING_OPS_STORAGE_KEY = "@sri-narayana:driver-pending-ops";
const BACKGROUND_PING_INTERVAL_MS = 20_000;
const FOREGROUND_PING_INTERVAL_MS = 20_000;

let lastBackgroundPingAt = 0;
let activeBackgroundTripId: string | null = null;
let activeBackgroundUid: string | null = null;

type PersistedTripState = {
  tripId: string;
  driverUid?: string;
  trackedKm?: number;
  lastCoord?: { latitude: number; longitude: number } | null;
  lastBackgroundPingAt?: number;
};

type DriverPendingOp =
  | {
      kind: "stop";
      tripId: string;
      stopId: string;
      stopIndex: number;
      stopName: string;
      boarded: number;
      alighted: number;
      count: number;
    }
  | {
      kind: "complete";
      tripId: string;
    };

function isDriverRetryableError(err: unknown): boolean {
  if (err instanceof ApiRequestError) {
    if (err.kind === "offline" || err.kind === "timeout") return true;
    return err.status === 429 || (typeof err.status === "number" && err.status >= 500);
  }
  return false;
}

function isPreciseFix(location: Location.LocationObject): boolean {
  if ((location as { mocked?: unknown }).mocked === true) return false;
  const accuracy = location.coords?.accuracy;
  return typeof accuracy === "number" && Number.isFinite(accuracy) && accuracy > 0 && accuracy <= PRECISE_ACCURACY_MAX_METERS;
}

function hasPrecisePermission(perm: Location.LocationPermissionResponse): boolean {
  if (perm.status !== "granted") return false;
  const androidAcc = (perm as { android?: { accuracy?: string } }).android?.accuracy;
  if (androidAcc === "coarse") return false;
  const iosAcc = (perm as { ios?: { accuracyAuthorization?: string } }).ios?.accuracyAuthorization;
  if (iosAcc === "reduced") return false;
  return true;
}

async function readPersistedTripState(): Promise<PersistedTripState | null> {
  try {
    const raw = await AsyncStorage.getItem(ACTIVE_TRIP_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedTripState>;
    if (typeof parsed.tripId !== "string" || !parsed.tripId) return null;
    return {
      tripId: parsed.tripId,
      driverUid: typeof parsed.driverUid === "string" ? parsed.driverUid : undefined,
      trackedKm: typeof parsed.trackedKm === "number" && Number.isFinite(parsed.trackedKm) ? parsed.trackedKm : 0,
      lastCoord: parsed.lastCoord ?? null,
      lastBackgroundPingAt: typeof parsed.lastBackgroundPingAt === "number" ? parsed.lastBackgroundPingAt : 0
    };
  } catch {
    return null;
  }
}

async function persistActiveTripState(next: PersistedTripState | null): Promise<void> {
  activeBackgroundTripId = next?.tripId ?? null;
  activeBackgroundUid = next?.driverUid ?? null;
  try {
    if (next?.tripId) {
      await AsyncStorage.setItem(ACTIVE_TRIP_STORAGE_KEY, JSON.stringify(next));
    } else {
      await AsyncStorage.removeItem(ACTIVE_TRIP_STORAGE_KEY);
    }
  } catch {
    // Best-effort.
  }
}

async function readPersistedActiveTripId(): Promise<{ tripId: string; driverUid?: string } | null> {
  if (activeBackgroundTripId) {
    return { tripId: activeBackgroundTripId, driverUid: activeBackgroundUid ?? undefined };
  }
  const stored = await readPersistedTripState();
  if (!stored) return null;
  activeBackgroundTripId = stored.tripId;
  activeBackgroundUid = stored.driverUid ?? null;
  if (stored.lastBackgroundPingAt && lastBackgroundPingAt === 0) {
    lastBackgroundPingAt = stored.lastBackgroundPingAt;
  }
  return { tripId: stored.tripId, driverUid: stored.driverUid };
}

async function loadPendingDriverOps(): Promise<DriverPendingOp[]> {
  try {
    const raw = await AsyncStorage.getItem(PENDING_OPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DriverPendingOp[]) : [];
  } catch {
    return [];
  }
}

async function savePendingDriverOps(ops: DriverPendingOp[]): Promise<void> {
  try {
    if (ops.length === 0) {
      await AsyncStorage.removeItem(PENDING_OPS_STORAGE_KEY);
    } else {
      await AsyncStorage.setItem(PENDING_OPS_STORAGE_KEY, JSON.stringify(ops));
    }
  } catch {
    // Best-effort.
  }
}

export async function clearDriverTrackingState(): Promise<void> {
  lastBackgroundPingAt = 0;
  await Promise.allSettled([
    persistActiveTripState(null),
    AsyncStorage.removeItem(PENDING_OPS_STORAGE_KEY)
  ]);
  if (Platform.OS !== "web") {
    try {
      const started = await Location.hasStartedLocationUpdatesAsync(DRIVER_LOCATION_TASK);
      if (started) await Location.stopLocationUpdatesAsync(DRIVER_LOCATION_TASK);
    } catch {
      // Best-effort cleanup on logout.
    }
  }
}

type StoredAutoConfig = {
  driverUid?: string;
  schoolCampus?: DriverAssignment["schoolCampus"];
  autoTracking?: AutoBusTrackingSettings;
  isHolidayToday?: boolean;
};

async function readStoredAutoConfig(): Promise<StoredAutoConfig | null> {
  try {
    const raw = await AsyncStorage.getItem(AUTO_CONFIG_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as StoredAutoConfig) : null;
  } catch {
    return null;
  }
}

async function saveStoredAutoConfig(next: StoredAutoConfig | null): Promise<void> {
  try {
    if (!next) await AsyncStorage.removeItem(AUTO_CONFIG_STORAGE_KEY);
    else await AsyncStorage.setItem(AUTO_CONFIG_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Best-effort.
  }
}

function getDutyWindowDirection(
  autoTracking?: AutoBusTrackingSettings,
  timezone = "Asia/Kolkata",
  isHolidayToday = false
): "pickup" | "drop" | null {
  if (!autoTracking?.enabled || isHolidayToday) return null;
  const now = new Date();
  const dateKey = toDateKey(now, timezone);
  if (isSundayDateKey(dateKey)) return null;
  const { hour, minute } = getTimePartsInZone(now, timezone);
  const nowMins = hour * 60 + minute;
  const mStart = minutesFromClock(autoTracking.morningStart || "06:30");
  const mEnd = minutesFromClock(autoTracking.morningEnd || "09:30");
  const dStart = minutesFromClock(autoTracking.dropStart || "15:30");
  const dEnd = minutesFromClock(autoTracking.dropEnd || "18:30");
  if (nowMins >= mStart && nowMins <= mEnd) return "pickup";
  if (nowMins >= dStart && nowMins <= dEnd) return "drop";
  return null;
}

async function startBackgroundLocationUpdatesIfPermitted(): Promise<void> {
  if (Platform.OS === "web") return;
  const bg = await Location.getBackgroundPermissionsAsync().catch(() => ({ status: "undetermined" }));
  if (bg.status !== "granted") return;
  const started = await Location.hasStartedLocationUpdatesAsync(DRIVER_LOCATION_TASK).catch(() => false);
  if (started) return;
  await Location.startLocationUpdatesAsync(DRIVER_LOCATION_TASK, {
    accuracy: Location.Accuracy.BestForNavigation,
    timeInterval: 15000,
    distanceInterval: 15,
    deferredUpdatesInterval: 15000,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    activityType: Location.ActivityType.AutomotiveNavigation,
    foregroundService: {
      notificationTitle: "NarayanaOS Bus Tracking",
      notificationBody: "Sharing precise live bus location with the screen off.",
      notificationColor: "#3033a1",
      killServiceOnDestroy: false
    }
  }).catch(() => undefined);
}

if (Platform.OS !== "web" && !TaskManager.isTaskDefined(DRIVER_LOCATION_TASK)) {
  TaskManager.defineTask(DRIVER_LOCATION_TASK, async ({ data, error }) => {
    if (error || !data) return;
    const persisted = await readPersistedActiveTripId();
    if (!persisted?.tripId) {
      await clearDriverTrackingState();
      return;
    }
    const currentUid = auth.currentUser?.uid;
    if (persisted.driverUid && currentUid && persisted.driverUid !== currentUid) {
      await clearDriverTrackingState();
      return;
    }
    const locations = (data as { locations?: Location.LocationObject[] }).locations;
    if (!Array.isArray(locations) || locations.length === 0) return;
    // Prefer the most recent precise, non-mocked GPS fix in the batch.
    const preciseFixes = locations.filter(isPreciseFix);
    const latest = preciseFixes[preciseFixes.length - 1] ?? null;
    if (!latest?.coords) return;
    const nowMs = Date.now();
    if (nowMs - lastBackgroundPingAt < BACKGROUND_PING_INTERVAL_MS) return;
    try {
      const ack = await sendDriverLocation({
        latitude: latest.coords.latitude,
        longitude: latest.coords.longitude,
        accuracy: latest.coords.accuracy ?? null,
        speed: latest.coords.speed ?? null,
        heading: latest.coords.heading ?? null,
        tripId: persisted.tripId,
        isMockLocation: (latest as { mocked?: boolean }).mocked === true
      });
      if (ack.autoCompleted) {
        await clearDriverTrackingState();
        return;
      }
      lastBackgroundPingAt = Date.now();
      const stored = await readPersistedTripState();
      if (stored && stored.tripId === persisted.tripId) {
        await persistActiveTripState({ ...stored, lastBackgroundPingAt });
      }
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 409) {
        // Server confirmed no active trip; shut down background GPS updates.
        await clearDriverTrackingState();
      }
      // Transient errors: retry on next precise GPS fix.
    }
  });
}

if (Platform.OS !== "web" && !TaskManager.isTaskDefined(DRIVER_CAMPUS_GEOFENCE_TASK)) {
  TaskManager.defineTask(DRIVER_CAMPUS_GEOFENCE_TASK, async ({ data, error }) => {
    if (error || !data) return;
    const { eventType } = data as { eventType?: Location.GeofencingEventType };
    const stored = await readStoredAutoConfig();
    if (!stored?.autoTracking?.enabled || !auth.currentUser) return;
    const dir = getDutyWindowDirection(
      stored.autoTracking,
      stored.schoolCampus?.timezone ?? "Asia/Kolkata",
      stored.isHolidayToday === true
    );
    const active = await readPersistedActiveTripId();
    if (eventType === Location.GeofencingEventType.Exit && dir === "drop" && !active?.tripId) {
      const services = await Location.hasServicesEnabledAsync().catch(() => false);
      if (!services) {
        await reportDriverGpsStatus("gps_off");
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.BestForNavigation }).catch(() => null);
      if (!pos || !isPreciseFix(pos)) return;
      const ack = await sendDriverLocation({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracy: pos.coords.accuracy ?? null,
        speed: pos.coords.speed ?? null,
        heading: pos.coords.heading ?? null,
        autoStart: true,
        source: "auto_geofence"
      }).catch(() => null);
      if (ack?.tripId) {
        await persistActiveTripState({
          tripId: ack.tripId,
          driverUid: auth.currentUser?.uid,
          trackedKm: 0,
          lastCoord: { latitude: pos.coords.latitude, longitude: pos.coords.longitude },
          lastBackgroundPingAt: Date.now()
        });
        await startBackgroundLocationUpdatesIfPermitted();
      }
    }
  });
}

function haversineKm(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const R = 6371;
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLng = ((b.longitude - a.longitude) * Math.PI) / 180;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos((a.latitude * Math.PI) / 180) * Math.cos((b.latitude * Math.PI) / 180) * sinLng * sinLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export type JourneyMode = "morning" | "evening";
export type JourneyStatus = "idle" | "active" | "completed";
export type LocationPermission = "unknown" | "foreground" | "background" | "denied";

export type DriverStop = {
  id: string;
  name: string;
  eta: string;
  landmark: string;
};

export type DriverProfile = {
  name: string;
  employeeId: string;
  phone: string;
  licenseNo: string;
  licenseExpiry: string;
  busNo: string;
  busModel: string;
  routeName: string;
  routeCode: string;
  capacity: number;
  routeKm: number;
};

export type DriverAttendance = {
  marked: boolean;
  at: string | null;
  confidence: number | null;
};

export type DriverJourney = {
  status: JourneyStatus;
  mode: JourneyMode;
  tripId: string | null;
  startedAt: number | null;
  endedAt: number | null;
  nextStopIndex: number;
  counts: Record<string, number>;
};

export type DriverLocationState = {
  permission: LocationPermission;
  precise: boolean;
  coords: { latitude: number; longitude: number } | null;
  accuracy: number | null;
  speed: number | null;
  lastFixAt: number | null;
  error: string | null;
};

type DriverContextValue = {
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  profile: DriverProfile;
  stops: DriverStop[];
  mode: DriverTripMode;
  attendance: DriverAttendance;
  journey: DriverJourney;
  location: DriverLocationState;
  now: number;
  distanceKm: number;
  totalStudents: number;
  autoTracking: AutoBusTrackingSettings;
  isHolidayToday: boolean;
  markAttendance: () => Promise<boolean>;
  startJourney: (mode: JourneyMode) => Promise<boolean>;
  endJourney: () => Promise<boolean>;
  completeStop: (stopId: string, count: number) => Promise<boolean>;
  requestLocation: () => Promise<{ permission: "background" | "foreground" | "denied"; precise: boolean }>;
  refreshLocationPermission: () => Promise<void>;
  openSettings: () => void;
  resetDemo: () => void;
};

const EMPTY_PROFILE: DriverProfile = {
  name: "",
  employeeId: "",
  phone: "",
  licenseNo: "",
  licenseExpiry: "",
  busNo: "",
  busModel: "",
  routeName: "",
  routeCode: "",
  capacity: 0,
  routeKm: 0
};

const INITIAL_ATTENDANCE: DriverAttendance = {
  marked: false,
  at: null,
  confidence: null
};

const INITIAL_JOURNEY: DriverJourney = {
  status: "idle",
  mode: "morning",
  tripId: null,
  startedAt: null,
  endedAt: null,
  nextStopIndex: 0,
  counts: {}
};

const INITIAL_LOCATION: DriverLocationState = {
  permission: "unknown",
  precise: false,
  coords: null,
  accuracy: null,
  speed: null,
  lastFixAt: null,
  error: null
};

function toProfile(assignment: DriverAssignment): DriverProfile {
  return {
    name: assignment.name,
    employeeId: assignment.employeeId ?? "",
    phone: assignment.phone ?? "",
    licenseNo: "",
    licenseExpiry: "",
    busNo: assignment.busNo,
    busModel: assignment.busModel,
    routeName: assignment.routeName,
    routeCode: assignment.routeCode ?? "",
    capacity: assignment.capacity,
    routeKm: assignment.routeKm ?? 0
  };
}

function toStops(assignment: DriverAssignment): DriverStop[] {
  return assignment.stops.map((stop) => ({
    id: String(stop.index),
    name: stop.name,
    eta: "",
    landmark: ""
  }));
}

function tripToJourney(trip: DriverTrip): DriverJourney {
  const parsed = trip.startedAt ? new Date(trip.startedAt).getTime() : NaN;
  return {
    status: "active",
    mode: trip.direction === "drop" ? "evening" : "morning",
    tripId: trip.id || null,
    startedAt: Number.isFinite(parsed) ? parsed : Date.now(),
    endedAt: null,
    nextStopIndex: 0,
    counts: {}
  };
}

const DriverContext = createContext<DriverContextValue | null>(null);

export function DriverDemoProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<DriverProfile>(EMPTY_PROFILE);
  const [stops, setStops] = useState<DriverStop[]>([]);
  const [mode, setMode] = useState<DriverTripMode>("daily");
  const [attendance, setAttendance] = useState<DriverAttendance>(INITIAL_ATTENDANCE);
  const [journey, setJourney] = useState<DriverJourney>(INITIAL_JOURNEY);
  const [location, setLocation] = useState<DriverLocationState>(INITIAL_LOCATION);
  const [now, setNow] = useState(Date.now());
  const [trackedKm, setTrackedKm] = useState(0);
  const [autoTracking, setAutoTracking] = useState<AutoBusTrackingSettings>(
    DEFAULT_SETTINGS.autoBusTracking ?? {
      enabled: true,
      morningStart: "06:30",
      morningEnd: "09:30",
      dropStart: "15:30",
      dropEnd: "18:30",
      minSpeedKmh: 12,
      idleStopMinutes: 15
    }
  );
  const [isHolidayToday, setIsHolidayToday] = useState(false);
  const keepAlive = useRef(true);
  const tripIdRef = useRef<string | null>(null);
  const lastLocationSentAt = useRef(0);
  const sendingLocationRef = useRef(false);
  const lastCoordRef = useRef<{ latitude: number; longitude: number } | null>(null);
  const startPromiseRef = useRef<Promise<DriverTrip> | null>(null);

  useEffect(() => {
    tripIdRef.current = journey.tripId;
    if (journey.status === "active" && journey.tripId) {
      void persistActiveTripState({
        tripId: journey.tripId,
        driverUid: auth.currentUser?.uid,
        trackedKm,
        lastCoord: lastCoordRef.current,
        lastBackgroundPingAt
      });
    } else if (journey.status !== "active") {
      void persistActiveTripState(null);
    }
  }, [journey.status, journey.tripId, trackedKm]);

  useEffect(() => {
    if (journey.status !== "active") return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [journey.status]);

  useEffect(() => {
    keepAlive.current = true;
    return () => {
      keepAlive.current = false;
    };
  }, []);

  const applyAssignment = useCallback((assignment: DriverAssignment) => {
    setProfile(toProfile(assignment));
    setStops(toStops(assignment));
    setMode(assignment.mode);
    if (assignment.autoTracking) setAutoTracking(assignment.autoTracking);
    setIsHolidayToday(assignment.isHolidayToday === true);
    if (assignment.todayAttendance?.marked && assignment.todayAttendance.checkInTime) {
      const parsed = new Date(assignment.todayAttendance.checkInTime);
      setAttendance({
        marked: true,
        at: Number.isNaN(parsed.getTime())
          ? assignment.todayAttendance.checkInTime
          : parsed.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }),
        confidence: null
      });
    }
    void saveStoredAutoConfig({
      driverUid: auth.currentUser?.uid,
      schoolCampus: assignment.schoolCampus,
      autoTracking: assignment.autoTracking,
      isHolidayToday: assignment.isHolidayToday
    });
    if (Platform.OS !== "web" && assignment.autoTracking?.enabled && assignment.schoolCampus) {
      void Location.getBackgroundPermissionsAsync()
        .then((bg) => {
          if (bg.status !== "granted" || !assignment.schoolCampus) return;
          return Location.startGeofencingAsync(DRIVER_CAMPUS_GEOFENCE_TASK, [
            {
              identifier: "school_campus",
              latitude: assignment.schoolCampus.latitude,
              longitude: assignment.schoolCampus.longitude,
              radius: Math.max(assignment.schoolCampus.radiusMeters || 150, 200),
              notifyOnEnter: true,
              notifyOnExit: true
            }
          ]);
        })
        .catch(() => undefined);
    }
  }, []);

  const applyActiveTrip = useCallback((trip: DriverTrip | null) => {
    if (!trip?.id) return;
    const next = tripToJourney(trip);
    setJourney((current) => {
      if (current.status === "active" && current.tripId === trip.id) return current;
      return {
        ...next,
        nextStopIndex: current.nextStopIndex,
        counts: current.counts
      };
    });
    setNow(Date.now());
    void getDriverTripDetail(trip.id)
      .then(({ stops: savedStops }) => {
        if (!keepAlive.current || !savedStops.length) return;
        const restoredCounts: Record<string, number> = {};
        let maxIdx = -1;
        for (const item of savedStops) {
          const idx = Number(item.stopIndex);
          if (!Number.isFinite(idx) || idx < 0) continue;
          const countVal = trip.direction === "drop" ? Number(item.alighted ?? 0) : Number(item.boarded ?? 0);
          restoredCounts[String(idx)] = countVal;
          if (idx > maxIdx) maxIdx = idx;
        }
        setJourney((current) => {
          if (current.tripId !== trip.id) return current;
          return {
            ...current,
            counts: { ...restoredCounts, ...current.counts },
            nextStopIndex: Math.max(current.nextStopIndex, maxIdx + 1)
          };
        });
      })
      .catch(() => undefined);
  }, []);

  const drainPendingOps = useCallback(async () => {
    const ops = await loadPendingDriverOps();
    if (ops.length === 0) return;
    const remaining: DriverPendingOp[] = [];
    let stopped = false;
    for (const op of ops) {
      if (stopped) {
        remaining.push(op);
        continue;
      }
      try {
        if (op.kind === "stop") {
          await saveDriverStop({
            tripId: op.tripId,
            stopIndex: op.stopIndex,
            stopName: op.stopName,
            boarded: op.boarded,
            alighted: op.alighted
          });
        } else {
          await completeDriverTrip(op.tripId);
          await clearDriverTrackingState();
        }
      } catch (err) {
        if (isDriverRetryableError(err)) {
          remaining.push(op);
          stopped = true;
        }
      }
    }
    await savePendingDriverOps(remaining);
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await drainPendingOps();
      const [assignment, activeTrip] = await Promise.all([
        getDriverAssignment(),
        getActiveDriverTrip().catch(() => null)
      ]);
      if (!keepAlive.current) return;
      applyAssignment(assignment);
      applyActiveTrip(activeTrip);
      void mobileCache.set("driver-assignment", assignment, 2).catch(() => undefined);
    } catch (err) {
      if (!keepAlive.current) return;
      setError(err instanceof Error ? err.message : "Unable to load driver assignment");
    } finally {
      if (keepAlive.current) setLoading(false);
    }
  }, [applyActiveTrip, applyAssignment, drainPendingOps]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [cached, persisted] = await Promise.all([
        mobileCache.get<DriverAssignment>("driver-assignment"),
        readPersistedTripState()
      ]);
      if (!cancelled && keepAlive.current && persisted && (!persisted.driverUid || persisted.driverUid === auth.currentUser?.uid)) {
        if (typeof persisted.trackedKm === "number" && persisted.trackedKm > 0) {
          setTrackedKm(persisted.trackedKm);
        }
        if (persisted.lastCoord) {
          lastCoordRef.current = persisted.lastCoord;
        }
      }
      if (cancelled || !keepAlive.current) return;
      if (cached) {
        applyAssignment(cached);
        setLoading(false);
      }
      try {
        await drainPendingOps();
      const [assignment, activeTrip] = await Promise.all([
          getDriverAssignment(),
          getActiveDriverTrip().catch(() => null)
        ]);
        if (cancelled || !keepAlive.current) return;
        applyAssignment(assignment);
        applyActiveTrip(activeTrip);
        setError(null);
        void mobileCache.set("driver-assignment", assignment, 2).catch(() => undefined);
      } catch (err) {
        if (cancelled || !keepAlive.current) return;
        if (!cached) {
          setError(err instanceof Error ? err.message : "Unable to load driver assignment");
        }
      } finally {
        if (!cancelled && keepAlive.current) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [applyActiveTrip, applyAssignment, drainPendingOps]);

  const refreshLocationPermission = useCallback(async () => {
    try {
      const foreground = await Location.getForegroundPermissionsAsync();
      const precise = hasPrecisePermission(foreground);
      let permission: LocationPermission =
        foreground.status === "granted"
          ? "foreground"
          : foreground.status === "denied"
            ? "denied"
            : "unknown";

      if (permission === "foreground" && Platform.OS !== "web") {
        const background = await Location.getBackgroundPermissionsAsync();
        if (background.status === "granted") permission = "background";
      }

      const servicesEnabled = Platform.OS === "web" ? true : await Location.hasServicesEnabledAsync().catch(() => true);
      const nextError = !servicesEnabled
        ? "Device GPS is turned off. Enable Location services in phone settings."
        : foreground.status === "granted" && !precise
          ? "Precise location is off. Turn on Precise location in phone settings."
          : null;

      if (keepAlive.current) {
        setLocation((current) => ({
          ...current,
          permission,
          precise,
          error: nextError ?? (current.error?.startsWith("Waiting for precise") ? current.error : null)
        }));
      }
    } catch {
      if (keepAlive.current) {
        setLocation((current) => ({ ...current, permission: "unknown", precise: false }));
      }
    }
  }, []);

  useEffect(() => {
    void refreshLocationPermission();
  }, [refreshLocationPermission]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void refreshLocationPermission();
        void drainPendingOps();
      }
    });
    return () => subscription.remove();
  }, [drainPendingOps, refreshLocationPermission]);

  const requestLocation = useCallback(async (): Promise<{ permission: "background" | "foreground" | "denied"; precise: boolean }> => {
    try {
      const servicesEnabled = Platform.OS === "web" ? true : await Location.hasServicesEnabledAsync().catch(() => true);
      if (!servicesEnabled) {
        setLocation((current) => ({
          ...current,
          permission: "denied",
          precise: false,
          error: "Device GPS is turned off. Turn on Location in phone settings."
        }));
        return { permission: "denied", precise: false };
      }

      const foreground = await Location.requestForegroundPermissionsAsync();
      if (foreground.status !== "granted") {
        setLocation((current) => ({
          ...current,
          permission: "denied",
          precise: false,
          error: "Location is required to start a bus journey."
        }));
        return { permission: "denied", precise: false };
      }

      const precise = hasPrecisePermission(foreground);
      let permission: "background" | "foreground" = "foreground";
      if (Platform.OS !== "web") {
        try {
          const background = await Location.requestBackgroundPermissionsAsync();
          if (background.status === "granted") permission = "background";
        } catch {
          permission = "foreground";
        }
      }

      setLocation((current) => ({
        ...current,
        permission,
        precise,
        error: !precise
          ? "Precise location is required. Enable Precise location in phone settings."
          : permission === "foreground"
            ? "Choose Allow all the time in phone settings so tracking continues with the screen off."
            : null
      }));
      return { permission, precise };
    } catch {
      setLocation((current) => ({
        ...current,
        permission: "denied",
        precise: false,
        error: "Could not access location. Open phone settings and allow precise location."
      }));
      return { permission: "denied", precise: false };
    }
  }, []);

  const openSettings = useCallback(() => {
    void Linking.openSettings();
  }, []);

  useEffect(() => {
    if (journey.status !== "active") {
      if (Platform.OS !== "web") {
        void Location.hasStartedLocationUpdatesAsync(DRIVER_LOCATION_TASK)
          .then((started) => {
            if (started) return Location.stopLocationUpdatesAsync(DRIVER_LOCATION_TASK);
          })
          .catch(() => undefined);
      }
      return;
    }
    let subscription: Location.LocationSubscription | null = null;
    let cancelled = false;

    void (async () => {
      try {
        const foreground = await Location.getForegroundPermissionsAsync();
        if (cancelled || foreground.status !== "granted") return;

        const publish = (position: Location.LocationObject) => {
          if (!keepAlive.current) return;
          const { latitude, longitude, accuracy, speed, heading } = position.coords;
          const mocked = (position as { mocked?: boolean }).mocked === true;
          const precise = isPreciseFix(position);

          if (mocked) {
            setLocation((current) => ({
              ...current,
              accuracy: accuracy ?? null,
              error: "Mock location detected. Disable mock GPS apps to share bus location."
            }));
            return;
          }

          if (!precise) {
            setLocation((current) => ({
              ...current,
              accuracy: accuracy ?? null,
              error:
                accuracy != null
                  ? `Waiting for precise GPS fix (±${Math.round(accuracy)}m; needs ≤${PRECISE_ACCURACY_MAX_METERS}m).`
                  : "Waiting for precise GPS signal."
            }));
            return;
          }

          const prevCoord = lastCoordRef.current;
          const nextCoord = { latitude, longitude };
          if (prevCoord) {
            const delta = haversineKm(prevCoord, nextCoord);
            if (delta >= 0.015 && delta <= 5) {
              setTrackedKm((km) => Math.round((km + delta) * 100) / 100);
            }
          }
          lastCoordRef.current = nextCoord;

          setLocation((current) => ({
            ...current,
            permission: current.permission === "background" ? "background" : "foreground",
            precise: true,
            coords: nextCoord,
            accuracy: accuracy ?? null,
            speed: speed ?? null,
            lastFixAt: Date.now(),
            error: null
          }));

          const nowMs = Date.now();
          if (sendingLocationRef.current || nowMs - lastLocationSentAt.current < FOREGROUND_PING_INTERVAL_MS) return;
          sendingLocationRef.current = true;
          void sendDriverLocation({
            latitude,
            longitude,
            accuracy: accuracy ?? null,
            speed: speed ?? null,
            heading: heading ?? null,
            tripId: tripIdRef.current,
            isMockLocation: false
          })
            .then(() => {
              lastLocationSentAt.current = Date.now();
              lastBackgroundPingAt = lastLocationSentAt.current;
            })
            .catch(() => undefined)
            .finally(() => {
              sendingLocationRef.current = false;
            });
        };

        subscription = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.BestForNavigation,
            timeInterval: 15000,
            distanceInterval: 15
          },
          publish
        );

        if (Platform.OS !== "web") {
          const background = await Location.getBackgroundPermissionsAsync().catch(() => ({ status: "undetermined" }));
          if (!cancelled && background.status === "granted") {
            const started = await Location.hasStartedLocationUpdatesAsync(DRIVER_LOCATION_TASK).catch(() => false);
            if (!started) {
              await Location.startLocationUpdatesAsync(DRIVER_LOCATION_TASK, {
                accuracy: Location.Accuracy.BestForNavigation,
                timeInterval: 15000,
                distanceInterval: 15,
                deferredUpdatesInterval: 15000,
                pausesUpdatesAutomatically: false,
                showsBackgroundLocationIndicator: true,
                activityType: Location.ActivityType.AutomotiveNavigation,
                foregroundService: {
                  notificationTitle: "NarayanaOS Bus Tracking",
                  notificationBody: "Sharing precise live bus location with the screen off.",
                  notificationColor: "#3033a1",
                  killServiceOnDestroy: false
                }
              }).catch(() => undefined);
            }
          }
        }

        // Don't leave the card on "GPS pending" until the first interval tick.
        void Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.BestForNavigation })
          .then(publish)
          .catch(() => undefined);
      } catch {
        // The UI keeps showing the permission card and the driver can retry.
      }
    })();

    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, [journey.status]);

  const markAttendance = useCallback(async () => {
    try {
      const res = await markDriverAttendance(
        location.coords
          ? {
              latitude: location.coords.latitude,
              longitude: location.coords.longitude,
              accuracyMeters: location.accuracy ?? undefined
            }
          : undefined
      );
      const at = res.checkInTime ? new Date(res.checkInTime) : new Date();
      setAttendance({
        marked: true,
        at: Number.isNaN(at.getTime())
          ? new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })
          : at.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }),
        confidence: null
      });
      setError(null);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not mark driver attendance.");
      return false;
    }
  }, [location.accuracy, location.coords]);

  const startJourney = useCallback(async (nextMode: JourneyMode) => {
    setError(null);
    setTrackedKm(0);
    lastCoordRef.current = null;
    lastLocationSentAt.current = 0;
    const startedAt = Date.now();
    setNow(startedAt);
    setJourney({
      status: "active",
      mode: nextMode,
      tripId: null,
      startedAt,
      endedAt: null,
      nextStopIndex: 0,
      counts: {}
    });

    const request = startDriverTrip(nextMode === "morning" ? "pickup" : "drop");
    startPromiseRef.current = request;
    try {
      const trip = await request;
      if (keepAlive.current) {
        // The API may have resumed an already-open trip (lost response / app
        // restart). Adopt its real start time and direction instead of only
        // storing the id, otherwise the timer and mode can disagree with the
        // trip the server is actually tracking.
        if (trip.id) {
          applyActiveTrip({ ...trip, status: "active" });
        } else {
          setJourney((current) =>
            current.status === "active" ? { ...current, tripId: null } : current
          );
        }
      }
      return true;
    } catch (err) {
      // A trip may already be open from an earlier app session. Adopt it
      // instead of dropping back to idle and leaving GPS stopped.
      const activeTrip = await getActiveDriverTrip().catch(() => null);
      if (keepAlive.current && activeTrip) {
        applyActiveTrip(activeTrip);
        setError(null);
        return true;
      }
      if (keepAlive.current) {
        setJourney(INITIAL_JOURNEY);
        setError(err instanceof Error ? err.message : "Unable to start trip");
      }
      return false;
    } finally {
      startPromiseRef.current = null;
    }
  }, [applyActiveTrip]);

  const endJourney = useCallback(async () => {
    let tripId = journey.tripId;
    if (!tripId && startPromiseRef.current) {
      try {
        const trip = await startPromiseRef.current;
        tripId = trip.id || null;
      } catch {
        return false;
      }
    }
    if (!tripId) return false;

    // Functional rollback below avoids restoring stale state.
    setJourney((current) => ({
      ...current,
      status: "completed",
      endedAt: Date.now()
    }));
    try {
      await drainPendingOps();
      await completeDriverTrip(tripId);
      await clearDriverTrackingState();
      return true;
    } catch (err) {
      if (isDriverRetryableError(err)) {
        const pending = await loadPendingDriverOps();
        await savePendingDriverOps([
          ...pending.filter((op) => !(op.kind === "complete" && op.tripId === tripId)),
          { kind: "complete", tripId }
        ]);
        await persistActiveTripState(null);
        setError("Offline — trip end queued and will sync when signal returns.");
        return true;
      }
      setJourney((current) => ({ ...current, status: "active", endedAt: null }));
      setError(err instanceof Error ? err.message : "Unable to end trip");
      return false;
    }
  }, [drainPendingOps, journey.tripId]);

  const completeStop = useCallback(async (stopId: string, count: number) => {
    let tripId = journey.tripId;
    if (!tripId && startPromiseRef.current) {
      try {
        const trip = await startPromiseRef.current;
        tripId = trip.id || null;
      } catch {
        return false;
      }
    }
    if (!tripId || journey.status !== "active") return false;
    const index = stops.findIndex((stop) => stop.id === stopId);
    if (index < 0) return false;
    const stop = stops[index];
    const safeCount = Math.max(0, Math.round(count));
    const boarded = journey.mode === "morning" ? safeCount : 0;
    const alighted = journey.mode === "morning" ? 0 : safeCount;

    setError(null);
    try {
      await saveDriverStop({
        tripId,
        stopIndex: index,
        stopName: stop.name,
        boarded,
        alighted
      });
      setJourney((current) => ({
        ...current,
        counts: { ...current.counts, [stopId]: safeCount },
        nextStopIndex: Math.max(current.nextStopIndex, index + 1)
      }));
      return true;
    } catch (err) {
      if (isDriverRetryableError(err)) {
        const pending = await loadPendingDriverOps();
        const withoutSameStop = pending.filter(
          (op) => !(op.kind === "stop" && op.tripId === tripId && op.stopIndex === index)
        );
        await savePendingDriverOps([
          ...withoutSameStop,
          { kind: "stop", tripId, stopId, stopIndex: index, stopName: stop.name, boarded, alighted, count: safeCount }
        ]);
        setJourney((current) => ({
          ...current,
          counts: { ...current.counts, [stopId]: safeCount },
          nextStopIndex: Math.max(current.nextStopIndex, index + 1)
        }));
        setError("Weak signal — stop count saved locally and will sync automatically.");
        return true;
      }
      setError(err instanceof Error ? err.message : "Unable to save stop count");
      return false;
    }
  }, [journey.mode, journey.status, journey.tripId, stops]);

  const resetDemo = useCallback(() => {
    setAttendance(INITIAL_ATTENDANCE);
    setJourney(INITIAL_JOURNEY);
    setLocation((current) => ({ ...current, error: null }));
    void refresh();
  }, [refresh]);

  const totalStudents = useMemo(
    () => Object.values(journey.counts).reduce((sum, value) => sum + value, 0),
    [journey.counts]
  );

  const distanceKm = useMemo(() => {
    if (trackedKm > 0) return Math.round(trackedKm * 10) / 10;
    if (stops.length === 0) return 0;
    return Math.round((profile.routeKm * (journey.nextStopIndex / stops.length)) * 10) / 10;
  }, [journey.nextStopIndex, profile.routeKm, stops.length, trackedKm]);

  useEffect(() => {
    const attemptWakeOrAuto = async (triggerSource: "admin_wake" | "auto_schedule") => {
      if (Platform.OS === "web" || tripIdRef.current) return;
      const services = await Location.hasServicesEnabledAsync().catch(() => false);
      if (!services) {
        if (triggerSource === "admin_wake") await reportDriverGpsStatus("gps_off");
        return;
      }
      const fg = await Location.getForegroundPermissionsAsync().catch(() => ({ status: "undetermined" }));
      if (fg.status !== "granted") {
        if (triggerSource === "admin_wake") await reportDriverGpsStatus("permission_denied");
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.BestForNavigation }).catch(() => null);
      if (!pos || !isPreciseFix(pos)) return;
      if (triggerSource === "auto_schedule") {
        const stored = await readStoredAutoConfig();
        const dir = getDutyWindowDirection(
          stored?.autoTracking ?? autoTracking,
          stored?.schoolCampus?.timezone ?? "Asia/Kolkata",
          stored?.isHolidayToday === true
        );
        const speedKmh = typeof pos.coords.speed === "number" && pos.coords.speed >= 0 ? pos.coords.speed * 3.6 : 0;
        if (!dir || speedKmh < (autoTracking.minSpeedKmh || 12)) return;
      }
      const ack = await sendDriverLocation({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracy: pos.coords.accuracy ?? null,
        speed: pos.coords.speed ?? null,
        heading: pos.coords.heading ?? null,
        autoStart: true,
        source: triggerSource
      }).catch(() => null);
      if (ack?.tripId && keepAlive.current) {
        applyActiveTrip({
          id: ack.tripId,
          direction: ack.direction === "drop" ? "drop" : "pickup",
          status: "active"
        });
      }
    };

    const wakeTimer = setTimeout(() => { void attemptWakeOrAuto("auto_schedule"); }, 1500);
    const notifSub = Notifications.addNotificationReceivedListener((n) => {
      if (n.request.content.data?.action === "bus_gps_wake") {
        void attemptWakeOrAuto("admin_wake");
      }
    });
    const respSub = Notifications.addNotificationResponseReceivedListener((r) => {
      if (r.notification.request.content.data?.action === "bus_gps_wake") {
        void attemptWakeOrAuto("admin_wake");
      }
    });
    return () => {
      clearTimeout(wakeTimer);
      notifSub.remove();
      respSub.remove();
    };
  }, [applyActiveTrip, autoTracking]);

  const value = useMemo<DriverContextValue>(
    () => ({
      loading,
      error,
      refresh,
      profile,
      stops,
      mode,
      attendance,
      journey,
      location,
      now,
      distanceKm,
      totalStudents,
      autoTracking,
      isHolidayToday,
      markAttendance,
      startJourney,
      endJourney,
      completeStop,
      requestLocation,
      refreshLocationPermission,
      openSettings,
      resetDemo
    }),
    [
      loading,
      error,
      refresh,
      profile,
      stops,
      mode,
      attendance,
      journey,
      location,
      now,
      distanceKm,
      totalStudents,
      autoTracking,
      isHolidayToday,
      markAttendance,
      startJourney,
      endJourney,
      completeStop,
      requestLocation,
      refreshLocationPermission,
      openSettings,
      resetDemo
    ]
  );

  return <DriverContext.Provider value={value}>{children}</DriverContext.Provider>;
}

export function useDriverDemo() {
  const context = useContext(DriverContext);
  if (!context) {
    throw new Error("useDriverDemo must be used inside DriverDemoProvider");
  }
  return context;
}
