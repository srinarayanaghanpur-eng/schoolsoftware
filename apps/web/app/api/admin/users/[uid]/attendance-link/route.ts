import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { adminAuth, adminDb } from "@/lib/firebaseAdmin";
import { invalidateRoleCache, json, requireStrictPermission, resolveRole } from "@/lib/apiUtils";
import { writeAuditLog } from "@/lib/auditLog";
import { makeTeacherDocumentId } from "@/lib/teacherAdmin";
import { invalidateServerCache } from "@/lib/serverCache";

const attendanceLinkSchema = z.object({
  fullName: z.string().trim().min(1).max(120),
  employeeId: z.string().trim().min(1).max(40),
  subject: z.string().trim().max(120).optional(),
  biometricUserId: z.string().trim().max(60).optional(),
  employmentType: z.enum(["full_time", "part_time_morning", "part_time_afternoon"]).default("full_time"),
  baseSalary: z.coerce.number().finite().min(0).default(0),
  excludeFromPayroll: z.boolean().optional()
});

/**
 * POST /api/admin/users/[uid]/attendance-link
 * Creates or links a staff attendance profile in `teachers` WITHOUT overwriting the user's
 * login role (e.g. super_admin, principal, accountant, settings_manager stay in their role).
 */
export async function POST(req: Request, { params }: { params: { uid: string } }) {
  const token = await requireStrictPermission(req, "users.edit");
  if (!token) return json({ ok: false, error: "Users edit permission required" }, { status: 403 });

  try {
    const parsed = attendanceLinkSchema.parse(await req.json());
    const db = adminDb();
    const auth = adminAuth();

    const userRecord = await auth.getUser(params.uid);
    const userRef = db.collection("users").doc(params.uid);
    const userSnap = await userRef.get();
    const userData = (userSnap.exists ? userSnap.data() : {}) as Record<string, unknown>;

    const actualRole = String(userData.role || userRecord.customClaims?.role || "teacher");
    const isTeachingRole = actualRole === "teacher";
    const employeeIdUpper = parsed.employeeId.trim().toUpperCase();
    const employeeIdLower = employeeIdUpper.toLowerCase();

    // Check if there is already a `teachers` document for this uid or employeeId
    let targetDocId = typeof userData.teacherId === "string" && userData.teacherId.trim() ? userData.teacherId.trim() : "";
    if (!targetDocId) {
      const byUid = await db.collection("teachers").where("uid", "==", params.uid).limit(1).get();
      if (!byUid.empty) targetDocId = byUid.docs[0].id;
    }
    if (!targetDocId) {
      targetDocId = makeTeacherDocumentId(employeeIdUpper);
    }

    const teacherRef = db.collection("teachers").doc(targetDocId);
    const existingTeacher = await teacherRef.get();
    if (existingTeacher.exists) {
      const existingOwner = existingTeacher.data()?.uid;
      if (existingOwner && existingOwner !== params.uid) {
        return json(
          { ok: false, error: `Employee ID ${employeeIdUpper} is already linked to a different login account.` },
          { status: 400 }
        );
      }
    }

    const timestamp = FieldValue.serverTimestamp();
    const todayStr = new Date().toISOString().slice(0, 10);
    const staffCategory = isTeachingRole ? "teacher" : actualRole === "driver" ? "driver" : "support";
    const excludeFromPayroll =
      typeof parsed.excludeFromPayroll === "boolean"
        ? parsed.excludeFromPayroll
        : actualRole === "super_admin";

    await Promise.all([
      teacherRef.set(
        {
          id: targetDocId,
          uid: params.uid,
          fullName: parsed.fullName,
          employeeId: employeeIdUpper,
          employeeIdLower,
          subject: parsed.subject?.trim() || (isTeachingRole ? "General" : actualRole.replace("_", " ")),
          designation: isTeachingRole ? "Teacher" : actualRole.replace("_", " "),
          role: actualRole,
          staffCategory,
          biometricUserId: parsed.biometricUserId?.trim() || "",
          employmentType: parsed.employmentType,
          baseSalary: parsed.baseSalary,
          excludeFromPayroll,
          joiningDate: existingTeacher.data()?.joiningDate || todayStr,
          status: userData.status === "inactive" ? "inactive" : "active",
          updatedAt: timestamp,
          ...(existingTeacher.exists ? {} : { createdAt: timestamp })
        },
        { merge: true }
      ),
      userRef.set(
        {
          uid: params.uid,
          teacherId: targetDocId,
          employeeId: employeeIdUpper,
          biometricUserId: parsed.biometricUserId?.trim() || "",
          updatedAt: timestamp
        },
        { merge: true }
      )
    ]);

    const existingClaims = userRecord.customClaims ?? {};
    await auth.setCustomUserClaims(params.uid, {
      ...existingClaims,
      role: actualRole,
      teacherId: targetDocId,
      employeeId: employeeIdUpper
    });
    invalidateRoleCache(params.uid);
    invalidateServerCache("admin:teachers-directory");
    invalidateServerCache("admin:staff-directory");

    const actorRole = (await resolveRole(token)) ?? "admin";
    await writeAuditLog({
      action: "user.attendance_linked",
      entityType: "user",
      entityId: params.uid,
      actorId: token.uid,
      actorRole,
      newValues: {
        role: actualRole,
        teacherId: targetDocId,
        employeeId: employeeIdUpper,
        biometricUserId: parsed.biometricUserId?.trim() || "",
        staffCategory
      }
    }).catch(() => undefined);

    return json({
      ok: true,
      uid: params.uid,
      teacherId: targetDocId,
      employeeId: employeeIdUpper,
      role: actualRole
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to link attendance profile";
    return json({ ok: false, error: message }, { status: 400 });
  }
}
