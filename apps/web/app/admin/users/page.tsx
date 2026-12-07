"use client";

import { PageHeader } from "@/components/PageHeader";
import { usePopup } from "@/components/CenterPopup";
import { useAdminSession } from "@/components/AdminSessionContext";
import OverlayPortal from "@/components/OverlayPortal";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";
import { refreshClaims } from "@/lib/authClaims";
import { auth } from "@sri-narayana/shared/firebase/client";
import {
  ALL_KNOWN_PERMISSIONS,
  PERMISSION_MATRIX,
  ROLE_LABELS,
  ROLES,
  SELF_LOCK_PERMISSIONS,
  SUPER_ADMIN_CRITICAL_PERMISSIONS,
  hasPermissionFromList,
  type Permission,
  type Role
} from "@sri-narayana/shared";
import {
  AlertCircle,
  Check,
  Link2,
  Loader2,
  Lock,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserCheck,
  UserCog,
  Users,
  UserX,
  X
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

type UserRow = {
  uid: string;
  displayName: string;
  email?: string;
  employeeId?: string;
  internalEmail?: string;
  status?: string;
  role?: Role;
  driverId?: string;
  teacherId?: string;
  biometricUserId?: string;
  studentIds?: string[];
};

type RoleRecord = {
  slug: Role;
  label: string;
  permissions: Permission[];
};

type StudentOption = {
  id: string;
  admissionNumber?: string;
  studentName: string;
  class?: string;
  section?: string;
};

type ActiveTab = "matrix" | "users";

const VIEW_PERMISSIONS: Permission[] = ["users.view", "roles.view", "permissions.view"];
const EDIT_PERMISSIONS: Permission[] = ["roles.edit", "permissions.edit"];

function AccessNotice() {
  return (
    <section className="p-4 md:p-7">
      <div className="card flex max-w-2xl items-start gap-4 p-5">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#ffebed] text-[#d84d5b] dark:bg-red-950/50 dark:text-red-400">
          <AlertCircle size={22} />
        </span>
        <div>
          <h2 className="text-lg font-extrabold text-foreground">Access denied</h2>
          <p className="mt-1 text-sm font-medium text-muted-foreground">Missing or insufficient permissions.</p>
        </div>
      </div>
    </section>
  );
}

function actionLabel(permission: Permission) {
  const action = String(permission).split(".").pop() || permission;
  return action.replace(/_/g, " ");
}

function roleCellKey(role: Role, permission: Permission) {
  return `${role}:${permission}`;
}

export default function UsersRolesPage() {
  const { role, hasPermission: sessionHasPermission, loading: sessionLoading } = useAdminSession();
  const popup = usePopup();

  const [tab, setTab] = useState<ActiveTab>("matrix");
  const [users, setUsers] = useState<UserRow[]>([]);
  const [roles, setRoles] = useState<RoleRecord[]>([]);
  const [query, setQuery] = useState("");
  const [userRoleFilter, setUserRoleFilter] = useState<string>("all");
  const [userGroupFilter, setUserGroupFilter] = useState<"all" | "teachers" | "drivers" | "admins" | "parents">("all");
  const [userStatusFilter, setUserStatusFilter] = useState<string>("all");

  const [matrixQuery, setMatrixQuery] = useState("");
  const [focusRole, setFocusRole] = useState<Role | "all" | "staff_ops">("staff_ops");

  const [loading, setLoading] = useState(true);
  const [rolesLoading, setRolesLoading] = useState(true);
  const [pendingUid, setPendingUid] = useState<string | null>(null);
  const [pendingStatusUid, setPendingStatusUid] = useState<string | null>(null);
  const [pendingDeleteUid, setPendingDeleteUid] = useState<string | null>(null);
  const [pendingCell, setPendingCell] = useState<string | null>(null);
  const [pendingBulkKey, setPendingBulkKey] = useState<string | null>(null);
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [studentSearch, setStudentSearch] = useState("");
  const [linkingUser, setLinkingUser] = useState<UserRow | null>(null);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [attendanceUser, setAttendanceUser] = useState<UserRow | null>(null);
  const [attendanceForm, setAttendanceForm] = useState({
    fullName: "",
    employeeId: "",
    biometricUserId: "",
    subject: "",
    employmentType: "full_time" as "full_time" | "part_time_morning" | "part_time_afternoon",
    baseSalary: "0",
    excludeFromPayroll: false
  });
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canView = role === "super_admin" || VIEW_PERMISSIONS.every((permission) => sessionHasPermission(permission));
  const canEditMatrix = role === "super_admin" || EDIT_PERMISSIONS.every((permission) => sessionHasPermission(permission));

  const roleBySlug = useMemo(() => {
    const map = new Map<Role, RoleRecord>();
    roles.forEach((item) => map.set(item.slug, item));
    return map;
  }, [roles]);

  const visibleRoles = useMemo<Role[]>(() => {
    if (focusRole === "all") return [...ROLES];
    if (focusRole === "staff_ops") return ["admin", "principal", "accountant", "teacher", "settings_manager"];
    return [focusRole];
  }, [focusRole]);

  const filteredMatrix = useMemo(() => {
    const clean = matrixQuery.trim().toLowerCase();
    if (!clean) return PERMISSION_MATRIX;
    return PERMISSION_MATRIX.filter(
      (group) =>
        group.label.toLowerCase().includes(clean) ||
        group.key.toLowerCase().includes(clean) ||
        group.permissions.some((p) => p.toLowerCase().includes(clean) || actionLabel(p).toLowerCase().includes(clean))
    );
  }, [matrixQuery]);

  const ADMIN_STAFF_ROLES = new Set(["super_admin", "admin", "principal", "accountant", "settings_manager"]);

  const userGroupCounts = useMemo(() => {
    const counts = { all: users.length, teachers: 0, drivers: 0, admins: 0, parents: 0 };
    for (const user of users) {
      const r = user.role ?? "";
      if (r === "teacher") counts.teachers++;
      else if (r === "driver") counts.drivers++;
      else if (ADMIN_STAFF_ROLES.has(r)) counts.admins++;
      else if (r === "parent") counts.parents++;
    }
    return counts;
  }, [users]);

  const filteredUsers = useMemo(() => {
    const term = query.trim().toLowerCase();
    return users.filter((user) => {
      const role = user.role ?? "";
      if (userGroupFilter === "teachers" && role !== "teacher") return false;
      if (userGroupFilter === "drivers" && role !== "driver") return false;
      if (userGroupFilter === "admins" && !ADMIN_STAFF_ROLES.has(role)) return false;
      if (userGroupFilter === "parents" && role !== "parent") return false;
      if (userRoleFilter !== "all" && role !== userRoleFilter) return false;
      const st = user.status ?? "active";
      if (userStatusFilter !== "all" && st !== userStatusFilter) return false;
      if (!term) return true;
      return `${user.displayName} ${user.email ?? ""} ${user.employeeId ?? ""} ${user.internalEmail ?? ""}`
        .toLowerCase()
        .includes(term);
    });
  }, [query, userGroupFilter, userRoleFilter, userStatusFilter, users]);

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return students;
    return students.filter((s) =>
      `${s.studentName} ${s.admissionNumber ?? ""} ${s.class ?? ""} ${s.section ?? ""}`.toLowerCase().includes(q)
    );
  }, [studentSearch, students]);

  const loadUsers = useCallback(async () => {
    if (!canView) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await adminApiRequest<{ ok: true; users: UserRow[] }>("/api/admin/users?pageSize=500", undefined, { fresh: true });
      setUsers(result.users);
    } catch (err) {
      setError(err instanceof AdminApiError ? err.message : "Unable to load users.");
    } finally {
      setLoading(false);
    }
  }, [canView]);

  const loadRoles = useCallback(async () => {
    if (!canView) {
      setRolesLoading(false);
      return;
    }
    setRolesLoading(true);
    setError(null);
    try {
      const result = await adminApiRequest<{ ok: true; roles: RoleRecord[] }>("/api/admin/roles", undefined, { fresh: true });
      setRoles(result.roles);
    } catch (err) {
      setError(err instanceof AdminApiError ? err.message : "Unable to load roles.");
    } finally {
      setRolesLoading(false);
    }
  }, [canView]);

  useEffect(() => {
    void loadUsers();
    void loadRoles();
  }, [loadUsers, loadRoles]);

  useEffect(() => {
    if (!canView) return;
    adminApiRequest<{ success?: boolean; data?: StudentOption[] }>("/api/admin/students?pageSize=200")
      .then((result) => {
        setStudents(result.data ?? []);
      })
      .catch(() => undefined);
  }, [canView]);

  const changeRole = async (uid: string, nextRole: Role) => {
    setPendingUid(uid);
    setError(null);
    setMessage(null);
    try {
      await adminApiRequest<{ ok: true; uid: string; role: Role }>(`/api/admin/users/${uid}/role`, {
        method: "PATCH",
        body: JSON.stringify({ role: nextRole })
      });
      setUsers((current) => current.map((user) => (user.uid === uid ? { ...user, role: nextRole } : user)));
      popup.success("Role updated", "The user's updated role will apply on next token refresh/sign-in.");
      if (uid === auth.currentUser?.uid) {
        await refreshClaims(auth.currentUser, true).catch(() => undefined);
        window.dispatchEvent(new CustomEvent("snhs-rbac-updated", { detail: { role: nextRole } }));
      }
    } catch (err) {
      const msg = err instanceof AdminApiError ? err.message : "Unable to update role.";
      setError(msg);
      popup.error("Update failed", msg);
    } finally {
      setPendingUid(null);
    }
  };

  const changeStatus = async (user: UserRow, nextStatus: "active" | "inactive") => {
    if (
      nextStatus === "inactive" &&
      !(await popup.confirm(
        `Deactivate ${user.displayName}?`,
        "They will be signed out and cannot sign in until reactivated.",
        { okLabel: "Deactivate", danger: true }
      ))
    ) {
      return;
    }

    setPendingStatusUid(user.uid);
    setError(null);
    setMessage(null);
    try {
      await adminApiRequest<{ ok: true; status: string }>(`/api/admin/users/${user.uid}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus })
      });
      setUsers((current) => current.map((item) => (item.uid === user.uid ? { ...item, status: nextStatus } : item)));
      popup.success(nextStatus === "inactive" ? "Account deactivated" : "Account activated");
      if (user.uid === auth.currentUser?.uid) {
        await refreshClaims(auth.currentUser, true).catch(() => undefined);
      }
    } catch (err) {
      const msg = err instanceof AdminApiError ? err.message : "Unable to update account status.";
      setError(msg);
      popup.error("Status update failed", msg);
    } finally {
      setPendingStatusUid(null);
    }
  };

  const deleteUser = async (user: UserRow) => {
    if (user.uid === auth.currentUser?.uid) return;
    if (
      !(await popup.confirm(
        `Delete ${user.displayName}?`,
        `This permanently deletes the login and user profile for "${user.displayName}"${user.employeeId ? ` (${user.employeeId})` : user.email ? ` (${user.email})` : ""}. This cannot be undone.`,
        { okLabel: "Delete permanently", danger: true }
      ))
    ) {
      return;
    }

    setPendingDeleteUid(user.uid);
    setError(null);
    setMessage(null);
    try {
      await adminApiRequest<{ ok: true; uid: string }>(`/api/admin/users/${user.uid}`, {
        method: "DELETE"
      });
      setUsers((current) => current.filter((item) => item.uid !== user.uid));
      popup.success("User deleted", `${user.displayName} has been removed.`);
    } catch (err) {
      const msg = err instanceof AdminApiError ? err.message : "Unable to delete user account.";
      setError(msg);
      popup.error("Delete failed", msg);
    } finally {
      setPendingDeleteUid(null);
    }
  };

  const openLinkStudents = (user: UserRow) => {
    setLinkingUser(user);
    setSelectedStudentIds(user.studentIds ?? []);
    setStudentSearch("");
    setError(null);
    setMessage(null);
  };

  const openAttendanceLink = (user: UserRow) => {
    setAttendanceUser(user);
    setAttendanceForm({
      fullName: user.displayName || "",
      employeeId: user.employeeId || `${(user.role || "STF").slice(0, 3).toUpperCase()}${user.uid.slice(0, 4).toUpperCase()}`,
      biometricUserId: user.biometricUserId || "",
      subject: user.role === "teacher" ? "General" : ROLE_LABELS[user.role ?? "admin"],
      employmentType: "full_time",
      baseSalary: "0",
      excludeFromPayroll: user.role === "super_admin"
    });
    setError(null);
    setMessage(null);
  };

  const saveAttendanceLink = async () => {
    if (!attendanceUser) return;
    setPendingUid(attendanceUser.uid);
    setError(null);
    try {
      const result = await adminApiRequest<{ ok: true; uid: string; teacherId: string; employeeId: string }>(
        `/api/admin/users/${attendanceUser.uid}/attendance-link`,
        {
          method: "POST",
          body: JSON.stringify({
            fullName: attendanceForm.fullName,
            employeeId: attendanceForm.employeeId,
            biometricUserId: attendanceForm.biometricUserId,
            subject: attendanceForm.subject,
            employmentType: attendanceForm.employmentType,
            baseSalary: Number(attendanceForm.baseSalary || 0),
            excludeFromPayroll: attendanceForm.excludeFromPayroll
          })
        }
      );
      setUsers((current) =>
        current.map((u) =>
          u.uid === attendanceUser.uid
            ? {
                ...u,
                teacherId: result.teacherId,
                employeeId: result.employeeId,
                biometricUserId: attendanceForm.biometricUserId
              }
            : u
        )
      );
      setAttendanceUser(null);
      popup.success(
        "Attendance profile linked",
        `${attendanceForm.fullName} can now punch via eSSL Biometric, Face Kiosk, and My Attendance while keeping their ${ROLE_LABELS[attendanceUser.role ?? "admin"]} role.`
      );
    } catch (err) {
      const msg = err instanceof AdminApiError ? err.message : "Unable to link attendance profile.";
      setError(msg);
      popup.error("Attendance link failed", msg);
    } finally {
      setPendingUid(null);
    }
  };

  const toggleStudent = (studentId: string) => {
    setSelectedStudentIds((current) =>
      current.includes(studentId) ? current.filter((item) => item !== studentId) : [...current, studentId]
    );
  };

  const saveStudentLinks = async () => {
    if (!linkingUser) return;
    setPendingUid(linkingUser.uid);
    setError(null);
    setMessage(null);
    try {
      const result = await adminApiRequest<{ ok: true; uid: string; studentIds: string[] }>(
        `/api/admin/users/${linkingUser.uid}/students`,
        {
          method: "PATCH",
          body: JSON.stringify({ studentIds: selectedStudentIds })
        }
      );
      setUsers((current) => current.map((user) => (user.uid === linkingUser.uid ? { ...user, studentIds: result.studentIds } : user)));
      setLinkingUser(null);
      setSelectedStudentIds([]);
      popup.success("Linked students updated");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unable to link students.";
      setError(msg);
      popup.error("Link failed", msg);
    } finally {
      setPendingUid(null);
    }
  };

  const isPermissionAllowed = (targetRole: Role, permission: Permission) => {
    const roleRecord = roleBySlug.get(targetRole);
    return hasPermissionFromList(targetRole, roleRecord?.permissions, permission);
  };

  const isRoleLockedForActor = (targetRole: Role) => {
    if (!canEditMatrix) return true;
    if (role !== "super_admin" && (targetRole === "super_admin" || targetRole === "settings_manager" || targetRole === role)) {
      return true;
    }
    return false;
  };

  const protectedReason = (targetRole: Role, permission: Permission, currentlyAllowed: boolean) => {
    if (!canEditMatrix) return "Read-only: missing roles.edit / permissions.edit permission.";
    if (role !== "super_admin" && (targetRole === "super_admin" || targetRole === "settings_manager" || targetRole === role)) {
      return "Only Super Admin can edit Super Admin, Settings Manager, or your own role.";
    }
    if (!currentlyAllowed) return "";
    if (targetRole === "super_admin" && SUPER_ADMIN_CRITICAL_PERMISSIONS.includes(permission)) {
      return "Critical Super Admin permissions cannot be removed.";
    }
    if (targetRole === role && SELF_LOCK_PERMISSIONS.includes(permission)) {
      return "You cannot remove your own permission to manage roles.";
    }
    return "";
  };

  const togglePermission = async (targetRole: Role, permission: Permission) => {
    const currentlyAllowed = isPermissionAllowed(targetRole, permission);
    const reason = protectedReason(targetRole, permission, currentlyAllowed);
    if (reason) {
      setError(reason);
      return;
    }

    const key = roleCellKey(targetRole, permission);
    setPendingCell(key);
    setError(null);
    setMessage(null);
    try {
      const result = await adminApiRequest<{ ok: true; role: RoleRecord }>("/api/admin/roles", {
        method: "PATCH",
        body: JSON.stringify({ role: targetRole, permission, allowed: !currentlyAllowed })
      });
      setRoles((current) => current.map((item) => (item.slug === result.role.slug ? result.role : item)));
      setMessage(`${ROLE_LABELS[targetRole]}: ${permission} ${!currentlyAllowed ? "enabled" : "disabled"}.`);
      if (targetRole === role) {
        await refreshClaims(auth.currentUser, true).catch(() => undefined);
        window.dispatchEvent(new CustomEvent("snhs-rbac-updated", { detail: { role: targetRole, permission } }));
      }
    } catch (err) {
      const msg = err instanceof AdminApiError ? err.message : "Unable to update permission.";
      setError(msg);
      popup.error("Permission update failed", msg);
    } finally {
      setPendingCell(null);
    }
  };

  const toggleModuleForRole = async (targetRole: Role, groupKey: string, groupPermissions: readonly Permission[]) => {
    if (isRoleLockedForActor(targetRole)) {
      setError("Only Super Admin can modify this role.");
      return;
    }
    const editablePerms = groupPermissions.filter((perm) => {
      const current = isPermissionAllowed(targetRole, perm);
      return !protectedReason(targetRole, perm, current);
    });
    if (editablePerms.length === 0) return;

    const allCurrentlyOn = editablePerms.every((perm) => isPermissionAllowed(targetRole, perm));
    const nextAllowed = !allCurrentlyOn;
    const bulkKey = `${targetRole}:${groupKey}`;
    setPendingBulkKey(bulkKey);
    setError(null);
    setMessage(null);

    try {
      const result = await adminApiRequest<{ ok: true; role: RoleRecord }>("/api/admin/roles", {
        method: "PATCH",
        body: JSON.stringify({
          role: targetRole,
          updates: editablePerms.map((permission) => ({ permission, allowed: nextAllowed }))
        })
      });
      setRoles((current) => current.map((item) => (item.slug === result.role.slug ? result.role : item)));
      setMessage(
        `${ROLE_LABELS[targetRole]}: ${nextAllowed ? "enabled" : "disabled"} ${editablePerms.length} permissions in ${groupKey}.`
      );
      if (targetRole === role) {
        await refreshClaims(auth.currentUser).catch(() => undefined);
        window.dispatchEvent(new CustomEvent("snhs-rbac-updated", { detail: { role: targetRole } }));
      }
    } catch (err) {
      const msg = err instanceof AdminApiError ? err.message : "Unable to update module permissions.";
      setError(msg);
      popup.error("Bulk update failed", msg);
    } finally {
      setPendingBulkKey(null);
    }
  };

  if (sessionLoading) {
    return (
      <>
        <PageHeader title="Users & Permission Matrix" description="Manage staff role access across every ERP module." />
        <section className="flex min-h-[300px] items-center justify-center p-4 md:p-7">
          <span className="inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground">
            <Loader2 size={16} className="animate-spin" /> Loading session...
          </span>
        </section>
      </>
    );
  }

  if (!canView) {
    return (
      <>
        <PageHeader title="Users & Permission Matrix" description="Manage staff role access across every ERP module." />
        <AccessNotice />
      </>
    );
  }

  const activeUsersCount = users.filter((u) => (u.status ?? "active") === "active").length;

  return (
    <>
      <PageHeader
        title="Users & Permission Matrix"
        description="Control module permissions per role and manage user account roles, status, and parent-student links."
      />

      <section className="space-y-5 p-4 md:p-7">
        {/* Top KPI + Section Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl border border-border bg-card p-1 shadow-sm">
            <button
              type="button"
              onClick={() => setTab("matrix")}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-extrabold transition ${
                tab === "matrix" ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <ShieldCheck size={15} /> Permission Matrix
              <span className={`rounded-full px-2 py-0.5 text-[10px] ${tab === "matrix" ? "bg-white/20 text-white" : "bg-muted text-foreground"}`}>
                {PERMISSION_MATRIX.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setTab("users")}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-extrabold transition ${
                tab === "users" ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Users size={15} /> User Accounts
              <span className={`rounded-full px-2 py-0.5 text-[10px] ${tab === "users" ? "bg-white/20 text-white" : "bg-muted text-foreground"}`}>
                {users.length}
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-muted-foreground">
            <span className="rounded-lg border border-border bg-card px-3 py-1.5">
              {ROLES.length} Roles · {ALL_KNOWN_PERMISSIONS.length} Permissions
            </span>
            <span className="rounded-lg border border-border bg-card px-3 py-1.5">
              {activeUsersCount} / {users.length} Active Users
            </span>
          </div>
        </div>

        {message && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#c8f0dc] bg-[#e6f8ef] px-4 py-3 text-sm font-semibold text-[#0f8d52] dark:border-emerald-800/50 dark:bg-emerald-950/40 dark:text-emerald-300">
            <span className="inline-flex items-center gap-2">
              <Check size={16} /> {message}
            </span>
            <button type="button" onClick={() => setMessage(null)} className="rounded p-0.5 hover:bg-black/5">
              <X size={15} />
            </button>
          </div>
        )}
        {error && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#ffd5da] bg-[#ffebed] px-4 py-3 text-sm font-semibold text-[#c83f4d] dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
            <span className="inline-flex items-center gap-2">
              <AlertCircle size={16} /> {error}
            </span>
            <button type="button" onClick={() => setError(null)} className="rounded p-0.5 hover:bg-black/5">
              <X size={15} />
            </button>
          </div>
        )}

        {tab === "matrix" && (
          <div className="card overflow-hidden">
            {/* Matrix Toolbar */}
            <div className="flex flex-col gap-3 border-b border-border bg-card p-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                  <SlidersHorizontal size={19} />
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-extrabold text-foreground">Role Permission Matrix</h2>
                    {!canEditMatrix && (
                      <span className="rounded-full bg-[#fff8ea] px-2.5 py-0.5 text-[11px] font-extrabold text-[#9f7116] dark:bg-amber-950/50 dark:text-amber-300">
                        Read Only
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs font-medium text-muted-foreground">
                    Changes save instantly to Firestore and control both navigation visibility and action buttons across modules.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[200px] flex-1 sm:flex-initial">
                  <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input
                    className="field !h-9 !pl-8 text-xs"
                    placeholder="Filter modules or actions…"
                    value={matrixQuery}
                    onChange={(e) => setMatrixQuery(e.target.value)}
                  />
                </div>
                <select
                  className="field !h-9 w-auto text-xs font-bold"
                  value={focusRole}
                  onChange={(e) => setFocusRole(e.target.value as Role | "all" | "staff_ops")}
                  aria-label="Filter roles in matrix"
                >
                  <option value="staff_ops">Back-office &amp; Teaching Roles (5)</option>
                  <option value="all">All Roles ({ROLES.length})</option>
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      Focus: {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="max-h-[72vh] overflow-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="sticky top-0 z-10 border-b border-border bg-muted/95 backdrop-blur">
                  <tr>
                    <th className="w-[210px] min-w-[190px] px-4 py-3 text-left text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                      Module ({filteredMatrix.length})
                    </th>
                    {visibleRoles.map((matrixRole) => {
                      const rec = roleBySlug.get(matrixRole);
                      const count = rec?.permissions.length ?? 0;
                      const locked = isRoleLockedForActor(matrixRole);
                      return (
                        <th key={matrixRole} className="min-w-[210px] border-l border-border/60 px-4 py-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-extrabold uppercase tracking-wider text-foreground">
                              {rec?.label ?? ROLE_LABELS[matrixRole]}
                            </span>
                            {locked && <Lock size={12} className="shrink-0 text-muted-foreground" />}
                          </div>
                          <span className="mt-0.5 block text-[11px] font-semibold text-muted-foreground">
                            {matrixRole === "super_admin" ? "Full Access" : `${count} granted`}
                          </span>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rolesLoading ? (
                    <tr>
                      <td className="px-5 py-10 text-center text-sm font-semibold text-muted-foreground" colSpan={visibleRoles.length + 1}>
                        <span className="inline-flex items-center gap-2">
                          <Loader2 size={16} className="animate-spin" /> Loading permission matrix…
                        </span>
                      </td>
                    </tr>
                  ) : filteredMatrix.length === 0 ? (
                    <tr>
                      <td className="px-5 py-10 text-center text-sm font-semibold text-muted-foreground" colSpan={visibleRoles.length + 1}>
                        No modules match &ldquo;{matrixQuery}&rdquo;.
                      </td>
                    </tr>
                  ) : (
                    filteredMatrix.map((group) => (
                      <tr key={group.key} className="align-top transition hover:bg-muted/20">
                        <td className="bg-muted/20 px-4 py-3.5">
                          <span className="block text-sm font-extrabold text-foreground">{group.label}</span>
                          <span className="mt-0.5 block text-[11px] font-semibold text-muted-foreground">
                            {group.permissions.length} permission{group.permissions.length === 1 ? "" : "s"}
                          </span>
                        </td>
                        {visibleRoles.map((matrixRole) => {
                          const roleLocked = isRoleLockedForActor(matrixRole);
                          const editableCount = group.permissions.filter((perm) => {
                            const curr = isPermissionAllowed(matrixRole, perm);
                            return !protectedReason(matrixRole, perm, curr);
                          }).length;
                          const allOn =
                            editableCount > 0 &&
                            group.permissions
                              .filter((perm) => !protectedReason(matrixRole, perm, isPermissionAllowed(matrixRole, perm)))
                              .every((perm) => isPermissionAllowed(matrixRole, perm));
                          const bulkBusy = pendingBulkKey === `${matrixRole}:${group.key}`;

                          return (
                            <td key={`${group.key}-${matrixRole}`} className="border-l border-border/50 px-3.5 py-3">
                              <div className="mb-2 flex items-center justify-between gap-2">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                                  {group.permissions.filter((p) => isPermissionAllowed(matrixRole, p)).length}/{group.permissions.length} active
                                </span>
                                {!roleLocked && editableCount > 1 && (
                                  <button
                                    type="button"
                                    disabled={bulkBusy}
                                    onClick={() => void toggleModuleForRole(matrixRole, group.key, group.permissions)}
                                    className="rounded-md border border-border bg-card px-2 py-0.5 text-[10px] font-extrabold text-primary transition hover:bg-primary hover:text-primary-foreground disabled:opacity-50"
                                  >
                                    {bulkBusy ? "Saving…" : allOn ? "Clear all" : "Allow all"}
                                  </button>
                                )}
                              </div>

                              <div className="flex flex-wrap gap-1.5">
                                {group.permissions.map((permission) => {
                                  const allowed = isPermissionAllowed(matrixRole, permission);
                                  const key = roleCellKey(matrixRole, permission);
                                  const loadingCell = pendingCell === key || bulkBusy;
                                  const reason = protectedReason(matrixRole, permission, allowed);
                                  const disabled = loadingCell || Boolean(reason) || !canEditMatrix;
                                  const title = reason || `${permission} (${allowed ? "click to disable" : "click to enable"})`;
                                  return (
                                    <button
                                      key={permission}
                                      type="button"
                                      role="switch"
                                      aria-checked={allowed}
                                      disabled={disabled}
                                      title={title}
                                      onClick={() => void togglePermission(matrixRole, permission)}
                                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-extrabold capitalize transition ${
                                        allowed
                                          ? "border-emerald-600/30 bg-emerald-500/15 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/20 dark:text-emerald-300"
                                          : "border-border bg-muted/60 text-muted-foreground hover:border-primary/40 hover:text-foreground"
                                      } ${disabled ? "cursor-not-allowed opacity-65" : "cursor-pointer"}`}
                                    >
                                      {loadingCell ? (
                                        <Loader2 size={11} className="animate-spin" />
                                      ) : reason ? (
                                        <Lock size={10} />
                                      ) : (
                                        <span className={`h-2 w-2 rounded-full ${allowed ? "bg-emerald-500" : "bg-slate-400/70"}`} />
                                      )}
                                      {actionLabel(permission)}
                                    </button>
                                  );
                                })}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === "users" && (
          <>
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter users by staff type">
              {([
                { id: "all", label: "All Users", count: userGroupCounts.all },
                { id: "teachers", label: "Teachers", count: userGroupCounts.teachers },
                { id: "drivers", label: "Drivers", count: userGroupCounts.drivers },
                { id: "admins", label: "Admins & Staff", count: userGroupCounts.admins },
                { id: "parents", label: "Parents", count: userGroupCounts.parents }
              ] as const).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => {
                    setUserGroupFilter(chip.id);
                    setUserRoleFilter("all");
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                    userGroupFilter === chip.id
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-card text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <span>{chip.label}</span>
                  <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-extrabold text-foreground">
                    {chip.count}
                  </span>
                </button>
              ))}
            </div>
            <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  className="field !pl-10"
                  placeholder="Search users by name, email, or employee ID"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <select
                  className="field w-auto text-xs font-bold"
                  value={userRoleFilter}
                  onChange={(e) => {
                    setUserRoleFilter(e.target.value);
                    setUserGroupFilter("all");
                  }}
                  aria-label="Filter users by role"
                >
                  <option value="all">All Roles</option>
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
                <select
                  className="field w-auto text-xs font-bold"
                  value={userStatusFilter}
                  onChange={(e) => setUserStatusFilter(e.target.value)}
                  aria-label="Filter users by status"
                >
                  <option value="all">All Statuses</option>
                  <option value="active">Active Only</option>
                  <option value="inactive">Inactive Only</option>
                </select>
              </div>
            </div>

            <div className="card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="border-b border-border bg-muted">
                    <tr>
                      <th className="px-3 py-3 text-xs font-bold uppercase tracking-[0.03em] text-muted-foreground">User</th>
                      <th className="px-3 py-3 text-xs font-bold uppercase tracking-[0.03em] text-muted-foreground">Login ID</th>
                      <th className="px-3 py-3 text-xs font-bold uppercase tracking-[0.03em] text-muted-foreground">Status</th>
                      <th className="px-3 py-3 text-xs font-bold uppercase tracking-[0.03em] text-muted-foreground">Role</th>
                      <th className="px-3 py-3 text-right text-xs font-bold uppercase tracking-[0.03em] text-muted-foreground">Portal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <tr>
                        <td className="px-5 py-8 text-center text-sm font-semibold text-muted-foreground" colSpan={5}>
                          <span className="inline-flex items-center gap-2">
                            <Loader2 size={16} className="animate-spin" /> Loading users...
                          </span>
                        </td>
                      </tr>
                    ) : filteredUsers.length === 0 ? (
                      <tr>
                        <td className="px-5 py-8 text-center text-sm font-semibold text-muted-foreground" colSpan={5}>
                          No users match the selected filters.
                        </td>
                      </tr>
                    ) : (
                      filteredUsers.map((user) => (
                        <tr key={user.uid} className="border-b border-border last:border-b-0 hover:bg-muted/20">
                          <td className="px-3 py-3">
                            <span className="flex flex-wrap items-center gap-2">
                              <span className="font-extrabold text-foreground">{user.displayName}</span>
                              {user.driverId && (
                                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-extrabold uppercase text-primary">
                                  Driver
                                </span>
                              )}
                            </span>
                            <span className="block text-xs font-medium text-muted-foreground">
                              {user.email || (user.employeeId ? `Login ID: ${user.employeeId}` : "ERP Account")}
                            </span>
                          </td>
                          <td className="px-3 py-3 font-medium text-muted-foreground">{user.employeeId ?? "--"}</td>
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-2">
                              <span
                                className={
                                  user.status === "inactive"
                                    ? "rounded-full bg-[#ffebed] px-3 py-1 text-xs font-extrabold text-[#c83f4d] dark:bg-red-950/50 dark:text-red-300"
                                    : "rounded-full bg-[#e6f8ef] px-3 py-1 text-xs font-extrabold text-[#0f8d52] dark:bg-emerald-950/50 dark:text-emerald-300"
                                }
                              >
                                {user.status ?? "active"}
                              </span>
                              <button
                                type="button"
                                className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] font-extrabold text-muted-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                                disabled={pendingStatusUid === user.uid || !sessionHasPermission("users.edit") || user.uid === auth.currentUser?.uid}
                                title={
                                  user.uid === auth.currentUser?.uid
                                    ? "You cannot deactivate your own account"
                                    : user.status === "inactive"
                                      ? "Activate account"
                                      : "Deactivate account"
                                }
                                onClick={() => void changeStatus(user, user.status === "inactive" ? "active" : "inactive")}
                              >
                                {pendingStatusUid === user.uid ? (
                                  <Loader2 size={12} className="animate-spin" />
                                ) : user.status === "inactive" ? (
                                  <UserCheck size={12} />
                                ) : (
                                  <UserX size={12} />
                                )}
                                {user.status === "inactive" ? "Activate" : "Deactivate"}
                              </button>
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <div className="relative min-w-[155px] max-w-[200px]">
                              <select
                                className="field pr-10"
                                value={user.role ?? ""}
                                disabled={pendingUid === user.uid || !sessionHasPermission("users.edit")}
                                onChange={(event) => void changeRole(user.uid, event.target.value as Role)}
                              >
                                <option value="" disabled>
                                  Unknown role
                                </option>
                                {ROLES.map((option) => (
                                  <option key={option} value={option}>
                                    {ROLE_LABELS[option]}
                                  </option>
                                ))}
                              </select>
                              {pendingUid === user.uid && (
                                <Loader2 size={16} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-muted-foreground" />
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-2">
                              {user.role === "parent" && (
                                <button
                                  className="btn-secondary"
                                  type="button"
                                  onClick={() => openLinkStudents(user)}
                                  disabled={!sessionHasPermission("users.edit")}
                                >
                                  <Link2 size={15} /> {user.studentIds?.length ? `${user.studentIds.length} linked` : "Link students"}
                                </button>
                              )}
                              {user.role && user.role !== "parent" && user.role !== "driver" && (
                                <button
                                  className="btn-secondary"
                                  type="button"
                                  onClick={() => openAttendanceLink(user)}
                                  disabled={!sessionHasPermission("users.edit")}
                                  title="Link eSSL Biometric ID, Face Attendance & My Attendance while preserving role"
                                >
                                  <Link2 size={15} /> {user.teacherId ? `Att: ${user.employeeId || "Linked"}` : "Link Attendance"}
                                </button>
                              )}
                              {sessionHasPermission("users.delete") && (
                                <button
                                  type="button"
                                  className="inline-flex items-center gap-1 rounded-lg border border-destructive/30 px-2.5 py-1.5 text-xs font-extrabold text-destructive transition hover:bg-destructive/10 disabled:cursor-not-allowed disabled:opacity-40"
                                  disabled={
                                    pendingDeleteUid === user.uid ||
                                    user.uid === auth.currentUser?.uid ||
                                    (user.role === "super_admin" && role !== "super_admin")
                                  }
                                  title={
                                    user.uid === auth.currentUser?.uid
                                      ? "You cannot delete your own account"
                                      : user.role === "super_admin" && role !== "super_admin"
                                        ? "Only Super Admin can delete a Super Admin"
                                        : "Permanently delete user"
                                  }
                                  onClick={() => void deleteUser(user)}
                                >
                                  {pendingDeleteUid === user.uid ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                                  Delete
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </section>

      {attendanceUser && (
        <OverlayPortal>
          <div className="fixed inset-0 z-[120] flex items-center justify-center bg-[#10122d]/50 p-4 backdrop-blur-sm">
            <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-5 shadow-2xl md:p-6">
              <div className="mb-4 flex items-start justify-between gap-4">
                <div>
                  <h2 className="flex items-center gap-2 text-lg font-extrabold text-foreground">
                    <Link2 size={19} className="text-primary" /> Link Staff Attendance Profile
                  </h2>
                  <p className="mt-0.5 text-xs font-medium text-muted-foreground">
                    Links {attendanceUser.displayName} ({ROLE_LABELS[attendanceUser.role ?? "admin"]}) for My Attendance, eSSL Biometric &amp; Face Kiosk without changing their role.
                  </p>
                </div>
                <button
                  className="grid h-9 w-9 place-items-center rounded-xl text-muted-foreground hover:bg-muted"
                  type="button"
                  onClick={() => setAttendanceUser(null)}
                >
                  <X size={18} />
                </button>
              </div>
              <div className="grid gap-3">
                <label className="space-y-1 text-xs font-bold text-foreground">
                  <span>Full Name</span>
                  <input
                    className="field"
                    value={attendanceForm.fullName}
                    onChange={(e) => setAttendanceForm((f) => ({ ...f, fullName: e.target.value }))}
                  />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1 text-xs font-bold text-foreground">
                    <span>Employee ID</span>
                    <input
                      className="field uppercase"
                      value={attendanceForm.employeeId}
                      onChange={(e) => setAttendanceForm((f) => ({ ...f, employeeId: e.target.value }))}
                    />
                  </label>
                  <label className="space-y-1 text-xs font-bold text-foreground">
                    <span>eSSL Biometric User ID</span>
                    <input
                      className="field"
                      placeholder="e.g. 101"
                      value={attendanceForm.biometricUserId}
                      onChange={(e) => setAttendanceForm((f) => ({ ...f, biometricUserId: e.target.value }))}
                    />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1 text-xs font-bold text-foreground">
                    <span>Shift</span>
                    <select
                      className="field"
                      value={attendanceForm.employmentType}
                      onChange={(e) =>
                        setAttendanceForm((f) => ({
                          ...f,
                          employmentType: e.target.value as "full_time" | "part_time_morning" | "part_time_afternoon"
                        }))
                      }
                    >
                      <option value="full_time">Full-time</option>
                      <option value="part_time_morning">Part-time Morning</option>
                      <option value="part_time_afternoon">Part-time Afternoon</option>
                    </select>
                  </label>
                  <label className="space-y-1 text-xs font-bold text-foreground">
                    <span>Base Salary (₹)</span>
                    <input
                      className="field"
                      type="number"
                      min="0"
                      value={attendanceForm.baseSalary}
                      onChange={(e) => setAttendanceForm((f) => ({ ...f, baseSalary: e.target.value }))}
                    />
                  </label>
                </div>
                <label className="mt-1 flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-muted/30 px-3 py-2.5 text-xs font-bold text-foreground">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[#3033a1]"
                    checked={attendanceForm.excludeFromPayroll}
                    onChange={(e) => setAttendanceForm((f) => ({ ...f, excludeFromPayroll: e.target.checked }))}
                  />
                  Exclude from Monthly Salary Payroll (track attendance &amp; biometrics only)
                </label>
              </div>
              <div className="mt-5 flex justify-end gap-2">
                <button className="btn-secondary" type="button" onClick={() => setAttendanceUser(null)}>
                  Cancel
                </button>
                <button
                  className="btn-primary"
                  type="button"
                  disabled={pendingUid === attendanceUser.uid || !attendanceForm.fullName.trim() || !attendanceForm.employeeId.trim()}
                  onClick={() => void saveAttendanceLink()}
                >
                  <Link2 size={16} /> {pendingUid === attendanceUser.uid ? "Linking…" : "Save Attendance Link"}
                </button>
              </div>
            </div>
          </div>
        </OverlayPortal>
      )}

      {linkingUser && (
        <OverlayPortal>
          <div className="fixed inset-0 z-[120] flex items-center justify-center bg-[#10122d]/50 p-4 backdrop-blur-sm">
            <div className="w-full max-w-3xl rounded-2xl border border-border bg-card p-5 shadow-2xl md:p-6">
              <div className="mb-4 flex items-start justify-between gap-4">
                <div>
                  <h2 className="flex items-center gap-2 text-lg font-extrabold text-foreground">
                    <UserCog size={19} className="text-primary" /> Link Students
                  </h2>
                  <p className="mt-0.5 text-sm font-medium text-muted-foreground">
                    {linkingUser.displayName} · {ROLE_LABELS[linkingUser.role ?? "parent"]}
                  </p>
                </div>
                <button
                  className="grid h-9 w-9 place-items-center rounded-xl text-muted-foreground hover:bg-muted"
                  type="button"
                  onClick={() => setLinkingUser(null)}
                  title="Close"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="relative mb-3">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  className="field !pl-9 text-sm"
                  placeholder="Search student by name, admission no, or class…"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                />
              </div>
              <div className="max-h-[380px] overflow-y-auto rounded-xl border border-border">
                {filteredStudents.map((student) => (
                  <label
                    key={student.id}
                    className="flex cursor-pointer items-center gap-3 border-b border-border px-4 py-3 last:border-b-0 hover:bg-muted/50"
                  >
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-[#3033a1]"
                      checked={selectedStudentIds.includes(student.id)}
                      onChange={() => toggleStudent(student.id)}
                    />
                    <span className="min-w-0">
                      <span className="block font-bold text-foreground">{student.studentName}</span>
                      <span className="block text-xs font-medium text-muted-foreground">
                        {student.admissionNumber ?? student.id} · Class {student.class ?? "--"}
                        {student.section ?? ""}
                      </span>
                    </span>
                  </label>
                ))}
                {!filteredStudents.length && (
                  <p className="p-5 text-center text-sm font-semibold text-muted-foreground">No matching students found.</p>
                )}
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-muted-foreground">{selectedStudentIds.length} student(s) selected</span>
                <div className="flex gap-2">
                  <button className="btn-secondary" type="button" onClick={() => setLinkingUser(null)}>
                    Cancel
                  </button>
                  <button
                    className="btn-primary"
                    type="button"
                    onClick={() => void saveStudentLinks()}
                    disabled={pendingUid === linkingUser.uid}
                  >
                    <Link2 size={16} /> {pendingUid === linkingUser.uid ? "Saving..." : "Save links"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </OverlayPortal>
      )}
    </>
  );
}
