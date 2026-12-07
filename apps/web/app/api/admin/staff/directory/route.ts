import { adminDb } from "@/lib/firebaseAdmin";
import { json, requirePermission } from "@/lib/apiUtils";
import { cached } from "@/lib/serverCache";
import { partitionStaffDirectory } from "@/lib/staffDirectoryHelpers";

const OFFICE_ROLES = ["super_admin", "admin", "principal", "accountant", "settings_manager"];

function mapDocs(docs: FirebaseFirestore.QueryDocumentSnapshot[]): Array<Record<string, unknown>> {
  return docs.map((doc) => ({ id: doc.id, ...(doc.data() as Record<string, unknown>) }));
}

// GET /api/admin/staff/directory — strictly separated, sanitized role groups.
export async function GET(req: Request) {
  const token = await requirePermission(req, "staff.view");
  if (!token) return json({ ok: false, error: "Access denied" }, { status: 403 });

  const partitioned = await cached("admin:staff-directory", "default", 60_000, async () => {
    const db = adminDb();
    const [teachersSnap, driversSnap, officeSnap, teacherUsersSnap, driverUsersSnap] = await Promise.all([
      // No orderBy: legacy teacher docs without `fullName` must still be listed.
      db.collection("teachers").limit(300).get(),
      db.collection("drivers").limit(150).get(),
      db.collection("users").where("role", "in", OFFICE_ROLES).limit(150).get(),
      // Teacher login profiles live in `users`; any lacking a `teachers` master doc surface under `other`.
      db.collection("users").where("role", "==", "teacher").limit(250).get(),
      // Driver logins merge cleanly into `drivers` so transport staff appear once.
      db.collection("users").where("role", "==", "driver").limit(250).get()
    ]);

    return partitionStaffDirectory({
      teachersDocs: mapDocs(teachersSnap.docs),
      driversDocs: driversSnap.docs.map((doc) => {
        const data = doc.data() as Record<string, unknown>;
        return {
          id: doc.id,
          driverId: doc.id,
          ...data,
          loginLinked: Boolean(typeof data.uid === "string" && data.uid.trim())
        };
      }),
      officeUserDocs: mapDocs(officeSnap.docs),
      teacherUserDocs: mapDocs(teacherUsersSnap.docs),
      driverUserDocs: mapDocs(driverUsersSnap.docs)
    });
  });

  return json({ ok: true, ...partitioned });
}
