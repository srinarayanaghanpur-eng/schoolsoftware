import { FieldValue } from "firebase-admin/firestore";
import { teacherLoginCreateSchema } from "@sri-narayana/shared";
import { adminAuth, adminDb } from "@/lib/firebaseAdmin";
import { requireAdmin, requirePermission, json } from "@/lib/apiUtils";
import { firestoreErrorResponse, firestoreQuotaResponse, isFirestoreQuotaPaused } from "@/lib/firebaseErrors";
import {
  assertEmployeeIdAvailable,
  buildTeacherAuthProfile,
  makeTeacherDocumentId,
  serializeTeacherDoc
} from "@/lib/teacherAdmin";
import { isTeachingStaff } from "@/lib/staffCategory";
import { cached, invalidateServerCache } from "@/lib/serverCache";

export async function GET(req: Request) {
  try {
    // staff.view (super_admin/admin/settings_manager/principal) — creating and
    // deleting teachers below remains admin-only.
    const decodedToken = await requirePermission(req, "staff.view");
    if (!decodedToken) {
      return json({ ok: false, error: "Access denied. Missing permission: staff.view" }, { status: 403 });
    }

    if (isFirestoreQuotaPaused()) {
      return firestoreQuotaResponse();
    }

    const { searchParams } = new URL(req.url);
    const query = searchParams.get("q")?.trim().toLowerCase() ?? "";
    const includeNonTeaching = searchParams.get("includeNonTeaching") === "1";
    const includeLinked = searchParams.get("includeLinked") !== "0";
    const excludeDrivers = !includeNonTeaching || searchParams.get("excludeDrivers") === "1";
    const rawPageSize = Number(searchParams.get("pageSize") ?? searchParams.get("limit") ?? "200");
    const limit = Math.min(Math.max(Number.isFinite(rawPageSize) ? rawPageSize : 200, 1), 300);

    const db = adminDb();
    const dataset = await cached("admin:teachers-directory", "default", 60_000, async () => {
      const [teachersSnap, teacherUsersSnap, driverUsersSnap, driversSnap] = await Promise.all([
        db.collection("teachers").limit(300).get(),
        db.collection("users").where("role", "==", "teacher").limit(300).get().catch(() => null),
        db.collection("users").where("role", "==", "driver").limit(200).get().catch(() => null),
        db.collection("drivers").limit(200).get().catch(() => null)
      ]);

      const driverUids = new Set<string>();
      const driverIds = new Set<string>();
      const driverEmpIds = new Set<string>();
      driverUsersSnap?.docs.forEach((doc) => {
        driverUids.add(doc.id);
        const data = doc.data() as Record<string, unknown>;
        if (typeof data.employeeId === "string" && data.employeeId.trim()) {
          driverEmpIds.add(data.employeeId.trim().toLowerCase());
        }
        if (typeof data.teacherId === "string" && data.teacherId.trim()) {
          driverIds.add(data.teacherId.trim());
        }
      });
      driversSnap?.docs.forEach((doc) => {
        driverIds.add(doc.id);
        const data = doc.data() as Record<string, unknown>;
        if (typeof data.uid === "string" && data.uid.trim()) {
          driverUids.add(data.uid.trim());
        }
        if (typeof data.employeeId === "string" && data.employeeId.trim()) {
          driverEmpIds.add(data.employeeId.trim().toLowerCase());
        }
      });

      const masterDocs = teachersSnap.docs.map(serializeTeacherDoc);
      const userByUid = new Map<string, Record<string, unknown>>();
      const userByEmpLower = new Map<string, Record<string, unknown>>();

      (teacherUsersSnap?.docs ?? []).forEach((doc) => {
        const data: Record<string, unknown> = {
          ...(doc.data() as Record<string, unknown>),
          uid: doc.id
        };
        userByUid.set(doc.id, data);
        const emp = typeof data.employeeId === "string" ? data.employeeId.trim().toLowerCase() : "";
        if (emp) userByEmpLower.set(emp, data);
      });

      const seenUids = new Set<string>();
      const seenEmpLower = new Set<string>();
      const seenTeacherIds = new Set<string>();

      const enrichedMaster = masterDocs.map((teacher) => {
        if (teacher.uid) seenUids.add(teacher.uid);
        seenTeacherIds.add(teacher.id);
        const empLower = String(teacher.employeeId ?? "").trim().toLowerCase();
        if (empLower) seenEmpLower.add(empLower);
        const linkedUser =
          (teacher.uid ? userByUid.get(teacher.uid) : undefined) ??
          (empLower ? userByEmpLower.get(empLower) : undefined);
        const isDriver =
          (teacher.uid && driverUids.has(teacher.uid)) ||
          driverIds.has(teacher.id) ||
          (empLower && driverEmpIds.has(empLower));
        return {
          ...teacher,
          loginLinked: Boolean(linkedUser || teacher.uid),
          linkedAccountEmail:
            typeof linkedUser?.email === "string" ? linkedUser.email : teacher.email,
          linkedAccountUid: (linkedUser?.uid as string | undefined) ?? teacher.uid,
          missingTeacherProfile: false,
          _isDriver: Boolean(isDriver)
        };
      });

      // Unlinked user accounts with role === "teacher" lacking a `teachers` doc
      const unlinkedAccounts = (teacherUsersSnap?.docs ?? [])
        .map((doc): Record<string, unknown> & { uid: string } => ({
          ...(doc.data() as Record<string, unknown>),
          uid: doc.id
        }))
        .filter((u) => {
          const tId = typeof u.teacherId === "string" ? u.teacherId.trim() : "";
          const emp = typeof u.employeeId === "string" ? u.employeeId.trim().toLowerCase() : "";
          return !seenUids.has(u.uid) && (!tId || !seenTeacherIds.has(tId)) && (!emp || !seenEmpLower.has(emp));
        })
        .map((u) => ({
          id: `user_${u.uid}`,
          uid: u.uid,
          fullName: String(u.displayName || u.fullName || u.employeeId || u.email || "Teacher Account"),
          employeeId: String(u.employeeId || ""),
          subject: String(u.subject || "Unassigned"),
          phone: String(u.phone || ""),
          email: String(u.email || ""),
          internalEmail: String(u.internalEmail || ""),
          biometricUserId: String(u.biometricUserId || ""),
          baseSalary: 0,
          joiningDate: "",
          status: u.status === "inactive" ? ("inactive" as const) : ("active" as const),
          employmentType: "full_time" as const,
          allowedCLPerMonth: 3,
          lateDeductionRule: "after_3_lates_one_day" as const,
          casualLeaveBalance: 3,
          casualLeaveUsedThisMonth: 0,
          lateEntriesThisMonth: 0,
          absentDaysThisMonth: 0,
          createdAt: "",
          updatedAt: "",
          loginLinked: true,
          linkedAccountUid: u.uid,
          linkedAccountEmail: String(u.email || u.internalEmail || ""),
          missingTeacherProfile: true,
          _isDriver: false
        }));

      return { enrichedMaster, unlinkedAccounts };
    });

    const merged = [
      ...dataset.enrichedMaster.filter((t) => {
        if (excludeDrivers && t._isDriver) return false;
        if (!includeNonTeaching && !isTeachingStaff(t)) return false;
        return true;
      }),
      ...(includeLinked ? dataset.unlinkedAccounts : [])
    ]
      .filter((t) => {
        if (!query) return true;
        const haystack = [
          t.fullName,
          t.employeeId,
          t.subject,
          t.phone,
          t.biometricUserId,
          t.email,
          t.internalEmail,
          t.linkedAccountEmail,
          t.uid
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return haystack.includes(query);
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName));

    const teachers = merged.slice(0, limit);
    const hasMore = merged.length > limit;
    const nextCursor = null;

    return json({
      ok: true,
      teachers,
      count: teachers.length,
      linkedUnprofiledCount: dataset.unlinkedAccounts.length,
      limit,
      hasMore,
      nextCursor
    });
  } catch (error) {
    return firestoreErrorResponse(error, "Unable to load teachers", 400);
  }
}

export async function POST(req: Request) {
  let createdUid: string | undefined;

  try {
    const decodedToken = await requireAdmin(req);
    if (!decodedToken) {
      return json({ ok: false, error: "Admin access required" }, { status: 403 });
    }

    const body = await req.json();
    const parsed = teacherLoginCreateSchema.parse(body.teacher ?? body);
    const teacherProfile = buildTeacherAuthProfile(parsed);
    await assertEmployeeIdAvailable(teacherProfile.employeeIdLower);

    const db = adminDb();
    const teacherId = makeTeacherDocumentId(teacherProfile.employeeId);
    const docRef = db.collection("teachers").doc(teacherId);
    const existingDoc = await docRef.get();
    if (existingDoc.exists) {
      throw new Error("Employee ID already exists");
    }

    const authUser = await adminAuth().createUser({
      email: teacherProfile.internalEmail,
      password: parsed.password,
      displayName: teacherProfile.fullName
    });
    createdUid = authUser.uid;

    await adminAuth().setCustomUserClaims(authUser.uid, {
      role: "teacher",
      teacherId: docRef.id,
      employeeId: teacherProfile.employeeId,
      status: teacherProfile.status
    });

    const timestamp = FieldValue.serverTimestamp();
    await docRef.set({
      ...teacherProfile,
      id: docRef.id,
      uid: authUser.uid,
      profilePhotoUrl: "",
      createdAt: timestamp,
      updatedAt: timestamp
    });

    await db.collection("users").doc(authUser.uid).set({
      uid: authUser.uid,
      role: "teacher",
      teacherId: docRef.id,
      employeeId: teacherProfile.employeeId,
      internalEmail: teacherProfile.internalEmail,
      displayName: teacherProfile.fullName,
      status: teacherProfile.status,
      createdAt: timestamp,
      updatedAt: timestamp
    });

    invalidateServerCache("admin:teachers-directory");
    invalidateServerCache("admin:staff-directory");

    return json({
      ok: true,
      message: "Teacher login and Firestore profile created successfully.",
      teacherId: docRef.id,
      uid: authUser.uid
    });
  } catch (error) {
    if (createdUid) {
      await adminAuth().deleteUser(createdUid).catch(() => undefined);
    }
    return firestoreErrorResponse(error, "Unable to create teacher", 400);
  }
}
