import { NextResponse } from "next/server";
import { leaveRequestCreateSchema } from "@sri-narayana/shared";
import { adminDb } from "@/lib/firebaseAdmin";
import { requireAuthenticated, resolveRole, serializeDoc } from "@/lib/apiUtils";
import { checkRateLimit } from "@/lib/quota/rateLimiter";
import { sendTelegramApprovalAlert } from "@/lib/telegram/telegramBot";
import { formatRequesterWithRole } from "@/lib/telegram/telegramFormatting";
import { notifyManagementUpdate } from "@/lib/push/sendPush";

async function getTeacherForToken(uid: string, teacherId?: unknown) {
  const db = adminDb();
  const resolvedTeacherId = typeof teacherId === "string" ? teacherId : "";
  if (resolvedTeacherId) {
    const teacherDoc = await db.collection("teachers").doc(resolvedTeacherId).get();
    if (teacherDoc.exists) return { id: teacherDoc.id, data: teacherDoc.data() ?? {} };
  }

  const snapshot = await db.collection("teachers").where("uid", "==", uid).limit(1).get();
  const doc = snapshot.docs[0];
  return doc ? { id: doc.id, data: doc.data() } : null;
}

export async function GET(req: Request) {
  try {
    const decodedToken = await requireAuthenticated(req);
    const role = decodedToken ? await resolveRole(decodedToken) : undefined;
    if (!decodedToken || role !== "teacher") {
      return NextResponse.json({ ok: false, error: "Teacher access required" }, { status: 403 });
    }

    const teacher = await getTeacherForToken(decodedToken.uid, decodedToken.teacherId);
    if (!teacher) {
      return NextResponse.json({ ok: false, error: "Teacher profile not found" }, { status: 404 });
    }

    const snapshot = await adminDb()
      .collection("leave_requests")
      .where("teacherId", "==", teacher.id)
      .limit(50)
      .get();

    const requests = snapshot.docs
      .map((doc) => serializeDoc(doc))
      .sort((a, b) => String(b.requestedAt ?? "").localeCompare(String(a.requestedAt ?? "")));
    return NextResponse.json({ ok: true, requests });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load leave requests";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}

export async function POST(req: Request) {
  try {
    const decodedToken = await requireAuthenticated(req);
    const role = decodedToken ? await resolveRole(decodedToken) : undefined;
    if (!decodedToken || role !== "teacher") {
      return NextResponse.json({ ok: false, error: "Teacher access required" }, { status: 403 });
    }

    // 20 submissions/min per teacher — blocks request spam.
    const limit = await checkRateLimit({ key: `leave_submit:${decodedToken.uid}`, maxRequests: 20, windowMinutes: 1 });
    if (!limit.allowed) return NextResponse.json({ ok: false, error: "Too many requests" }, { status: 429 });

    const teacher = await getTeacherForToken(decodedToken.uid, decodedToken.teacherId);
    if (!teacher) {
      return NextResponse.json({ ok: false, error: "Teacher profile not found" }, { status: 404 });
    }

    const parsed = leaveRequestCreateSchema.parse(await req.json());
    const requestedAt = new Date().toISOString();
    const teacherData = teacher.data;
    const requestRef = adminDb().collection("leave_requests").doc();

    await adminDb().runTransaction(async (transaction) => {
      transaction.set(requestRef, {
        teacherId: teacher.id,
        teacherUid: decodedToken.uid,
        teacherName: String(teacherData.fullName ?? ""),
        employeeId: String(teacherData.employeeId ?? ""),
        startDate: parsed.startDate,
        endDate: parsed.endDate,
        reason: parsed.reason,
        status: "pending",
        requestedAt,
        attendanceUpdated: false
      });
      transaction.set(adminDb().collection("admin_notifications").doc(), {
        type: "leave_request",
        title: "Leave request",
        message: `${String(teacherData.fullName ?? teacher.id)} requested leave from ${parsed.startDate} to ${parsed.endDate}.`,
        relatedCollection: "leave_requests",
        relatedId: requestRef.id,
        status: "open",
        createdAt: requestedAt
      });
    });

    const teacherLabel = String(teacherData.fullName || teacherData.employeeId || "Teacher").trim();
    await sendTelegramApprovalAlert({
      source: "leave_request",
      sourceId: requestRef.id,
      category: "leave_request",
      title: `Leave Request — ${teacherLabel}`,
      requestedBy: formatRequesterWithRole(teacherLabel, "teacher"),
      description: parsed.reason,
      details: [`Dates: ${parsed.startDate} to ${parsed.endDate}`]
    });

    await notifyManagementUpdate({
      title: "New Leave Request",
      body: `${teacherLabel} requested leave (${parsed.startDate} to ${parsed.endDate}).`,
      category: "approval",
      soundType: "alert",
      routeSuffix: "/approvals"
    });

    return NextResponse.json({ ok: true, requestId: requestRef.id, message: "Leave request sent to admin." });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to submit leave request";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
