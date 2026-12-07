import { NextResponse } from "next/server";
import { faceAttendanceSettingsSchema } from "@sri-narayana/shared";
import { adminDb, verifyBearerToken } from "@/lib/firebaseAdmin";
import { requirePermission } from "@/lib/apiUtils";
import { getFaceAttendanceSettings, normalizeFaceAttendanceSettings } from "@/lib/faceAttendance";
import { invalidateSchoolSettingsCache } from "@/lib/firestoreServer";
import { getPortalConfigServer, setPortalConfigServerCache } from "@/lib/portalConfigServer";
import { normalizePortalConfig } from "@/lib/portalConfig";

export async function GET(req: Request) {
  const decodedToken = await verifyBearerToken(req);
  if (!decodedToken) {
    return NextResponse.json({ ok: false, error: "Authentication required" }, { status: 401 });
  }
  const faceAttendance = await getFaceAttendanceSettings();
  return NextResponse.json({ ok: true, faceAttendance });
}

export async function PATCH(req: Request) {
  const decodedToken = await requirePermission(req, "settings.edit");
  if (!decodedToken) {
    return NextResponse.json({ ok: false, error: "Settings edit permission required" }, { status: 403 });
  }

  try {
    const input = faceAttendanceSettingsSchema.parse(await req.json());
    const faceAttendance = normalizeFaceAttendanceSettings(input);
    const db = adminDb();
    const currentPortals = await getPortalConfigServer();
    const nextPortals = normalizePortalConfig({
      ...currentPortals,
      attendanceSources: {
        ...currentPortals.attendanceSources,
        faceAttendance: faceAttendance.enabled
      }
    });

    await Promise.all([
      db.collection("settings").doc("school").set({ faceAttendance }, { merge: true }),
      db.collection("settings").doc("portals").set({ attendanceSources: nextPortals.attendanceSources }, { merge: true })
    ]);
    invalidateSchoolSettingsCache();
    setPortalConfigServerCache(nextPortals);
    return NextResponse.json({ ok: true, faceAttendance });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to save face attendance settings";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
