import { createAttendanceDocumentId, toDateKey } from "@sri-narayana/shared";
import { errorMessage, json, requireDriver } from "@/lib/apiUtils";
import { normalizeAutoBusTracking } from "@/lib/autoBusTracking";
import { getAttendanceRecord, getSchoolSettings, isHolidayDate } from "@/lib/firestoreServer";
import { requirePortalFeature } from "@/lib/portalConfigServer";
import {
  DriverAssignmentError,
  loadBaseline,
  resolveDriverAssignment,
  resolveDriverStaffDocId,
  routeStops
} from "@/lib/driverAdmin";

export async function GET(req: Request) {
  const token = await requireDriver(req);
  if (!token) return json({ ok: false, error: "Driver access required" }, { status: 403 });
  const disabled = await requirePortalFeature((c) => c.portals.driverPortal && c.modules.transport, "Driver portal is disabled.");
  if (disabled) return disabled;

  try {
    const [{ driver, vehicle, route, mode }, settings] = await Promise.all([
      resolveDriverAssignment(token.uid),
      getSchoolSettings()
    ]);
    const staffId = await resolveDriverStaffDocId(token.uid, driver.id, driver.employeeId);
    const todayKey = toDateKey(new Date(), settings.timezone || "Asia/Kolkata");
    const [baseline, holidayToday, todayRecord] = await Promise.all([
      loadBaseline(route.id),
      isHolidayDate(todayKey),
      getAttendanceRecord(createAttendanceDocumentId(staffId, todayKey)).catch(() => null)
    ]);
    const routeKm = route.km ?? route.totalKm;

    return json({
      ok: true,
      assignment: {
        driverId: driver.id,
        name: driver.name,
        employeeId: driver.employeeId,
        phone: driver.phone,
        vehicleId: vehicle.id,
        busNo: vehicle.regNo,
        busModel: vehicle.model ?? "",
        capacity: vehicle.capacity,
        routeId: route.id,
        routeName: route.name,
        routeCode: route.code ?? "",
        routeKm,
        mode,
        baselineDate: baseline?.baselineDate,
        stops: routeStops(route),
        schoolCampus: {
          latitude: settings.campusLatitude,
          longitude: settings.campusLongitude,
          radiusMeters: settings.geofenceRadiusMeters || 150,
          timezone: settings.timezone || "Asia/Kolkata"
        },
        autoTracking: normalizeAutoBusTracking(settings.autoBusTracking),
        isHolidayToday: holidayToday,
        todayAttendance: {
          marked: Boolean(todayRecord?.checkInTime),
          checkInTime: todayRecord?.checkInTime ?? null
        }
      }
    });
  } catch (error) {
    if (error instanceof DriverAssignmentError) {
      return json({ ok: false, error: error.message }, { status: error.status });
    }
    return json({ ok: false, error: errorMessage(error, "Unable to load assignment") }, { status: 400 });
  }
}
