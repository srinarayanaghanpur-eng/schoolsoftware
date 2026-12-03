import { NextResponse } from "next/server";
import { employeeIdToInternalEmail, isValidRole, passwordResetRequestCreateSchema } from "@sri-narayana/shared";
import { adminDb } from "@/lib/firebaseAdmin";
import { enforceBodyLimit } from "@/lib/apiUtils";
import { checkRateLimit } from "@/lib/quota/rateLimiter";
import { verifyAppCheckRequest } from "@/lib/security/appCheckAndMfa";
import { sendTelegramApprovalAlert } from "@/lib/telegram/telegramBot";
import { formatRequesterWithRole } from "@/lib/telegram/telegramFormatting";

const GENERIC_SUCCESS = "If an account exists for this Login ID, a password request has been sent to admin.";

export async function POST(req: Request) {
  try {
    const appCheck = await verifyAppCheckRequest(req);
    if (!appCheck.ok) {
      return NextResponse.json({ ok: false, error: appCheck.error }, { status: appCheck.status });
    }

    const tooLarge = enforceBodyLimit(req, 16 * 1024);
    if (tooLarge) return tooLarge;

    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const limit = await checkRateLimit({
      key: `password_reset_req:${ip}`,
      maxRequests: 10,
      windowMinutes: 1
    });
    if (!limit.allowed) {
      return NextResponse.json({ ok: false, error: "Too many requests. Try again later." }, { status: 429 });
    }
    const { loginId } = passwordResetRequestCreateSchema.parse(await req.json());
    const normalizedLoginId = loginId.trim().toUpperCase();
    const loginIdLower = normalizedLoginId.toLowerCase();
    const db = adminDb();

    const existing = await db
      .collection("password_reset_requests")
      .where("loginIdLower", "==", loginIdLower)
      .where("status", "==", "open")
      .limit(1)
      .get();

    if (!existing.empty) {
      return NextResponse.json({ ok: true, message: GENERIC_SUCCESS });
    }

    const teacherSnapshot = await db
      .collection("teachers")
      .where("employeeIdLower", "==", loginIdLower)
      .limit(1)
      .get();
    const teacherDoc = teacherSnapshot.docs[0];
    const teacher = teacherDoc?.data();

    const userSnapshot = teacherDoc
      ? null
      : await db
          .collection("users")
          .where("employeeId", "==", normalizedLoginId)
          .limit(1)
          .get();
    const userDoc = userSnapshot?.docs[0];
    const user = userDoc?.data();

    // Unknown login ID: do NOT reveal existence (enumeration fix).
    // Return generic success without creating admin queue spam.
    if (!teacherDoc && !userDoc) {
      return NextResponse.json({ ok: true, message: GENERIC_SUCCESS });
    }

    const internalEmail = employeeIdToInternalEmail(normalizedLoginId);
    const requestedAt = new Date().toISOString();
    const requestRef = db.collection("password_reset_requests").doc();

    await db.runTransaction(async (transaction) => {
      transaction.set(requestRef, {
        loginId: normalizedLoginId,
        loginIdLower,
        employeeId: typeof teacher?.employeeId === "string" ? teacher.employeeId : normalizedLoginId,
        internalEmail,
        teacherId: teacherDoc?.id ?? "",
        teacherName: typeof teacher?.fullName === "string" ? teacher.fullName : "",
        userId: !teacherDoc && userDoc ? userDoc.id : "",
        userName: !teacherDoc && typeof user?.displayName === "string" ? user.displayName : "",
        userRole: !teacherDoc && isValidRole(user?.role) ? user.role : "",
        targetType: teacherDoc ? "teacher" : userDoc ? "user" : "unknown",
        status: "open",
        requestedAt
      });
      transaction.set(db.collection("admin_notifications").doc(), {
        type: "password_reset_request",
        title: "Password reset request",
        message: `${normalizedLoginId} requested password help.`,
        relatedCollection: "password_reset_requests",
        relatedId: requestRef.id,
        status: "open",
        createdAt: requestedAt
      });
    });

    const resetRole = teacherDoc ? "teacher" : (isValidRole(user?.role) ? user.role : "staff");
    const resetName = String(teacher?.fullName || user?.displayName || normalizedLoginId);

    await sendTelegramApprovalAlert({
      source: "password_reset",
      sourceId: requestRef.id,
      category: "password_override",
      title: `Password Override — ${resetName} (${normalizedLoginId})`,
      requestedBy: formatRequesterWithRole(resetName, resetRole),
      description: `Forgot-password reset request submitted for ${normalizedLoginId}`,
      details: [`Account Type: ${teacherDoc ? "Teacher" : userDoc ? "User" : "Staff"}`]
    });

    return NextResponse.json({
      ok: true,
      message: GENERIC_SUCCESS
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to create password request";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
