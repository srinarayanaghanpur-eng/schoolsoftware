import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { parentMessageCreateSchema } from "@sri-narayana/shared";
import { adminDb, verifyBearerToken } from "@/lib/firebaseAdmin";
import { resolveRole } from "@/lib/apiUtils";
import { verifyStudentLinked } from "@/lib/portalHelpers";
import { checkRateLimit } from "@/lib/quota/rateLimiter";
import { requirePortalFeature } from "@/lib/portalConfigServer";
import { notifyManagementUpdate } from "@/lib/push/sendPush";

const COLLECTION = "parent_messages";

export async function POST(req: Request) {
  try {
    const decodedToken = await verifyBearerToken(req);
    if (!decodedToken) {
      return NextResponse.json({ ok: false, error: "Please sign in." }, { status: 401 });
    }

    const role = await resolveRole(decodedToken);
    if (role !== "parent") {
      return NextResponse.json({ ok: false, error: "Only parents can submit messages." }, { status: 403 });
    }
    const disabled = await requirePortalFeature((c) => c.portals.parentPortal && c.parentTabs.contact);
    if (disabled) return disabled;

    const limit = await checkRateLimit({
      key: `portal-message:${decodedToken.uid}`,
      maxRequests: 20,
      windowMinutes: 10
    });
    if (!limit.allowed) {
      return NextResponse.json({ ok: false, error: "Too many messages. Please try again later." }, { status: 429 });
    }

    const body = await req.json();
    const parsed = parentMessageCreateSchema.parse(body);

    if (parsed.parentUid && parsed.parentUid !== decodedToken.uid) {
      return NextResponse.json({ ok: false, error: "parentUid must match your account." }, { status: 403 });
    }

    const db = adminDb();
    const parentSnap = await db.collection("users").doc(decodedToken.uid).get();
    const parentData = parentSnap.data() ?? {};

    let studentName = "";
    if (parsed.studentId) {
      // IDOR guard: a parent may only message about a student they are
      // actually linked to — otherwise arbitrary student IDs could be probed
      // for names/records by attaching them to a message.
      const linked = await verifyStudentLinked(decodedToken, parsed.studentId);
      if (!linked) {
        return NextResponse.json(
          { ok: false, error: "You can only send messages about your own child." },
          { status: 403 }
        );
      }
      const studentSnap = await db.collection("students").doc(parsed.studentId).get();
      if (studentSnap.exists) {
        studentName = (studentSnap.data() as Record<string, unknown>)?.studentName as string ?? "";
      }
    }

    const now = FieldValue.serverTimestamp();
    const ref = await db.collection(COLLECTION).add({
      parentUid: decodedToken.uid,
      parentName: (parentData.displayName as string) ?? "",
      studentId: parsed.studentId,
      studentName,
      type: parsed.type,
      subject: parsed.subject,
      body: parsed.body,
      status: "open",
      reply: "",
      createdAt: now,
      updatedAt: now
    });

    await notifyManagementUpdate({
      title: "Parent Enquiry Received",
      body: `${(parentData.displayName as string) || "Parent"}: ${parsed.subject}`,
      category: "notices",
      soundType: "alert",
      routeSuffix: "/approvals"
    });

    return NextResponse.json({ ok: true, id: ref.id, message: "Message sent successfully." });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to send message";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
