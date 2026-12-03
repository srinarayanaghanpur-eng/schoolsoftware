import { FieldValue } from "firebase-admin/firestore";
import { parentCreateSchema } from "@sri-narayana/shared";
import { adminAuth, adminDb } from "@/lib/firebaseAdmin";
import { errorMessage, requirePermission, resolveRole, json } from "@/lib/apiUtils";
import { employeeIdToInternalEmail } from "@sri-narayana/shared";
import { writeAuditLog } from "@/lib/auditLog";
import { invalidateParentDirectoryCache, queryParentDirectory } from "@/lib/parentDirectoryIndex";

export async function GET(req: Request) {
  try {
    const decodedToken = await requirePermission(req, "parents.view");
    if (!decodedToken) {
      return json({ ok: false, error: "Missing or insufficient permissions." }, { status: 403 });
    }

    const url = new URL(req.url);
    if (url.searchParams.get("fresh") === "1") {
      invalidateParentDirectoryCache();
    }

    const payload = await queryParentDirectory({
      q: url.searchParams.get("q") ?? "",
      classId: url.searchParams.get("classId") ?? url.searchParams.get("class") ?? "",
      status: url.searchParams.get("status") ?? "",
      linkStatus: url.searchParams.get("linkStatus") ?? "all",
      branchId: url.searchParams.get("branchId") ?? "",
      sort: url.searchParams.get("sort") ?? "name_asc",
      page: Number(url.searchParams.get("page") ?? url.searchParams.get("cursor") ?? "1") || 1,
      pageSize: Number(url.searchParams.get("pageSize") ?? "25") || 25,
      exportAll: url.searchParams.get("export") === "1"
    });

    return json(payload);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load parents";
    return json({ ok: false, error: message }, { status: 400 });
  }
}

export async function POST(req: Request) {
  let createdUid: string | undefined;

  try {
    const decodedToken = await requirePermission(req, "parents.create");
    if (!decodedToken) {
      return json({ ok: false, error: "Missing or insufficient permissions." }, { status: 403 });
    }

    const body = await req.json();
    const parsed = parentCreateSchema.parse(body);
    const loginId = parsed.loginId.trim().toUpperCase();
    const internalEmail = employeeIdToInternalEmail(loginId);

    const db = adminDb();
    const existingUser = await db.collection("users").where("employeeId", "==", loginId).where("role", "==", "parent").limit(1).get();
    if (!existingUser.empty) {
      // Idempotent repeat: a double-click/retry resubmits the same profile.
      // Returning the ORIGINAL account as success beats a 400 that looks like
      // a failure while the account actually exists. A different profile under
      // the same loginId is still rejected.
      const dup = existingUser.docs[0];
      const dupData = dup.data() as Record<string, unknown>;
      const sameProfile =
        String(dupData.displayName ?? "") === parsed.fullName.trim() &&
        String(dupData.phone ?? "") === parsed.phone.trim();
      if (sameProfile) {
        return json({ ok: true, duplicate: true, message: "Parent login already exists.", uid: dup.id });
      }
      throw new Error("Login ID already exists for a parent account");
    }
    // Same phone on two parent logins means duplicate records / OTP confusion.
    // Guarded: if the composite index is missing the check is skipped rather
    // than blocking parent creation.
    const phone = parsed.phone.trim();
    try {
      const existingPhone = await db.collection("users").where("role", "==", "parent").where("phone", "==", phone).limit(1).get();
      if (!existingPhone.empty) {
        throw new Error("This phone number is already registered for another parent account");
      }
    } catch (phoneCheckError) {
      if (phoneCheckError instanceof Error && phoneCheckError.message.startsWith("This phone number")) throw phoneCheckError;
      console.warn("[ParentsAPI] phone-duplicate check skipped (needs role+phone index):", phoneCheckError instanceof Error ? phoneCheckError.message : phoneCheckError);
    }

    const authUser = await adminAuth().createUser({
      email: internalEmail,
      password: parsed.password,
      displayName: parsed.fullName.trim()
    });
    createdUid = authUser.uid;

    await adminAuth().setCustomUserClaims(authUser.uid, {
      role: "parent",
      status: "active"
    });

    const timestamp = FieldValue.serverTimestamp();
    await db.collection("users").doc(authUser.uid).set({
      uid: authUser.uid,
      role: "parent",
      employeeId: loginId,
      internalEmail,
      displayName: parsed.fullName.trim(),
      phone: parsed.phone.trim(),
      email: parsed.email?.trim() || "",
      status: "active",
      createdAt: timestamp,
      updatedAt: timestamp
    });

    await writeAuditLog({
      action: "parent.created",
      entityType: "user",
      entityId: authUser.uid,
      actorId: decodedToken.uid,
      actorRole: (await resolveRole(decodedToken)) ?? "unknown",
      newValues: { displayName: parsed.fullName.trim(), phone: parsed.phone.trim(), loginId }
    });
    invalidateParentDirectoryCache();

    return json({
      ok: true,
      message: "Parent login created successfully.",
      uid: authUser.uid
    });
  } catch (error) {
    if (createdUid) {
      await adminAuth().deleteUser(createdUid).catch(() => undefined);
    }
    return json({ ok: false, error: errorMessage(error, "Unable to create parent") }, { status: 400 });
  }
}

