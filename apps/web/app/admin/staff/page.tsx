"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Bus, GraduationCap, RefreshCw, Search, ShieldCheck, UserCheck, Users } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { ResponsiveTable, type Column } from "@/components/ResponsiveTable";
import { PaginationControls } from "@/components/PaginationControls";
import { useAdminSession } from "@/components/AdminSessionContext";
import { usePopup } from "@/components/CenterPopup";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";

type StaffDirectoryRow = Record<string, unknown> & {
  id?: string;
  uid?: string;
  fullName?: string;
  name?: string;
  displayName?: string;
  employeeId?: string;
  biometricUserId?: string;
  role?: string;
  designation?: string;
  subject?: string;
  department?: string;
  phone?: string;
  mobile?: string;
  email?: string;
  status?: string;
  userStatus?: string;
  loginLinked?: boolean;
  noDriverRecord?: boolean;
  vehicleId?: string;
  vehicleRegNo?: string;
  driverId?: string;
};

type StaffDirectoryResponse = {
  ok: boolean;
  teachers?: StaffDirectoryRow[];
  drivers?: StaffDirectoryRow[];
  office?: StaffDirectoryRow[];
  other?: StaffDirectoryRow[];
};

type StaffTab = "teachers" | "drivers" | "office" | "other";

const PAGE_SIZE = 25;

function text(value: unknown, fallback = ""): string {
  if (typeof value === "string") return value.trim() || fallback;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return fallback;
}

function rowDisplayName(row: StaffDirectoryRow): string {
  return text(row.fullName) || text(row.name) || text(row.displayName) || text(row.email) || "Unnamed Staff";
}

function rowKey(row: StaffDirectoryRow): string {
  return (
    text(row.id) ||
    text(row.uid) ||
    text(row.driverId) ||
    text(row.employeeId) ||
    text(row.email) ||
    rowDisplayName(row)
  );
}

