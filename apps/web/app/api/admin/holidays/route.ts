import { FieldValue } from "firebase-admin/firestore";
import type { Holiday } from "@sri-narayana/shared";
import { adminDb } from "@/lib/firebaseAdmin";
import { requireAdmin, requireAdminOrPrincipal, serializeDoc, json } from "@/lib/apiUtils";
import {
  getAllParentUids,
  getAllStaffAlertUids,
  notifyManagementUpdate,
  sendPushToUsers
} from "@/lib/push/sendPush";

export async function GET(req: Request) {
  try {
    const decodedToken = await requireAdminOrPrincipal(req);
    if (!decodedToken) return json({ ok: false, error: "Admin access required" }, { status: 403 });

    const snapshot = await adminDb().collection("holidays").orderBy("date", "desc").limit(100).get();
    return json({ ok: true, holidays: snapshot.docs.map((doc) => serializeDoc<Holiday>(doc)) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load holidays";
    return json({ ok: false, error: message }, { status: 400 });
  }
}

export async function POST(req: Request) {
  try {
    const decodedToken = await requireAdmin(req);
    if (!decodedToken) return json({ ok: false, error: "Admin access required" }, { status: 403 });

    const body = await req.json();
    const title = String(body.title ?? "").trim();
    const date = String(body.date ?? "").trim();
    const type = String(body.type ?? "school").trim();
    if (!title || !date) throw new Error("Holiday title and date are required.");
    if (!["public", "school", "exam", "other"].includes(type)) throw new Error("Invalid holiday type.");

    const docRef = adminDb().collection("holidays").doc(`holiday_${date}`);
    await docRef.set({ title, date, type, createdAt: FieldValue.serverTimestamp() }, { merge: true });

    const bodyText = `${title} (${date})`;
    const [parentUids, staffUids] = await Promise.all([getAllParentUids(), getAllStaffAlertUids()]);
    await Promise.all([
      sendPushToUsers(parentUids, {
        title: "School Holiday",
        body: bodyText,
        category: "notices",
        soundType: "alert",
        route: "/parent/calendar"
      }),
      sendPushToUsers(staffUids, {
        title: "School Holiday",
        body: bodyText,
        category: "notices",
        soundType: "alert",
        route: "/teacher"
      }),
      notifyManagementUpdate({
        title: "School Holiday Added",
        body: bodyText,
        category: "notices",
        soundType: "alert",
        routeSuffix: "/holidays"
      })
    ]);

    return json({ ok: true, holiday: { id: docRef.id, title, date, type }, message: "Holiday saved." });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to save holiday";
    return json({ ok: false, error: message }, { status: 400 });
  }
}

