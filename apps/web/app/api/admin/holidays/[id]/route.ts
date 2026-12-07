import { adminDb } from "@/lib/firebaseAdmin";
import { requireAdmin, json } from "@/lib/apiUtils";
import {
  getAllParentUids,
  getAllStaffAlertUids,
  notifyManagementUpdate,
  sendPushToUsers
} from "@/lib/push/sendPush";

// DELETE /api/admin/holidays/[id]
export async function DELETE(req: Request, { params }: { params: { id: string } }) {
  const decodedToken = await requireAdmin(req);
  if (!decodedToken) return json({ ok: false, error: "Admin access required" }, { status: 403 });
  try {
    const ref = adminDb().collection("holidays").doc(params.id);
    const snap = await ref.get();
    if (!snap.exists) return json({ ok: false, error: "Holiday not found" }, { status: 404 });
    const data = snap.data() as Record<string, unknown>;
    await ref.delete();

    const title = String(data.title || data.reason || "Holiday");
    const date = String(data.date || "");
    const bodyText = `${title}${date ? ` (${date})` : ""} has been removed.`;
    const [parentUids, staffUids] = await Promise.all([getAllParentUids(), getAllStaffAlertUids()]);
    await Promise.all([
      sendPushToUsers(parentUids, {
        title: "Holiday Removed",
        body: bodyText,
        category: "notices",
        soundType: "alert",
        route: "/parent/calendar"
      }),
      sendPushToUsers(staffUids, {
        title: "Holiday Removed",
        body: bodyText,
        category: "notices",
        soundType: "alert",
        route: "/teacher"
      }),
      notifyManagementUpdate({
        title: "Holiday Removed",
        body: bodyText,
        category: "notices",
        soundType: "alert",
        routeSuffix: "/holidays"
      })
    ]);

    return json({ ok: true });
  } catch (error) {
    return json({ ok: false, error: error instanceof Error ? error.message : "Failed" }, { status: 500 });
  }
}
