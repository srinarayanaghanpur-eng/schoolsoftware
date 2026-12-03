import { NextResponse } from "next/server";
import { z } from "zod";
import { employeeIdToInternalEmail, normalizeEmployeeId } from "@sri-narayana/shared";
import { adminAuth, adminDb } from "@/lib/firebaseAdmin";
import { enforceBodyLimit } from "@/lib/apiUtils";
import { createApprovalRequest } from "@/lib/approvalEngine";
import { checkRateLimit } from "@/lib/quota/rateLimiter";
import { verifyAppCheckRequest } from "@/lib/security/appCheckAndMfa";

const roleLabels: Record<string, string> = {
  teacher: "Teacher",
  parent: "Parent",
  accountant: "Accountant",
  driver: "Driver",
  principal: "Principal"
};

const newUserRequestSchema = z
  .object({
    fullName: z.string().trim().min(2, "Full name is required").max(80),
    loginId: z
      .string()
      .trim()
      .min(3, "Login ID must be at least 3 characters")
      .max(30)
      .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, "Use only letters, numbers, dots, dashes or underscores"),
    phone: z.string().trim().min(8, "Phone number is required").max(20),
    email: z.string().trim().email("Enter a valid email").or(z.literal("")).optional().default(""),
    role: z.enum(["teacher", "parent", "accountant", "driver", "principal"]),
    subject: z.string().trim().max(60).optional().default(""),
    address: z.string().trim().max(300).optional().default(""),
    notes: z.string().trim().max(500).optional().default(""),
    password: z.string().min(8, "Password must be at least 8 characters").max(128),
    confirmPassword: z.string().min(8, "Confirm password must be at least 8 characters")
  })
  .refine((value) => value.password === value.confirmPassword, {
    message: "Password and confirm password must match",
    path: ["confirmPassword"]
  });

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

export async function POST(req: Request) {
  let createdUid = "";
  let requestRef: FirebaseFirestore.DocumentReference | null = null;

  try {
    const appCheck = await verifyAppCheckRequest(req);
    if (!appCheck.ok) {
      return NextResponse.json({ ok: false, error: appCheck.error }, { status: appCheck.status });
    }

    const tooLarge = enforceBodyLimit(req, 32 * 1024);
    if (tooLarge) return tooLarge;

    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const limit = await checkRateLimit({
      key: `new_user_req:${ip}`,
      maxRequests: 5,
      windowMinutes: 15
    });
    if (!limit.allowed) {
      return NextResponse.json({ ok: false, error: "Too many requests. Please try again later." }, { status: 429 });
    }

    const parsed = newUserRequestSchema.parse(await req.json());
    const loginId = normalizeEmployeeId(parsed.loginId);
    const loginIdLower = loginId.toLowerCase();
    const internalEmail = employeeIdToInternalEmail(loginId);
    const db = adminDb();

    const pendingSnapshot = await db
      .collection("new_user_requests")
      .where("loginIdLower", "==", loginIdLower)
      .limit(10)
      .get();
    const pending = pendingSnapshot.docs.find((doc) => text(doc.data().status) === "pending");
    if (pending) {
      return NextResponse.json({
        ok: true,
        requestId: pending.id,
        message: "A new-user request for this Login ID is already waiting for admin approval."
      });
    }

    const [teacherSnapshot, userSnapshot] = await Promise.all([
      db.collection("teachers").where("employeeIdLower", "==", loginIdLower).limit(1).get(),
      db.collection("users").where("employeeId", "==", loginId).limit(1).get()
    ]);
    if (!teacherSnapshot.empty || !userSnapshot.empty) {
      return NextResponse.json(
        { ok: false, error: "This Login ID is already registered. Use Forgot password if it belongs to you." },
        { status: 409 }
      );
    }

    try {
      await adminAuth().getUserByEmail(internalEmail);
      return NextResponse.json(
        { ok: false, error: "This Login ID is already registered. Use Forgot password if it belongs to you." },
        { status: 409 }
      );
    } catch (error) {
      const code = typeof error === "object" && error && "code" in error ? String((error as { code?: unknown }).code) : "";
      if (code !== "auth/user-not-found") throw error;
    }

    const authUser = await adminAuth().createUser({
      email: internalEmail,
      password: parsed.password,
      displayName: parsed.fullName,
      disabled: true
    });
    createdUid = authUser.uid;

    const now = new Date().toISOString();
    requestRef = db.collection("new_user_requests").doc();
    await requestRef.set({
      fullName: parsed.fullName,
      loginId,
      loginIdLower,
      internalEmail,
      phone: parsed.phone,
      email: parsed.email ?? "",
      role: parsed.role,
      subject: parsed.subject ?? "",
      address: parsed.address ?? "",
      notes: parsed.notes ?? "",
      authUid: authUser.uid,
      status: "pending",
      requestedAt: now,
      createdAt: now,
      updatedAt: now
    });

    const roleLabel = roleLabels[parsed.role] ?? parsed.role;
    const descriptionParts = [`Role: ${roleLabel}`, `Phone: ${parsed.phone}`];
    if (parsed.subject) descriptionParts.push(`Subject: ${parsed.subject}`);
    if (parsed.email) descriptionParts.push(`Email: ${parsed.email}`);

    const approvalId = await createApprovalRequest({
      requestType: "new_user",
      entityType: "new_user",
      entityId: requestRef.id,
      title: `New ${roleLabel} account: ${parsed.fullName} (${loginId})`,
      description: descriptionParts.join(" · "),
      requestedBy: "public",
      requestedByName: parsed.fullName,
      payload: {
        newUserRequestId: requestRef.id,
        authUid: authUser.uid,
        loginId,
        role: parsed.role
      }
    });

    await db.collection("admin_notifications").add({
      type: "new_user_request",
      title: "New user approval request",
      message: `${parsed.fullName} (${loginId}) requested a ${roleLabel.toLowerCase()} account.`,
      relatedCollection: "new_user_requests",
      relatedId: requestRef.id,
      approvalId,
      status: "open",
      createdAt: now
    });

    return NextResponse.json({
      ok: true,
      requestId: requestRef.id,
      approvalId,
      message: "Request sent to admin. Your account can be used after approval."
    });
  } catch (error) {
    if (createdUid) {
      await adminAuth().deleteUser(createdUid).catch(() => undefined);
    }
    if (requestRef) {
      await requestRef.delete().catch(() => undefined);
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json({ ok: false, error: error.issues[0]?.message ?? "Please check the form." }, { status: 400 });
    }
    const message = error instanceof Error ? error.message : "Unable to send new-user request";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
