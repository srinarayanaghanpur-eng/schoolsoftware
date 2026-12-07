import { leaveRequestReviewSchema } from "@sri-narayana/shared";
import { adminDb } from "@/lib/firebaseAdmin";
import { requireAdminOrPrincipal, serializeDoc, json } from "@/lib/apiUtils";
import { reviewLeaveRequest } from "@/lib/leaveReview";
import { syncTelegramApprovalCards } from "@/lib/telegram/telegramBot";
import { notifyManagementUpdate, sendPushToUsers } from "@/lib/push/sendPush";

export async function GET(req: Request) {
  try {
    // No leave.* permission keys exist yet; reviewers are role-gated.
    // The principal reviews teacher leave alongside admins.
    const decodedToken = await requireAdminOrPrincipal(req);
    if (!decodedToken) {
      return json({ ok: false, error: "Admin access required" }, { status: 403 });
    }

    const snapshot = await adminDb().collection("leave_requests").orderBy("requestedAt", "desc").limit(100).get();
    return json({ ok: true, requests: snapshot.docs.map((doc) => serializeDoc(doc)) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load leave requests";
    return json({ ok: false, error: message }, { status: 400 });
  }
}

export async function PATCH(req: Request) {
  try {
    const decodedToken = await requireAdminOrPrincipal(req);
    if (!decodedToken) {
      return json({ ok: false, error: "Admin access required" }, { status: 403 });
    }

    const body = await req.json();
    const requestId = String(body.requestId ?? "").trim();
    if (!requestId) {
      return json({ ok: false, error: "Request ID is required" }, { status: 400 });
    }

    const parsed = leaveRequestReviewSchema.parse(body);
    const result = await reviewLeaveRequest(adminDb(), requestId, parsed.status, parsed.adminNote ?? "", decodedToken.uid);
    if (!result.ok) {
      return json({ ok: false, error: result.error }, { status: 404 });
    }

    await syncTelegramApprovalCards({
      source: "leave_request",
      sourceId: requestId,
      decision: parsed.status,
      actorName: decodedToken.name ?? decodedToken.uid,
      channelLabel: "Web / Desktop ERP"
    });

    const dateSummary =
      result.startDate && result.endDate ? ` (${result.startDate} to ${result.endDate})` : "";
    const statusLabel = parsed.status === "approved" ? "Approved" : "Rejected";
    if (result.teacherUid) {
      await sendPushToUsers([result.teacherUid], {
        title: `Leave ${statusLabel}`,
        body: `Your leave request${dateSummary} was ${parsed.status}.${parsed.adminNote ? ` Note: ${parsed.adminNote}` : ""}`,
        category: "approval",
        soundType: "alert",
        route: result.staffRole === "driver" ? "/driver/logs" : "/teacher/leaves"
      });
    }
    await notifyManagementUpdate({
      title: `Leave ${statusLabel}`,
      body: `${result.teacherName || "Teacher"} leave request${dateSummary} was ${parsed.status}.`,
      category: "approval",
      soundType: "update",
      routeSuffix: "/approvals"
    });

    return json({ ok: true, message: `Leave request ${parsed.status}.` });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to update leave request";
    return json({ ok: false, error: message }, { status: 400 });
  }
}

