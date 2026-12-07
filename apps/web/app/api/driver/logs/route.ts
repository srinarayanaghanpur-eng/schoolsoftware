import { FieldValue } from "firebase-admin/firestore";
import {
  dailyKmLogCreateSchema,
  fuelLogCreateSchema,
  leaveRequestCreateSchema
} from "@sri-narayana/shared";
import { adminDb } from "@/lib/firebaseAdmin";
import { enforceBodyLimit, errorMessage, json, requireDriver, serializeDoc } from "@/lib/apiUtils";
import { DriverAssignmentError, resolveDriverAssignment } from "@/lib/driverAdmin";
import { requirePortalFeature } from "@/lib/portalConfigServer";
import { notifyManagementUpdate } from "@/lib/push/sendPush";
import { checkRateLimit } from "@/lib/quota/rateLimiter";
import { sendTelegramApprovalAlert } from "@/lib/telegram/telegramBot";
import { formatRequesterWithRole } from "@/lib/telegram/telegramFormatting";

export const dynamic = "force-dynamic";

function isDriverVisibleNotice(notice: Record<string, unknown>): boolean {
  const roles = Array.isArray(notice.audienceRoles)
    ? notice.audienceRoles.map((r) => String(r).toLowerCase().trim()).filter(Boolean)
    : [];
  if (roles.length === 0) return true;
  return roles.some((r) => r === "all" || r === "everyone" || r === "staff" || r === "driver" || r === "drivers");
}

export async function GET(req: Request) {
  const token = await requireDriver(req);
  if (!token) return json({ ok: false, error: "Driver access required" }, { status: 403 });
  const disabled = await requirePortalFeature((c) => c.portals.driverPortal && c.modules.transport, "Driver portal is disabled.");
  if (disabled) return disabled;

  try {
    const { driver, vehicle } = await resolveDriverAssignment(token.uid);
    const db = adminDb();

    const [fuelSnap, kmSnap, leaveSnap, noticesSnap] = await Promise.all([
      db.collection("fuel_logs").where("vehicleId", "==", vehicle.id).limit(40).get(),
      db.collection("daily_km_logs").where("vehicleId", "==", vehicle.id).limit(40).get(),
      db.collection("leave_requests").where("teacherUid", "==", token.uid).limit(30).get(),
      db.collection("notices").orderBy("createdAt", "desc").limit(30).get()
    ]);

    const fuelLogs = fuelSnap.docs
      .map((d) => serializeDoc(d))
      .sort((a, b) => String(b.date ?? "").localeCompare(String(a.date ?? "")));
    const dailyKmLogs = kmSnap.docs
      .map((d) => serializeDoc(d))
      .sort((a, b) => String(b.date ?? "").localeCompare(String(a.date ?? "")));
    const leaves = leaveSnap.docs
      .map((d) => serializeDoc(d))
      .sort((a, b) => String(b.requestedAt ?? "").localeCompare(String(a.requestedAt ?? "")));
    const notices = noticesSnap.docs
      .map((d) => serializeDoc(d))
      .filter((n) => isDriverVisibleNotice(n as Record<string, unknown>))
      .slice(0, 20);

    return json({
      ok: true,
      vehicle: { id: vehicle.id, regNo: vehicle.regNo, model: vehicle.model ?? "" },
      driver: { id: driver.id, name: driver.name },
      fuelLogs,
      dailyKmLogs,
      leaves,
      notices
    });
  } catch (error) {
    if (error instanceof DriverAssignmentError) {
      return json({ ok: false, error: error.message }, { status: error.status });
    }
    return json({ ok: false, error: errorMessage(error, "Unable to load driver logs") }, { status: 400 });
  }
}

