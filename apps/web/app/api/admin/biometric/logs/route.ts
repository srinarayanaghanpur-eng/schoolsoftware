import { adminDb } from "@/lib/firebaseAdmin";
import { json, requireRole, resolveRole } from "@/lib/apiUtils";
import { roleHasAnyPermission } from "@/lib/rbacAdmin";
import { getSchoolId } from "@/lib/schoolScope";
import { classifyStaffCategory, type StaffLike } from "@/lib/staffCategory";
import {
  enrichBiometricLogs,
  summarizeBiometricLogs,
  type BiometricStaffIndexEntry
} from "@/lib/biometricLogHelpers";

function toIso(value: unknown): string {
  if (!value) return "";
  if (typeof value === "string") return value.trim();
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toISOString();
  if (typeof value === "object") {
    const rec = value as { toDate?: () => Date; seconds?: unknown; _seconds?: unknown };
    if (typeof rec.toDate === "function") {
      const dt = rec.toDate();
      return Number.isNaN(dt.getTime()) ? "" : dt.toISOString();
    }
    const sec = typeof rec.seconds === "number" ? rec.seconds : typeof rec._seconds === "number" ? rec._seconds : null;
    if (sec !== null) {
      const dt = new Date(sec * 1000);
      return Number.isNaN(dt.getTime()) ? "" : dt.toISOString();
    }
  }
  return String(value);
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function serializeDoc(doc: FirebaseFirestore.QueryDocumentSnapshot): Record<string, unknown> {
  const data = doc.data() as Record<string, unknown>;
  const out: Record<string, unknown> = { id: doc.id, ...data };
  for (const field of ["timestamp", "punchTime", "punchTimestamp", "createdAt", "updatedAt"]) {
    if (out[field] !== undefined && out[field] !== null) {
      out[field] = toIso(out[field]);
    }
  }
  return out;
}

// GET /api/admin/biometric/logs — least-privilege eSSL biometric log viewer with multi-role staff matching.
export async function GET(req: Request) {
  const token = await requireRole(req, ["super_admin", "admin", "principal", "accountant"]);
  if (!token) {
    return json({ ok: false, error: "Access denied" }, { status: 403 });
  }
  const role = await resolveRole(token);
  if (!await roleHasAnyPermission(role, ["attendance.view", "payroll.view", "salary.view", "reports.view"])) {
    return json({ ok: false, error: "Access denied" }, { status: 403 });
  }

  const url = new URL(req.url);
  const parsedLimit = Number(url.searchParams.get("limit") || "250");
  const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(Math.trunc(parsedLimit), 1), 500) : 250;
  const categoryFilter = text(url.searchParams.get("category")).toLowerCase() || "all";
  const statusFilter = text(url.searchParams.get("status")).toLowerCase() || "all";
  const fromDate = text(url.searchParams.get("fromDate"));
  const toDate = text(url.searchParams.get("toDate"));
  const search = text(url.searchParams.get("q")).toLowerCase();

  const schoolId = getSchoolId(token);
  const db = adminDb();

  let logsSnap: FirebaseFirestore.QuerySnapshot;
  try {
    logsSnap = await db.collection("biometric_logs").orderBy("timestamp", "desc").limit(limit).get();
  } catch {
    logsSnap = await db.collection("biometric_logs").limit(limit).get();
  }

  const [teachersSnap, driversSnap, staffUsersSnap] = await Promise.all([
    db.collection("teachers").limit(300).get(),
    db.collection("drivers").limit(150).get(),
    db
      .collection("users")
      .where("role", "in", ["super_admin", "admin", "principal", "accountant", "settings_manager", "driver"])
      .limit(250)
      .get()
  ]);

  const rawLogs = logsSnap.docs
    .map(serializeDoc)
    .filter((row) => !text(row.schoolId) || text(row.schoolId) === schoolId);

  const staffIndex: BiometricStaffIndexEntry[] = [
    ...teachersSnap.docs.map((doc) => {
      const data = doc.data() as Record<string, unknown>;
      return {
        id: doc.id,
        employeeId: text(data.employeeId),
        biometricUserId: text(data.biometricUserId),
        fullName: text(data.fullName) || text(data.name) || doc.id,
        designation: text(data.designation),
        role: text(data.role),
        department: text(data.department),
        subject: text(data.subject),
        staffCategory: classifyStaffCategory(data as StaffLike)
      } satisfies BiometricStaffIndexEntry;
    }),
    ...driversSnap.docs.map((doc) => {
      const data = doc.data() as Record<string, unknown>;
      return {
        id: doc.id,
        driverId: doc.id,
        employeeId: text(data.employeeId),
        biometricUserId: text(data.biometricUserId),
        fullName: text(data.fullName) || text(data.name) || "Driver",
        designation: text(data.designation) || "Driver",
        role: "driver",
        staffCategory: "driver"
      } satisfies BiometricStaffIndexEntry;
    }),
    ...staffUsersSnap.docs.map((doc) => {
      const data = doc.data() as Record<string, unknown>;
      const role = text(data.role);
      return {
        id: doc.id,
        employeeId: text(data.employeeId),
        biometricUserId: text(data.biometricUserId),
        fullName: text(data.displayName) || text(data.fullName) || text(data.name) || "Staff",
        designation: text(data.designation) || role,
        role,
        department: text(data.department),
        staffCategory: role === "driver" ? "driver" : "support"
      } satisfies BiometricStaffIndexEntry;
    })
  ];

  const enriched = enrichBiometricLogs(rawLogs, staffIndex).sort((a, b) =>
    (b.punchTime || b.createdAt).localeCompare(a.punchTime || a.createdAt)
  );
  const summary = summarizeBiometricLogs(enriched);

  const filtered = enriched.filter((log) => {
    if (categoryFilter !== "all" && log.staffCategory !== categoryFilter) return false;
    if (statusFilter === "processed" && !log.processed) return false;
    if (statusFilter === "pending" && log.processed) return false;
    if (fromDate && (!log.punchDate || log.punchDate < fromDate)) return false;
    if (toDate && (!log.punchDate || log.punchDate > toDate)) return false;
    if (search) {
      const haystack = [
        log.biometricUserId,
        log.matchedStaffName,
        log.staffName,
        log.deviceSerial,
        log.designation,
        log.verificationMethod,
        log.punchType
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    return true;
  });

  return json({
    ok: true,
    logs: filtered,
    summary,
    syncEndpoint: "/api/biometric/log"
  });
}
