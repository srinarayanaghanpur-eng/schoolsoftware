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
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import {
  completeDriverTrip,
  getActiveDriverTrip,
  getDriverAssignment,
  getDriverTripDetail,
  saveDriverStop,
  sendDriverLocation,
  startDriverTrip,
  type DriverAssignment,
  type DriverTrip,
  type DriverTripMode
} from "@/lib/driverApi";
import { mobileCache } from "@/lib/cache/mobileCache";

const DRIVER_LOCATION_TASK = "narayana-driver-bus-location";
let lastBackgroundPingAt = 0;
let activeBackgroundTripId: string | null = null;

if (Platform.OS !== "web" && !TaskManager.isTaskDefined(DRIVER_LOCATION_TASK)) {
  TaskManager.defineTask(DRIVER_LOCATION_TASK, async ({ data, error }) => {
    if (error || !data) return;
    const locations = (data as { locations?: Location.LocationObject[] }).locations;
    const latest = Array.isArray(locations) && locations.length > 0 ? locations[locations.length - 1] : null;
    if (!latest?.coords) return;
    const nowMs = Date.now();
    if (nowMs - lastBackgroundPingAt < 25000) return;
    try {
      await sendDriverLocation({
        latitude: latest.coords.latitude,
        longitude: latest.coords.longitude,
        accuracy: latest.coords.accuracy ?? null,
        speed: latest.coords.speed ?? null,
        heading: latest.coords.heading ?? null,
        tripId: activeBackgroundTripId
      });
      lastBackgroundPingAt = Date.now();
    } catch {
      // Retry on next location fix since lastBackgroundPingAt was not updated.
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
  markAttendance: () => void;
  startJourney: (mode: JourneyMode) => Promise<boolean>;
  endJourney: () => Promise<boolean>;
  completeStop: (stopId: string, count: number) => Promise<boolean>;
  requestLocation: () => Promise<"background" | "foreground" | "denied">;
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
  const keepAlive = useRef(true);
  const tripIdRef = useRef<string | null>(null);
  const lastLocationSentAt = useRef(0);
  const sendingLocationRef = useRef(false);
  const lastCoordRef = useRef<{ latitude: number; longitude: number } | null>(null);
  const startPromiseRef = useRef<Promise<DriverTrip> | null>(null);

  useEffect(() => {
    tripIdRef.current = journey.tripId;
    activeBackgroundTripId = journey.status === "active" ? journey.tripId : null;
  }, [journey.status, journey.tripId]);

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

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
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
  }, [applyActiveTrip, applyAssignment]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const cached = await mobileCache.get<DriverAssignment>("driver-assignment");
      if (cancelled || !keepAlive.current) return;
      if (cached) {
        applyAssignment(cached);
        setLoading(false);
      }
      try {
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
  }, [applyActiveTrip, applyAssignment]);

  const refreshLocationPermission = useCallback(async () => {
    try {
      const foreground = await Location.getForegroundPermissionsAsync();
      let permission: LocationPermission =
        foreground.status === "granted"
          ? "foreground"
          : foreground.status === "denied"
            ? "denied"
            : "unknown";

      if (permission === "foreground" && Platform.OS === "android") {
        const background = await Location.getBackgroundPermissionsAsync();
        if (background.status === "granted") permission = "background";
      }

      if (keepAlive.current) {
        setLocation((current) => ({ ...current, permission }));
      }
    } catch {
      if (keepAlive.current) {
        setLocation((current) => ({ ...current, permission: "unknown" }));
      }
    }
  }, []);

  useEffect(() => {
    void refreshLocationPermission();
  }, [refreshLocationPermission]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refreshLocationPermission();
    });
    return () => subscription.remove();
  }, [refreshLocationPermission]);

  const requestLocation = useCallback(async (): Promise<"background" | "foreground" | "denied"> => {
    try {
      const foreground = await Location.requestForegroundPermissionsAsync();
      if (foreground.status !== "granted") {
        setLocation((current) => ({
          ...current,
          permission: "denied",
          error: "Location is required to start a bus journey."
        }));
        return "denied";
      }

      let permission: "background" | "foreground" = "foreground";
      if (Platform.OS === "android") {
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
        error:
          permission === "foreground"
            ? "Choose Allow all the time in phone settings so tracking continues with the screen off."
            : null
      }));
      return permission;
    } catch {
      setLocation((current) => ({
        ...current,
        permission: "denied",
        error: "Could not access location. Open phone settings and allow location."
      }));
      return "denied";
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
          const prevCoord = lastCoordRef.current;
          const nextCoord = { latitude, longitude };
          if (prevCoord && (accuracy == null || accuracy <= 60)) {
            const delta = haversineKm(prevCoord, nextCoord);
            if (delta >= 0.015 && delta <= 5) {
              setTrackedKm((km) => Math.round((km + delta) * 100) / 100);
            }
          }
          lastCoordRef.current = nextCoord;

          setLocation((current) => ({
            ...current,
            permission: current.permission === "background" ? "background" : "foreground",
            coords: nextCoord,
            accuracy: accuracy ?? null,
            speed: speed ?? null,
            lastFixAt: Date.now(),
            error: null
          }));

          const nowMs = Date.now();
          if (sendingLocationRef.current || nowMs - lastLocationSentAt.current < 30000) return;
          sendingLocationRef.current = true;
          void sendDriverLocation({
            latitude,
            longitude,
            accuracy: accuracy ?? null,
            speed: speed ?? null,
            heading: heading ?? null,
            tripId: tripIdRef.current
          })
            .then(() => {
              lastLocationSentAt.current = Date.now();
            })
            .catch(() => undefined)
            .finally(() => {
              sendingLocationRef.current = false;
            });
        };

        subscription = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.High,
            timeInterval: 30000,
            distanceInterval: 20
          },
          publish
        );

        if (Platform.OS !== "web") {
          const background = await Location.getBackgroundPermissionsAsync().catch(() => ({ status: "undetermined" }));
          if (!cancelled && background.status === "granted") {
            const started = await Location.hasStartedLocationUpdatesAsync(DRIVER_LOCATION_TASK).catch(() => false);
            if (!started) {
              await Location.startLocationUpdatesAsync(DRIVER_LOCATION_TASK, {
                accuracy: Location.Accuracy.High,
                timeInterval: 30000,
                distanceInterval: 20,
                deferredUpdatesInterval: 30000,
                pausesUpdatesAutomatically: false,
                foregroundService: {
                  notificationTitle: "NarayanaOS Bus Tracking",
                  notificationBody: "Sharing live bus location for your active trip.",
                  notificationColor: "#3033a1"
                }
              }).catch(() => undefined);
            }
          }
        }

        // Don't leave the card on "GPS pending" until the first interval tick.
        void Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High })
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

  const markAttendance = useCallback(() => {
    const at = new Date();
    setAttendance({
      marked: true,
      at: at.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }),
      confidence: null
    });
  }, []);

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

    const previous = journey;
    setJourney((current) => ({
      ...current,
      status: "completed",
      endedAt: Date.now()
    }));
    try {
      await completeDriverTrip(tripId);
      return true;
    } catch (err) {
      setJourney(previous);
      setError(err instanceof Error ? err.message : "Unable to end trip");
      return false;
    }
  }, [journey]);

  const completeStop = useCallback(async (stopId: string, count: number) => {
    const tripId = journey.tripId;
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