export async function POST(req: Request) {
  const token = await requireDriver(req);
  if (!token) return json({ ok: false, error: "Driver access required" }, { status: 403 });
  const disabled = await requirePortalFeature((c) => c.portals.driverPortal && c.modules.transport, "Driver portal is disabled.");
  if (disabled) return disabled;

  const limit = await checkRateLimit({ key: `driver-logs:${token.uid}`, maxRequests: 25, windowMinutes: 1 });
  if (!limit.allowed) return json({ ok: false, error: "Too many requests" }, { status: 429 });

  const bodyLimit = enforceBodyLimit(req, 16 * 1024);
  if (bodyLimit) return bodyLimit;

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const kind = String(body.kind ?? "").trim();
    const { driver, vehicle } = await resolveDriverAssignment(token.uid);
    const db = adminDb();

    if (kind === "fuel") {
      const parsed = fuelLogCreateSchema.parse({ ...body, vehicleId: vehicle.id });
      const totalCost = Number((parsed.liters * parsed.costPerLiter).toFixed(2));
      const now = FieldValue.serverTimestamp();
      const ref = await db.collection("fuel_logs").add({
        ...parsed,
        vehicleId: vehicle.id,
        totalCost,
        driverId: driver.id,
        driverName: driver.name ?? "",
        submittedBy: token.uid,
        createdAt: now,
        updatedAt: now
      });
      await notifyManagementUpdate({
        title: "Fuel Log Submitted",
        body: `${driver.name || "Driver"} (${vehicle.regNo}) · ${parsed.liters}L · ₹${totalCost}`,
        soundType: "update",
        routeSuffix: "/transport"
      });
      return json({ ok: true, id: ref.id, totalCost, message: "Fuel log saved." });
    }

    if (kind === "km") {
      const parsed = dailyKmLogCreateSchema.parse({ ...body, vehicleId: vehicle.id });
      if (parsed.endOdometer < parsed.startOdometer) {
        return json({ ok: false, error: "End odometer must be >= start odometer" }, { status: 400 });
      }
      const kmRun = parsed.endOdometer - parsed.startOdometer;
      const now = FieldValue.serverTimestamp();
      const ref = await db.collection("daily_km_logs").add({
        ...parsed,
        vehicleId: vehicle.id,
        kmRun,
        driverId: driver.id,
        driverName: driver.name ?? "",
        submittedBy: token.uid,
        createdAt: now,
        updatedAt: now
      });
      await notifyManagementUpdate({
        title: "Daily KM Logged",
        body: `${driver.name || "Driver"} (${vehicle.regNo}) · ${kmRun} km on ${parsed.date}`,
        soundType: "update",
        routeSuffix: "/transport"
      });
      return json({ ok: true, id: ref.id, kmRun, message: "Daily KM log saved." });
    }

    if (kind === "leave") {
      const parsed = leaveRequestCreateSchema.parse(body);
      const requestedAt = new Date().toISOString();
      const requestRef = db.collection("leave_requests").doc();
      await db.runTransaction(async (transaction) => {
        transaction.set(requestRef, {
          teacherId: driver.id,
          teacherUid: token.uid,
          teacherName: String(driver.name ?? ""),
          employeeId: String(driver.employeeId ?? ""),
          staffRole: "driver",
          startDate: parsed.startDate,
          endDate: parsed.endDate,
          reason: parsed.reason,
          status: "pending",
          requestedAt,
          attendanceUpdated: false
        });
        transaction.set(db.collection("admin_notifications").doc(), {
          type: "leave_request",
          title: "Driver leave request",
          message: `${String(driver.name ?? driver.id)} (Driver) requested leave from ${parsed.startDate} to ${parsed.endDate}.`,
          relatedCollection: "leave_requests",
          relatedId: requestRef.id,
          status: "open",
          createdAt: requestedAt
        });
      });

      const driverLabel = String(driver.name || driver.employeeId || "Driver").trim();
      await sendTelegramApprovalAlert({
        source: "leave_request",
        sourceId: requestRef.id,
        category: "leave_request",
        title: `Driver Leave — ${driverLabel}`,
        requestedBy: formatRequesterWithRole(driverLabel, "driver"),
        description: parsed.reason,
        details: [`Dates: ${parsed.startDate} to ${parsed.endDate}`]
      });
      await notifyManagementUpdate({
        title: "New Driver Leave Request",
        body: `${driverLabel} requested leave (${parsed.startDate} to ${parsed.endDate}).`,
        category: "approval",
        soundType: "alert",
        routeSuffix: "/approvals"
      });
      return json({ ok: true, requestId: requestRef.id, message: "Leave request sent to admin." });
    }

    return json({ ok: false, error: "Invalid log kind" }, { status: 400 });
  } catch (error) {
    if (error instanceof DriverAssignmentError) {
      return json({ ok: false, error: error.message }, { status: error.status });
    }
    return json({ ok: false, error: errorMessage(error, "Unable to save driver entry") }, { status: 400 });
  }
}