export default function UnifiedStaffDirectoryPage() {
  const { role, hasPermission } = useAdminSession();
  const popup = usePopup();
  const canView = hasPermission("staff.view");
  const canReclassify = role === "super_admin" || role === "admin";
  const [busyStaffId, setBusyStaffId] = useState<string | null>(null);

  const [tab, setTab] = useState<StaffTab>("teachers");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [directory, setDirectory] = useState<{
    teachers: StaffDirectoryRow[];
    drivers: StaffDirectoryRow[];
    office: StaffDirectoryRow[];
    other: StaffDirectoryRow[];
  }>({ teachers: [], drivers: [], office: [], other: [] });

  const loadDirectory = useCallback(async () => {
    if (!canView) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await adminApiRequest<StaffDirectoryResponse>("/api/admin/staff/directory");
      setDirectory({
        teachers: Array.isArray(res.teachers) ? res.teachers : [],
        drivers: Array.isArray(res.drivers) ? res.drivers : [],
        office: Array.isArray(res.office) ? res.office : [],
        other: Array.isArray(res.other) ? res.other : []
      });
    } catch (err) {
      setError(err instanceof AdminApiError ? err.message : "Failed to load staff directory.");
    } finally {
      setLoading(false);
    }
  }, [canView]);

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  const activeRows = useMemo(() => directory[tab] || [], [directory, tab]);

  const filteredRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    return activeRows.filter((row) => {
      const effectiveStatus = (text(row.status) || text(row.userStatus) || "active").toLowerCase();
      if (statusFilter === "active" && effectiveStatus !== "active") return false;
      if (statusFilter === "inactive" && effectiveStatus === "active") return false;
      if (!query) return true;
      const haystack = [
        rowDisplayName(row),
        text(row.employeeId),
        text(row.biometricUserId),
        text(row.role),
        text(row.designation),
        text(row.subject),
        text(row.department),
        text(row.phone),
        text(row.mobile),
        text(row.email)
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [activeRows, search, statusFilter]);

  useEffect(() => {
    setPage(0);
  }, [tab, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pagedRows = useMemo(
    () => filteredRows.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE),
    [filteredRows, safePage]
  );

  const columns = useMemo<Column<StaffDirectoryRow>[]>(() => {
    const base: Column<StaffDirectoryRow>[] = [
      {
        key: "name",
        header: "Staff Member",
        primary: true,
        cell: (row) => (
          <div>
            <p className="font-bold text-[#1f2440]">{rowDisplayName(row)}</p>
            <p className="text-xs font-medium text-[#6f789b]">
              {text(row.designation) || text(row.role) || (tab === "teachers" ? "Teacher" : tab === "drivers" ? "Driver" : "Staff")}
            </p>
          </div>
        )
      },
      {
        key: "ids",
        header: "Emp ID / Bio ID",
        cell: (row) => (
          <div className="space-y-0.5 text-xs">
            <p className="font-bold text-[#303247]">{text(row.employeeId, "No Emp ID")}</p>
            {text(row.biometricUserId) ? (
              <p className="font-semibold text-[#5b6488]">Bio: {text(row.biometricUserId)}</p>
            ) : (
              <p className="text-[#969fbe]">No Bio ID</p>
            )}
          </div>
        )
      },
      {
        key: "assignment",
        header: tab === "drivers" ? "Transport & Master" : "Department / Subject",
        cell: (row) => {
          if (tab === "drivers") {
            return (
              <div className="space-y-0.5 text-xs">
                <p className="font-semibold text-[#303247]">
                  {text(row.vehicleRegNo)
                    ? `Vehicle: ${text(row.vehicleRegNo)}`
                    : text(row.vehicleId)
                      ? "Vehicle Assigned"
                      : "Unassigned Vehicle"}
                </p>
                {row.noDriverRecord && (
                  <span className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                    Missing Driver Profile
                  </span>
                )}
              </div>
            );
          }
          return (
            <div className="space-y-0.5 text-xs">
              <p className="font-semibold text-[#303247]">{text(row.subject) || text(row.department) || "General"}</p>
              {text(row.department) && text(row.subject) && (
                <p className="text-[#7d86a8]">{text(row.department)}</p>
              )}
            </div>
          );
        }
      },
      {
        key: "contact",
        header: "Contact",
        cell: (row) => (
          <div className="space-y-0.5 text-xs">
            <p className="font-semibold text-[#303247]">{text(row.phone) || text(row.mobile) || "—"}</p>
            <p className="text-[#7d86a8]">{text(row.email) || (row.loginLinked ? "Login Active" : "No Email")}</p>
          </div>
        )
      },
      {
        key: "account",
        header: "Status & Access",
        cell: (row) => {
          const active = (text(row.status) || text(row.userStatus) || "active").toLowerCase() === "active";
          const hasLogin = Boolean(row.loginLinked || text(row.uid) || tab === "office" || tab === "other");
          return (
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  active ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-700"
                }`}
              >
                {active ? "Active" : text(row.status, "Inactive")}
              </span>
              {hasLogin && (
                <span className="inline-flex rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
                  Login Linked
                </span>
              )}
            </div>
          );
        }
      }
    ];
    if (canReclassify && (tab === "office" || tab === "teachers")) {
      base.push({
        key: "reclassify",
        header: "Category",
        cell: (row) => {
          const staffId = text(row.id);
          if (!staffId || tab === "office" && !row.employeeId && !row.subject && !row.department) {
            return <span className="text-xs text-[#969fbe]">Role account</span>;
          }
          const target = tab === "office" ? "teacher" : "support";
          return (
            <button
              type="button"
              disabled={busyStaffId === staffId}
              onClick={() => void handleReclassify(staffId, target, rowDisplayName(row))}
              className="rounded-lg border border-[#dfe3f1] bg-white px-2.5 py-1 text-xs font-bold text-[#3033a1] hover:bg-[#f4f6ff] disabled:opacity-50"
            >
              {busyStaffId === staffId
                ? "Updating…"
                : tab === "office"
                  ? "Move to Teachers"
                  : "Move to Support"}
            </button>
          );
        }
      });
    }
    return base;
  }, [busyStaffId, canReclassify, tab]);

  const handleReclassify = async (
    staffId: string,
    targetCategory: "teacher" | "support",
    displayName: string
  ) => {
    const ok = await popup.confirm(
      targetCategory === "teacher" ? `Move ${displayName} to Teachers?` : `Move ${displayName} to Office & Support?`,
      targetCategory === "teacher"
        ? "They will appear in Teacher Management and Teaching Faculty lists."
        : "They will appear under Office & Support Staff.",
      { okLabel: "Update Category" }
    );
    if (!ok) return;
    setBusyStaffId(staffId);
    try {
      await adminApiRequest("/api/admin/staff/reclassify", {
        method: "POST",
        body: JSON.stringify({ staffId, targetCategory })
      });
      popup.success("Category updated", `${displayName} moved to ${targetCategory === "teacher" ? "Teachers" : "Office & Support"}.`);
      await loadDirectory();
    } catch (err) {
      popup.error("Update failed", err instanceof AdminApiError ? err.message : "Could not update category.");
    } finally {
      setBusyStaffId(null);
    }
  };

  if (!canView) {
    return (
      <>
        <PageHeader title="Staff Directory" description="Separated view of teachers, drivers, and office/admin staff." />
        <section className="p-4 md:p-7">
          <div className="card p-6 text-sm font-semibold text-rose-700">
            Access denied. You need `staff.view` permission to view the staff directory.
          </div>
        </section>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Staff Directory"
        description="Unified directory strictly separated into Teaching Faculty, Drivers & Transport, Office & Support Staff, and Unlinked Accounts."
        action={
          <div className="flex flex-wrap gap-2">
            <Link
              href="/admin/teachers"
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#dfe3f1] bg-white px-3.5 text-sm font-bold text-[#303247] hover:bg-[#f6f7fc]"
            >
              <GraduationCap size={15} /> Manage Teachers
            </Link>
            <Link
              href="/admin/transport/drivers"
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#dfe3f1] bg-white px-3.5 text-sm font-bold text-[#303247] hover:bg-[#f6f7fc]"
            >
              <Bus size={15} /> Manage Drivers
            </Link>
            <Link
              href="/admin/users"
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#dfe3f1] bg-white px-3.5 text-sm font-bold text-[#303247] hover:bg-[#f6f7fc]"
            >
              <ShieldCheck size={15} /> Users & Roles
            </Link>
            <button
              type="button"
              onClick={() => void loadDirectory()}
              disabled={loading}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-3.5 text-sm font-bold text-white disabled:opacity-60"
            >
              <RefreshCw size={15} className={loading ? "animate-spin" : ""} /> Refresh
            </button>
          </div>
        }
      />

      <section className="space-y-5 p-4 md:p-7">
        {error && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
            {error}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="card p-4">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#7d86a8]">
              <span>Teachers</span>
              <GraduationCap size={16} className="text-indigo-600" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-[#1f2440]">{directory.teachers.length}</p>
            <p className="mt-0.5 text-xs text-[#6f789b]">Classroom & teaching faculty</p>
          </div>
          <div className="card p-4">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#7d86a8]">
              <span>Drivers</span>
              <Bus size={16} className="text-amber-600" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-[#1f2440]">{directory.drivers.length}</p>
            <p className="mt-0.5 text-xs text-[#6f789b]">Bus & transport operators</p>
          </div>
          <div className="card p-4">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#7d86a8]">
              <span>Office & Admin</span>
              <Users size={16} className="text-emerald-600" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-[#1f2440]">{directory.office.length}</p>
            <p className="mt-0.5 text-xs text-[#6f789b]">Principal, accountant, clerk & support</p>
          </div>
          <div className="card p-4">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#7d86a8]">
              <span>Unlinked Logins</span>
              <UserCheck size={16} className="text-slate-500" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-[#1f2440]">{directory.other.length}</p>
            <p className="mt-0.5 text-xs text-[#6f789b]">Teacher logins without profile row</p>
          </div>
        </div>

        <div className="card space-y-4 p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-2">
              {([
                { id: "teachers", label: `Teachers (${directory.teachers.length})` },
                { id: "drivers", label: `Drivers (${directory.drivers.length})` },
                { id: "office", label: `Office & Support (${directory.office.length})` },
                { id: "other", label: `Unlinked Logins (${directory.other.length})` }
              ] as const).map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`rounded-xl px-3.5 py-2 text-sm font-bold transition ${
                      active
                        ? "bg-primary text-white shadow-sm"
                        : "border border-[#dfe3f1] bg-white text-[#4b5375] hover:bg-[#f6f7fc]"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[230px] flex-1 sm:flex-none">
                <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#8c94b4]" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, Emp ID, Bio ID, phone..."
                  className="input h-10 w-full pl-9 text-sm"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as "all" | "active" | "inactive")}
                className="input h-10 text-sm font-semibold"
                aria-label="Filter staff by status"
              >
                <option value="all">All Status</option>
                <option value="active">Active Only</option>
                <option value="inactive">Inactive Only</option>
              </select>
            </div>
          </div>

          {loading ? (
            <div className="p-8 text-center text-sm font-semibold text-[#7d86a8]">Loading staff directory...</div>
          ) : (
            <>
              <ResponsiveTable
                columns={columns}
                rows={pagedRows}
                rowKey={rowKey}
                empty="No staff records found in this category matching your filter."
              />
              {filteredRows.length > 0 && (
                <PaginationControls
                  page={safePage}
                  pageSize={PAGE_SIZE}
                  itemCount={pagedRows.length}
                  totalItems={filteredRows.length}
                  itemLabel="staff records"
                  hasPrevious={safePage > 0}
                  hasNext={safePage + 1 < totalPages}
                  onPrevious={() => setPage((prev) => Math.max(0, prev - 1))}
                  onNext={() => setPage((prev) => Math.min(totalPages - 1, prev + 1))}
                />
              )}
            </>
          )}
        </div>
      </section>
    </>
  );
}
