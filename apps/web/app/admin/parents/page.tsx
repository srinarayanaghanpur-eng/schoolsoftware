"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Copy,
  Download,
  Edit3,
  Eye,
  GraduationCap,
  KeyRound,
  LayoutGrid,
  LayoutList,
  Link2,
  Link2Off,
  Loader2,
  Mail,
  MoreHorizontal,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  Unlink,
  UserCheck,
  UserPlus,
  Users,
  X
} from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { PasswordInput } from "@/components/PasswordInput";
import { useAdminSession } from "@/components/AdminSessionContext";
import { useOptionalActiveSchool } from "@/components/ActiveSchoolContext";
import { usePopup } from "@/components/CenterPopup";
import OverlayPortal from "@/components/OverlayPortal";
import RowContextMenu, { type ContextMenuItem } from "@/components/RowContextMenu";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";

type LinkedChild = {
  linkId: string;
  studentId: string;
  studentName: string;
  admissionNumber: string;
  className: string;
  section: string;
  relationship: string;
  isPrimary: boolean;
  status: string;
  totalFeesDue: number;
  branchId: string;
};

type ParentRow = {
  uid: string;
  id: string;
  displayName: string;
  phone: string;
  email: string;
  employeeId: string;
  status: "active" | "inactive";
  createdAt: string;
  linkedCount: number;
  children: LinkedChild[];
  totalFamilyDue: number;
};

type DirectorySummary = {
  totalFamilies: number;
  activeFamilies: number;
  inactiveFamilies: number;
  linkedFamilies: number;
  unlinkedFamilies: number;
  multiChildFamilies: number;
  totalFamilyDue: number;
};

type PaginationMeta = {
  page: number;
  pageSize: number;
  totalFiltered: number;
  totalPages: number;
  hasPrev: boolean;
  hasNext: boolean;
};

type ParentDirectoryResponse = {
  ok: boolean;
  parents: ParentRow[];
  classes: string[];
  summary: DirectorySummary;
  pagination: PaginationMeta;
};

type SearchStudent = {
  id: string;
  studentName: string;
  admissionNumber: string;
  class: string;
  section?: string;
};

type DrawerTab = "children" | "edit" | "security";

const RELATIONS = ["father", "mother", "guardian", "other"] as const;
const PAGE_SIZES = [10, 25, 50, 100] as const;

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "PA";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function inr(value: number): string {
  return `₹${Math.round(Number(value || 0)).toLocaleString("en-IN")}`;
}

export default function ParentsPage() {
  const { hasPermission } = useAdminSession();
  const { activeBranchId } = useOptionalActiveSchool();
  const popup = usePopup();

  const canCreate = hasPermission("parents.create");
  const canEdit = hasPermission("parents.edit");

  const [parents, setParents] = useState<ParentRow[]>([]);
  const [classes, setClasses] = useState<string[]>([]);
  const [summary, setSummary] = useState<DirectorySummary>({
    totalFamilies: 0,
    activeFamilies: 0,
    inactiveFamilies: 0,
    linkedFamilies: 0,
    unlinkedFamilies: 0,
    multiChildFamilies: 0,
    totalFamilyDue: 0
  });
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    pageSize: 25,
    totalFiltered: 0,
    totalPages: 1,
    hasPrev: false,
    hasNext: false
  });

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  // Filters & Table UI State
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [linkFilter, setLinkFilter] = useState<"all" | "linked" | "unlinked" | "siblings">("all");
  const [sortBy, setSortBy] = useState<"name_asc" | "name_desc" | "children_desc" | "due_desc" | "recent">("name_asc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(25);
  const [viewMode, setViewMode] = useState<"table" | "grid">("table");
  const [showColumnMenu, setShowColumnMenu] = useState(false);
  const [visibleCols, setVisibleCols] = useState({
    contact: true,
    children: true,
    due: true,
    status: true
  });

  // Create Modal
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ fullName: "", phone: "", loginId: "", email: "", password: "", confirmPassword: "" });

  // Slide-over Family 360° Drawer
  const [activeParentUid, setActiveParentUid] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("children");
  const [editForm, setEditForm] = useState({ fullName: "", phone: "", email: "" });
  const [savingEdit, setSavingEdit] = useState(false);
  const [passForm, setPassForm] = useState({ password: "", confirmPassword: "" });
  const [savingPass, setSavingPass] = useState(false);
  const [linkSearch, setLinkSearch] = useState("");
  const [debouncedLinkSearch, setDebouncedLinkSearch] = useState("");
  const [linkStudents, setLinkStudents] = useState<SearchStudent[]>([]);
  const [loadingLinkStudents, setLoadingLinkStudents] = useState(false);
  const [linkRelation, setLinkRelation] = useState<(typeof RELATIONS)[number]>("father");
  const [linkActionBusy, setLinkActionBusy] = useState<string | null>(null);

  const [rowMenu, setRowMenu] = useState<{ x: number; y: number; items: ContextMenuItem[] } | null>(null);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedLinkSearch(linkSearch.trim()), 260);
    return () => window.clearTimeout(timer);
  }, [linkSearch]);

  const loadDirectory = useCallback(
    async (opts?: { fresh?: boolean }) => {
      const seq = ++requestSeqRef.current;
      if (opts?.fresh) setRefreshing(true);
      else setLoading(true);

      try {
        const params = new URLSearchParams({
          page: String(page),
          pageSize: String(pageSize),
          sort: sortBy,
          linkStatus: linkFilter
        });
        if (debouncedSearch) params.set("q", debouncedSearch);
        if (classFilter) params.set("classId", classFilter);
        if (statusFilter !== "all") params.set("status", statusFilter);
        if (activeBranchId) params.set("branchId", activeBranchId);
        if (opts?.fresh) params.set("fresh", "1");

        const res = await adminApiRequest<ParentDirectoryResponse>(`/api/admin/parents?${params.toString()}`, undefined, {
          fresh: Boolean(opts?.fresh)
        });
        if (requestSeqRef.current !== seq) return;

        setParents(res.parents ?? []);
        setClasses(res.classes ?? []);
        setSummary(res.summary);
        setPagination(res.pagination);
        if (res.pagination?.page && res.pagination.page !== page) {
          setPage(res.pagination.page);
        }
        setError("");
      } catch (err) {
        if (requestSeqRef.current !== seq) return;
        setError(err instanceof AdminApiError ? err.message : "Failed to load parent directory.");
      } finally {
        if (requestSeqRef.current === seq) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [activeBranchId, classFilter, debouncedSearch, linkFilter, page, pageSize, sortBy, statusFilter]
  );

  useEffect(() => {
    if (hasPermission("parents.view")) {
      void loadDirectory();
    }
  }, [hasPermission, loadDirectory]);

  const activeParent = useMemo(
    () => parents.find((p) => p.uid === activeParentUid) ?? null,
    [activeParentUid, parents]
  );

  const openFamilyDrawer = (p: ParentRow, tab: DrawerTab = "children") => {
    setActiveParentUid(p.uid);
    setDrawerTab(tab);
    setEditForm({ fullName: p.displayName, phone: p.phone, email: p.email || "" });
    setPassForm({ password: "", confirmPassword: "" });
    setLinkSearch("");
    setDebouncedLinkSearch("");
  };

  useEffect(() => {
    if (!activeParentUid || drawerTab !== "children") return;
    let cancelled = false;
    (async () => {
      setLoadingLinkStudents(true);
      try {
        const params = new URLSearchParams({ pageSize: "20" });
        if (debouncedLinkSearch) params.set("q", debouncedLinkSearch);
        if (activeBranchId) params.set("branchId", activeBranchId);
        const res = await adminApiRequest<{ data?: SearchStudent[] }>(`/api/admin/students?${params.toString()}`);
        if (cancelled) return;
        const linkedIds = new Set((activeParent?.children ?? []).map((c) => c.studentId));
        setLinkStudents((res.data ?? []).filter((s) => !linkedIds.has(s.id)));
      } catch {
        if (!cancelled) setLinkStudents([]);
      } finally {
        if (!cancelled) setLoadingLinkStudents(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeBranchId, activeParent?.children, activeParentUid, debouncedLinkSearch, drawerTab]);

  async function submitCreate(e: FormEvent) {
    e.preventDefault();
    if (creating) return;
    if (form.password !== form.confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setCreating(true);
    setError("");
    try {
      await adminApiRequest("/api/admin/parents", { method: "POST", body: JSON.stringify(form) });
      popup.success("Parent login created", `${form.fullName} can now sign in to the Parent Portal.`);
      setForm({ fullName: "", phone: "", loginId: "", email: "", password: "", confirmPassword: "" });
      setShowCreate(false);
      await loadDirectory({ fresh: true });
    } catch (err) {
      setError(err instanceof AdminApiError ? err.message : "Failed to create parent login.");
    } finally {
      setCreating(false);
    }
  }

  async function submitEdit(e: FormEvent) {
    e.preventDefault();
    if (!activeParent || savingEdit) return;
    setSavingEdit(true);
    setError("");
    try {
      await adminApiRequest(`/api/admin/parents/${activeParent.uid}`, {
        method: "PATCH",
        body: JSON.stringify(editForm)
      });
      popup.success("Parent profile updated.");
      await loadDirectory({ fresh: true });
    } catch (err) {
      setError(err instanceof AdminApiError ? err.message : "Failed to update parent profile.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function submitResetPassword(e: FormEvent) {
    e.preventDefault();
    if (!activeParent || savingPass) return;
    if (passForm.password !== passForm.confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setSavingPass(true);
    setError("");
    try {
      await adminApiRequest(`/api/admin/parents/${activeParent.uid}/reset-password`, {
        method: "POST",
        body: JSON.stringify(passForm)
      });
      popup.success("Password updated", `Updated login password for ${activeParent.displayName}.`);
      setPassForm({ password: "", confirmPassword: "" });
    } catch (err) {
      setError(err instanceof AdminApiError ? err.message : "Failed to reset password.");
    } finally {
      setSavingPass(false);
    }
  }

  async function toggleParentStatus(p: ParentRow) {
    const next = p.status === "active" ? "inactive" : "active";
    if (
      next === "inactive" &&
      !(await popup.confirm(`Deactivate ${p.displayName}?`, "They will not be able to sign in until reactivated.", {
        okLabel: "Deactivate",
        danger: true
      }))
    ) {
      return;
    }
    setError("");
    try {
      await adminApiRequest(`/api/admin/parents/${p.uid}`, {
        method: "PATCH",
        body: JSON.stringify({ status: next })
      });
      popup.success(`Parent ${next === "active" ? "activated" : "deactivated"}.`);
      await loadDirectory({ fresh: true });
    } catch (err) {
      setError(err instanceof AdminApiError ? err.message : "Failed to update parent status.");
    }
  }

  async function linkStudent(parentUid: string, studentId: string) {
    setLinkActionBusy(studentId);
    setError("");
    try {
      await adminApiRequest(`/api/admin/parents/${parentUid}/links`, {
        method: "POST",
        body: JSON.stringify({
          studentId,
          relationship: linkRelation,
          isPrimary: (activeParent?.children.length ?? 0) === 0
        })
      });
      await loadDirectory({ fresh: true });
    } catch (err) {
      setError(err instanceof AdminApiError ? err.message : "Failed to link student.");
    } finally {
      setLinkActionBusy(null);
    }
  }

  async function unlinkStudent(parentUid: string, linkId: string) {
    setLinkActionBusy(linkId);
    setError("");
    try {
      await adminApiRequest(`/api/admin/parents/${parentUid}/links?linkId=${encodeURIComponent(linkId)}`, {
        method: "DELETE"
      });
      await loadDirectory({ fresh: true });
    } catch (err) {
      setError(err instanceof AdminApiError ? err.message : "Failed to remove link.");
    } finally {
      setLinkActionBusy(null);
    }
  }

  async function handleExportCsv() {
    if (pagination.totalFiltered === 0 || exporting) return;
    setExporting(true);
    try {
      const params = new URLSearchParams({
        export: "1",
        sort: sortBy,
        linkStatus: linkFilter
      });
      if (debouncedSearch) params.set("q", debouncedSearch);
      if (classFilter) params.set("classId", classFilter);
      if (statusFilter !== "all") params.set("status", statusFilter);
      if (activeBranchId) params.set("branchId", activeBranchId);

      const res = await adminApiRequest<ParentDirectoryResponse>(`/api/admin/parents?${params.toString()}`);
      const rows = res.parents ?? [];
      if (rows.length === 0) {
        popup.info("No records to export", "Adjust your filters before downloading CSV.");
        return;
      }

      const csvRows = [
        ["Parent Name", "Login ID", "Phone", "Email", "Status", "Linked Children Count", "Linked Students", "Family Fee Due"],
        ...rows.map((r) => [
          r.displayName,
          r.employeeId,
          r.phone,
          r.email,
          r.status,
          String(r.linkedCount),
          r.children.map((c) => `${c.studentName} (${c.className}${c.section ? `-${c.section}` : ""})`).join(" | "),
          String(r.totalFamilyDue)
        ])
      ];
      const csv = csvRows
        .map((row) => row.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(","))
        .join("\n");
      const blob = new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8;" });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `parents-directory-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof AdminApiError ? err.message : "Unable to export parent directory.");
    } finally {
      setExporting(false);
    }
  }

  const copyText = (value: string, label: string) => {
    if (!value) return;
    void navigator.clipboard?.writeText(value);
    popup.success(`${label} copied`, value);
  };

  const getContextItems = (p: ParentRow): ContextMenuItem[] => [
    { label: "Open Family Drawer", icon: <Eye size={14} />, onSelect: () => openFamilyDrawer(p, "children") },
    ...(canEdit
      ? [
          { label: "Edit Details", icon: <Edit3 size={14} />, onSelect: () => openFamilyDrawer(p, "edit") },
          { label: "Link / Manage Children", icon: <Link2 size={14} />, onSelect: () => openFamilyDrawer(p, "children") },
          { label: "Reset Password", icon: <KeyRound size={14} />, onSelect: () => openFamilyDrawer(p, "security") },
          {
            label: p.status === "active" ? "Deactivate Login" : "Activate Login",
            icon: p.status === "active" ? <X size={14} /> : <CheckCircle2 size={14} />,
            danger: p.status === "active",
            onSelect: () => void toggleParentStatus(p)
          }
        ]
      : [])
  ];

  const pageNumbers = useMemo(() => {
    const total = pagination.totalPages;
    const cur = pagination.page;
    const nums: number[] = [];
    const start = Math.max(1, cur - 2);
    const end = Math.min(total, start + 4);
    for (let i = Math.max(1, end - 4); i <= end; i++) nums.push(i);
    return nums;
  }, [pagination.page, pagination.totalPages]);

  const hasFilters = Boolean(search.trim() || classFilter || statusFilter !== "all" || linkFilter !== "all");

  if (!hasPermission("parents.view")) {
    return (
      <section className="p-7">
        <div className="card border-l-4 border-l-destructive p-5 font-semibold text-destructive">Access denied.</div>
      </section>
    );
  }

  const startRow = pagination.totalFiltered === 0 ? 0 : (pagination.page - 1) * pagination.pageSize + 1;
  const endRow = Math.min(pagination.totalFiltered, pagination.page * pagination.pageSize);

  return (
    <>
      <PageHeader
        title="Parents & Guardians"
        description="Search all family accounts by parent name, phone, login ID, child name, or admission number."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadDirectory({ fresh: true })}
              disabled={refreshing}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-card px-3.5 text-xs font-bold text-foreground transition hover:bg-muted disabled:opacity-60"
            >
              <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
              Sync Index
            </button>
            <button
              type="button"
              onClick={() => void handleExportCsv()}
              disabled={pagination.totalFiltered === 0 || exporting}
              title={pagination.totalFiltered === 0 ? "No records match current filter" : "Download filtered parents CSV"}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-card px-3.5 text-xs font-bold text-foreground transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-45"
            >
              {exporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
              Export CSV
            </button>
            {canCreate && (
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="btn-primary inline-flex h-10 items-center gap-2 shadow-sm"
              >
                <UserPlus size={15} />
                New Parent Login
              </button>
            )}
          </div>
        }
      />

      <section className="space-y-4 p-4 md:p-6">
        {error && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm font-semibold text-destructive">
            <span>{error}</span>
            <button type="button" onClick={() => setError("")} className="rounded-lg p-1 hover:bg-destructive/10">
              <X size={15} />
            </button>
          </div>
        )}

        {/* Clickable KPI Filter Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {[
            {
              key: "all" as const,
              label: "Total Families",
              value: summary.totalFamilies,
              sub: "Full indexed directory",
              icon: Users,
              active: linkFilter === "all" && statusFilter === "all",
              tone: "border-border bg-card",
              iconTone: "bg-primary/10 text-primary",
              onClick: () => {
                setLinkFilter("all");
                setStatusFilter("all");
                setPage(1);
              }
            },
            {
              key: "active" as const,
              label: "Active Logins",
              value: summary.activeFamilies,
              sub: `${summary.inactiveFamilies} deactivated`,
              icon: UserCheck,
              active: statusFilter === "active",
              tone: "border-border bg-card",
              iconTone: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
              onClick: () => {
                setStatusFilter((prev) => (prev === "active" ? "all" : "active"));
                setPage(1);
              }
            },
            {
              key: "linked" as const,
              label: "Linked Families",
              value: summary.linkedFamilies,
              sub:
                summary.totalFamilies > 0
                  ? `${Math.round((summary.linkedFamilies / summary.totalFamilies) * 100)}% mapped`
                  : "0% mapped",
              icon: Link2,
              active: linkFilter === "linked",
              tone: "border-emerald-200/70 bg-emerald-50/40 dark:border-emerald-900/50 dark:bg-emerald-950/20",
              iconTone: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
              onClick: () => {
                setLinkFilter((prev) => (prev === "linked" ? "all" : "linked"));
                setPage(1);
              }
            },
            {
              key: "unlinked" as const,
              label: "Unlinked Logins",
              value: summary.unlinkedFamilies,
              sub: "Needs student link",
              icon: Link2Off,
              active: linkFilter === "unlinked",
              tone: "border-amber-200/70 bg-amber-50/40 dark:border-amber-900/50 dark:bg-amber-950/20",
              iconTone: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
              onClick: () => {
                setLinkFilter((prev) => (prev === "unlinked" ? "all" : "unlinked"));
                setPage(1);
              }
            },
            {
              key: "siblings" as const,
              label: "Sibling Families",
              value: summary.multiChildFamilies,
              sub: "2+ linked children",
              icon: GraduationCap,
              active: linkFilter === "siblings",
              tone: "border-border bg-card",
              iconTone: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400",
              onClick: () => {
                setLinkFilter((prev) => (prev === "siblings" ? "all" : "siblings"));
                setPage(1);
              }
            }
          ].map((tile) => {
            const Icon = tile.icon;
            return (
              <button
                key={tile.key}
                type="button"
                onClick={tile.onClick}
                className={`rounded-2xl border p-3.5 text-left shadow-sm transition hover:border-primary/40 ${tile.tone} ${
                  tile.active ? "ring-2 ring-primary/30 border-primary" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">
                    {tile.label}
                  </span>
                  <span className={`grid h-7 w-7 place-items-center rounded-lg ${tile.iconTone}`}>
                    <Icon size={14} />
                  </span>
                </div>
                <p className="mt-1.5 text-2xl font-extrabold tracking-tight text-foreground">{tile.value}</p>
                <p className="mt-0.5 text-[11px] font-semibold text-muted-foreground">{tile.sub}</p>
              </button>
            );
          })}
        </div>

        {/* Enterprise DataTable Card */}
        <div className="rounded-2xl border border-border bg-card shadow-sm">
          {/* Toolbar */}
          <div className="flex flex-col gap-3 border-b border-border p-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative flex-1 lg:max-w-md">
              <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                className="field h-10 w-full !pl-9 text-sm"
                placeholder="Search parent, phone, login ID, child name or admission no…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                className="field h-10 !w-auto min-w-[125px] text-xs font-bold"
                value={classFilter}
                onChange={(e) => {
                  setClassFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by child class"
              >
                <option value="">All Classes</option>
                {classes.map((c) => (
                  <option key={c} value={c}>
                    Class {c}
                  </option>
                ))}
              </select>

              <select
                className="field h-10 !w-auto min-w-[115px] text-xs font-bold"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as "all" | "active" | "inactive");
                  setPage(1);
                }}
                aria-label="Filter by status"
              >
                <option value="all">All Status</option>
                <option value="active">Active Only</option>
                <option value="inactive">Inactive</option>
              </select>

              <select
                className="field h-10 !w-auto min-w-[130px] text-xs font-bold"
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value as typeof sortBy);
                  setPage(1);
                }}
                aria-label="Sort parents"
              >
                <option value="name_asc">Name A → Z</option>
                <option value="name_desc">Name Z → A</option>
                <option value="children_desc">Most Children</option>
                <option value="due_desc">Highest Fee Due</option>
                <option value="recent">Newest Added</option>
              </select>

              <select
                className="field h-10 !w-auto text-xs font-bold"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                aria-label="Rows per page"
              >
                {PAGE_SIZES.map((sz) => (
                  <option key={sz} value={sz}>
                    Show {sz}
                  </option>
                ))}
              </select>

              {/* Column Picker */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowColumnMenu((s) => !s)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-bold text-foreground hover:bg-muted"
                >
                  <Columns3 size={14} /> Columns
                </button>
                {showColumnMenu && (
                  <div className="absolute right-0 top-11 z-30 w-44 rounded-xl border border-border bg-card p-2 shadow-xl">
                    {(
                      [
                        { key: "contact", label: "Contact & Email" },
                        { key: "children", label: "Linked Children" },
                        { key: "due", label: "Family Fee Due" },
                        { key: "status", label: "Status" }
                      ] as const
                    ).map((col) => (
                      <label
                        key={col.key}
                        className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-semibold hover:bg-muted"
                      >
                        <input
                          type="checkbox"
                          checked={visibleCols[col.key]}
                          onChange={(e) => setVisibleCols((prev) => ({ ...prev, [col.key]: e.target.checked }))}
                        />
                        {col.label}
                      </label>
                    ))}
                  </div>
                )}
              </div>

              {/* List / Grid Toggle */}
              <div className="inline-flex rounded-xl border border-border bg-muted/50 p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode("table")}
                  className={`grid h-9 w-9 place-items-center rounded-lg transition ${
                    viewMode === "table" ? "bg-card text-primary shadow-sm" : "text-muted-foreground"
                  }`}
                  title="Table View"
                >
                  <LayoutList size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("grid")}
                  className={`grid h-9 w-9 place-items-center rounded-lg transition ${
                    viewMode === "grid" ? "bg-card text-primary shadow-sm" : "text-muted-foreground"
                  }`}
                  title="Card Grid View"
                >
                  <LayoutGrid size={15} />
                </button>
              </div>

              {hasFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setClassFilter("");
                    setStatusFilter("all");
                    setLinkFilter("all");
                    setPage(1);
                  }}
                  className="h-10 rounded-xl border border-border px-3 text-xs font-bold text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          {/* Data Display */}
          {loading ? (
            <div className="divide-y divide-border p-4">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="flex animate-pulse items-center justify-between gap-4 py-3.5">
                  <div className="flex items-center gap-3">
                    <div className="h-9 w-9 rounded-xl bg-muted" />
                    <div className="space-y-1.5">
                      <div className="h-3.5 w-36 rounded bg-muted" />
                      <div className="h-3 w-24 rounded bg-muted" />
                    </div>
                  </div>
                  <div className="h-6 w-44 rounded-full bg-muted" />
                  <div className="h-6 w-20 rounded-full bg-muted" />
                </div>
              ))}
            </div>
          ) : parents.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-14 text-center">
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-primary/10 text-primary">
                <Users size={22} />
              </span>
              <h3 className="mt-3 text-base font-extrabold text-foreground">No matching parent accounts</h3>
              <p className="mt-1 max-w-md text-sm font-medium text-muted-foreground">
                {hasFilters
                  ? "Try clearing your search or class/status filters to inspect all family accounts."
                  : "Create a parent portal account and link it to students."}
              </p>
              {hasFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setClassFilter("");
                    setStatusFilter("all");
                    setLinkFilter("all");
                  }}
                  className="btn-primary mt-4"
                >
                  Show All Families
                </button>
              )}
            </div>
          ) : viewMode === "table" ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-border bg-[#eef2ff] text-[11px] font-extrabold uppercase tracking-wider text-primary dark:bg-primary/15">
                    <th className="px-4 py-3">Parent / Login ID</th>
                    {visibleCols.contact && <th className="px-4 py-3">Contact</th>}
                    {visibleCols.children && <th className="px-4 py-3">Linked Children</th>}
                    {visibleCols.due && <th className="px-4 py-3 text-right">Fee Balance</th>}
                    {visibleCols.status && <th className="px-4 py-3">Status</th>}
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {parents.map((p) => (
                    <tr
                      key={p.uid}
                      onClick={() => openFamilyDrawer(p, "children")}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setRowMenu({ x: e.clientX, y: e.clientY, items: getContextItems(p) });
                      }}
                      className="cursor-pointer transition hover:bg-muted/45"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-xs font-extrabold text-primary">
                            {initialsOf(p.displayName)}
                          </div>
                          <div className="min-w-0">
                            <div className="truncate font-bold text-foreground">{p.displayName}</div>
                            {p.employeeId && (
                              <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-muted-foreground">
                                <ShieldCheck size={11} className="text-primary" />
                                {p.employeeId}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      {visibleCols.contact && (
                        <td className="px-4 py-3">
                          <div className="flex flex-col gap-0.5 text-xs font-semibold">
                            {p.phone ? (
                              <span className="inline-flex items-center gap-1.5 text-foreground">
                                <Phone size={12} className="text-primary" />
                                {p.phone}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                            {p.email && (
                              <span className="inline-flex items-center gap-1.5 truncate text-[11px] text-muted-foreground">
                                <Mail size={11} />
                                {p.email}
                              </span>
                            )}
                          </div>
                        </td>
                      )}

                      {visibleCols.children && (
                        <td className="px-4 py-3">
                          {p.children.length === 0 ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openFamilyDrawer(p, "children");
                              }}
                              className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-700 hover:bg-amber-500/25 dark:text-amber-400"
                            >
                              <Link2Off size={11} /> Unlinked — Link Student
                            </button>
                          ) : (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {p.children.slice(0, 2).map((c) => (
                                <span
                                  key={c.linkId}
                                  className="inline-flex items-center gap-1 rounded-full border border-primary/20 bg-primary/10 px-2.5 py-0.5 text-[11px] font-bold text-primary"
                                >
                                  {c.studentName}
                                  {c.className ? ` · ${c.className}${c.section ? `-${c.section}` : ""}` : ""}
                                </span>
                              ))}
                              {p.children.length > 2 && (
                                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-extrabold text-muted-foreground">
                                  +{p.children.length - 2} more
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                      )}

                      {visibleCols.due && (
                        <td className="px-4 py-3 text-right font-mono text-xs font-extrabold tabular-nums">
                          {p.children.length === 0 ? (
                            <span className="text-muted-foreground">—</span>
                          ) : p.totalFamilyDue > 0 ? (
                            <span className="text-rose-600 dark:text-rose-400">{inr(p.totalFamilyDue)}</span>
                          ) : (
                            <span className="text-emerald-600 dark:text-emerald-400">Cleared</span>
                          )}
                        </td>
                      )}

                      {visibleCols.status && (
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                              p.status === "active"
                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                                : "bg-destructive/15 text-destructive"
                            }`}
                          >
                            {p.status === "active" ? "Active" : "Inactive"}
                          </span>
                        </td>
                      )}

                      <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openFamilyDrawer(p, "children")}
                            title="Open Family Drawer & Children"
                            className="grid h-8 w-8 place-items-center rounded-lg border border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-primary"
                          >
                            <Eye size={14} />
                          </button>
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                onClick={() => openFamilyDrawer(p, "edit")}
                                title="Edit Parent"
                                className="grid h-8 w-8 place-items-center rounded-lg border border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-primary"
                              >
                                <Edit3 size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => openFamilyDrawer(p, "security")}
                                title="Reset Password"
                                className="grid h-8 w-8 place-items-center rounded-lg border border-border bg-background text-muted-foreground hover:border-amber-400 hover:text-amber-600"
                              >
                                <KeyRound size={14} />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={(e) => setRowMenu({ x: e.clientX, y: e.clientY, items: getContextItems(p) })}
                            title="More actions"
                            className="grid h-8 w-8 place-items-center rounded-lg border border-border bg-background text-muted-foreground hover:bg-muted"
                          >
                            <MoreHorizontal size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
              {parents.map((p) => (
                <article
                  key={p.uid}
                  onClick={() => openFamilyDrawer(p, "children")}
                  className="flex cursor-pointer flex-col justify-between gap-3 rounded-2xl border border-border bg-background/60 p-4 transition hover:border-primary/40 hover:shadow-md"
                >
                  <div className="flex items-start gap-3">
                    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-xs font-extrabold text-primary">
                      {initialsOf(p.displayName)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="truncate text-sm font-extrabold text-foreground">{p.displayName}</h3>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                            p.status === "active"
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                              : "bg-destructive/15 text-destructive"
                          }`}
                        >
                          {p.status}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs font-semibold text-muted-foreground">
                        {p.phone || "No phone"} {p.employeeId ? `· ${p.employeeId}` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {p.children.length === 0 ? (
                      <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-400">
                        Unlinked
                      </span>
                    ) : (
                      p.children.map((c) => (
                        <span
                          key={c.linkId}
                          className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-bold text-primary"
                        >
                          {c.studentName} ({c.className || "—"})
                        </span>
                      ))
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}

          {/* Deterministic Pagination Footer */}
          <div className="flex flex-col items-center justify-between gap-3 border-t border-border px-4 py-3 sm:flex-row">
            <p className="text-xs font-semibold text-muted-foreground">
              Showing <strong className="text-foreground">{startRow}–{endRow}</strong> of{" "}
              <strong className="text-foreground">{pagination.totalFiltered}</strong> matching families (
              {summary.totalFamilies} total)
            </p>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={!pagination.hasPrev || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-border px-2.5 text-xs font-bold text-foreground hover:bg-muted disabled:opacity-40"
              >
                <ChevronLeft size={14} /> Prev
              </button>
              {pageNumbers.map((num) => (
                <button
                  key={num}
                  type="button"
                  onClick={() => setPage(num)}
                  className={`h-8 min-w-[32px] rounded-lg px-2 text-xs font-extrabold transition ${
                    num === pagination.page
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "border border-border text-foreground hover:bg-muted"
                  }`}
                >
                  {num}
                </button>
              ))}
              <button
                type="button"
                disabled={!pagination.hasNext || loading}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-border px-2.5 text-xs font-bold text-foreground hover:bg-muted disabled:opacity-40"
              >
                Next <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Slide-Over Family 360° Drawer */}
      {activeParent && (
        <OverlayPortal>
          <div
            className="fixed inset-0 z-[120] flex justify-end bg-black/45 backdrop-blur-sm"
            onClick={(e) => {
              if (e.target === e.currentTarget) setActiveParentUid(null);
            }}
          >
            <aside className="flex h-full w-full max-w-lg flex-col border-l border-border bg-card shadow-2xl">
              <div className="flex items-start justify-between gap-3 border-b border-border p-5">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-primary/10 text-sm font-extrabold text-primary">
                    {initialsOf(activeParent.displayName)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate text-lg font-extrabold text-foreground">{activeParent.displayName}</h2>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                          activeParent.status === "active"
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                            : "bg-destructive/15 text-destructive"
                        }`}
                      >
                        {activeParent.status}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-semibold text-muted-foreground">
                      {activeParent.employeeId && (
                        <button
                          type="button"
                          onClick={() => copyText(activeParent.employeeId, "Login ID")}
                          className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] font-bold text-foreground hover:text-primary"
                        >
                          {activeParent.employeeId} <Copy size={10} />
                        </button>
                      )}
                      {activeParent.phone && <span>{activeParent.phone}</span>}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveParentUid(null)}
                  className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
                  aria-label="Close family drawer"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Drawer Tabs */}
              <div className="flex gap-1 border-b border-border bg-muted/30 px-5 pt-2">
                {(
                  [
                    { id: "children" as const, label: `Children (${activeParent.linkedCount})` },
                    ...(canEdit
                      ? [
                          { id: "edit" as const, label: "Edit Profile" },
                          { id: "security" as const, label: "Password & Access" }
                        ]
                      : [])
                  ]
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setDrawerTab(tab.id)}
                    className={`border-b-2 px-3 py-2 text-xs font-extrabold transition ${
                      drawerTab === tab.id
                        ? "border-primary text-primary"
                        : "border-transparent text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Drawer Body */}
              <div className="min-h-0 flex-1 overflow-y-auto p-5">
                {drawerTab === "children" && (
                  <div className="space-y-5">
                    <div>
                      <h3 className="mb-2 text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">
                        Linked Children ({activeParent.children.length})
                      </h3>
                      {activeParent.children.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-border p-5 text-center text-xs font-semibold text-muted-foreground">
                          No students linked to this family account yet.
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {activeParent.children.map((c) => (
                            <div
                              key={c.linkId}
                              className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background/70 p-3"
                            >
                              <div className="min-w-0">
                                <Link
                                  href={`/admin/student/${c.studentId}`}
                                  className="truncate text-sm font-extrabold text-foreground hover:text-primary hover:underline"
                                >
                                  {c.studentName}
                                </Link>
                                <div className="text-[11px] font-semibold text-muted-foreground">
                                  {c.admissionNumber} · Class {c.className || "—"}
                                  {c.section ? `-${c.section}` : ""} · {c.relationship}
                                  {c.isPrimary ? " (Primary)" : ""}
                                </div>
                                <div className="mt-1 text-[11px] font-extrabold">
                                  {c.totalFeesDue > 0 ? (
                                    <span className="text-rose-600 dark:text-rose-400">Due: {inr(c.totalFeesDue)}</span>
                                  ) : (
                                    <span className="text-emerald-600 dark:text-emerald-400">Fees Cleared</span>
                                  )}
                                </div>
                              </div>
                              {canEdit && (
                                <button
                                  type="button"
                                  disabled={linkActionBusy === c.linkId}
                                  onClick={() => void unlinkStudent(activeParent.uid, c.linkId)}
                                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-destructive/10 px-2.5 py-1.5 text-xs font-bold text-destructive hover:bg-destructive/20 disabled:opacity-50"
                                >
                                  <Unlink size={12} /> Unlink
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {canEdit && (
                      <div className="border-t border-border pt-4">
                        <h3 className="mb-2 text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">
                          Link Additional Student (Sibling)
                        </h3>
                        <div className="mb-3 grid grid-cols-3 gap-2">
                          <div className="relative col-span-2">
                            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                            <input
                              className="field h-9 w-full !pl-8 text-xs"
                              placeholder="Search student or admission no…"
                              value={linkSearch}
                              onChange={(e) => setLinkSearch(e.target.value)}
                            />
                          </div>
                          <select
                            className="field h-9 text-xs font-bold capitalize"
                            value={linkRelation}
                            onChange={(e) => setLinkRelation(e.target.value as (typeof RELATIONS)[number])}
                          >
                            {RELATIONS.map((rel) => (
                              <option key={rel} value={rel}>
                                {rel}
                              </option>
                            ))}
                          </select>
                        </div>

                        {loadingLinkStudents ? (
                          <div className="flex items-center justify-center py-5 text-xs font-semibold text-muted-foreground">
                            <Loader2 size={14} className="mr-2 animate-spin" /> Searching students…
                          </div>
                        ) : linkStudents.length === 0 ? (
                          <p className="rounded-xl bg-muted/40 py-4 text-center text-xs font-semibold text-muted-foreground">
                            No matching unlinked students found.
                          </p>
                        ) : (
                          <ul className="space-y-2">
                            {linkStudents.map((s) => (
                              <li
                                key={s.id}
                                className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background/50 px-3 py-2"
                              >
                                <div className="min-w-0">
                                  <div className="truncate text-xs font-bold text-foreground">{s.studentName}</div>
                                  <div className="text-[11px] font-semibold text-muted-foreground">
                                    {s.admissionNumber} · Class {s.class}
                                    {s.section ? `-${s.section}` : ""}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  disabled={linkActionBusy === s.id}
                                  onClick={() => void linkStudent(activeParent.uid, s.id)}
                                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-500/25 disabled:opacity-50 dark:text-emerald-400"
                                >
                                  <Link2 size={12} /> Link
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {drawerTab === "edit" && (
                  <form className="space-y-4" onSubmit={submitEdit}>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-muted-foreground">Full Name *</label>
                      <input
                        className="field w-full"
                        required
                        value={editForm.fullName}
                        onChange={(e) => setEditForm((f) => ({ ...f, fullName: e.target.value }))}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-muted-foreground">Phone Number *</label>
                      <input
                        className="field w-full"
                        required
                        value={editForm.phone}
                        onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-muted-foreground">Email (Optional)</label>
                      <input
                        className="field w-full"
                        type="email"
                        value={editForm.email}
                        onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
                      />
                    </div>
                    <button type="submit" disabled={savingEdit} className="btn-primary w-full justify-center">
                      {savingEdit ? "Saving Changes…" : "Save Parent Profile"}
                    </button>
                  </form>
                )}

                {drawerTab === "security" && (
                  <div className="space-y-6">
                    <form className="space-y-4" onSubmit={submitResetPassword}>
                      <h3 className="text-sm font-extrabold text-foreground">Reset Parent Portal Password</h3>
                      <div>
                        <label className="mb-1 block text-xs font-bold text-muted-foreground">New Password (min 8 chars)</label>
                        <PasswordInput
                          required
                          minLength={8}
                          value={passForm.password}
                          onChange={(e) => setPassForm((f) => ({ ...f, password: e.target.value }))}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-bold text-muted-foreground">Confirm Password</label>
                        <PasswordInput
                          required
                          minLength={8}
                          value={passForm.confirmPassword}
                          onChange={(e) => setPassForm((f) => ({ ...f, confirmPassword: e.target.value }))}
                        />
                      </div>
                      <button type="submit" disabled={savingPass} className="btn-primary w-full justify-center">
                        {savingPass ? "Updating Password…" : "Reset Login Password"}
                      </button>
                    </form>

                    <div className="border-t border-border pt-4">
                      <h3 className="text-sm font-extrabold text-foreground">Portal Status</h3>
                      <p className="mt-1 text-xs font-medium text-muted-foreground">
                        Deactivating immediately signs the parent out and blocks new logins.
                      </p>
                      <button
                        type="button"
                        onClick={() => void toggleParentStatus(activeParent)}
                        className={`mt-3 w-full rounded-xl px-4 py-2.5 text-xs font-extrabold transition ${
                          activeParent.status === "active"
                            ? "bg-destructive/15 text-destructive hover:bg-destructive/25"
                            : "bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/25 dark:text-emerald-400"
                        }`}
                      >
                        {activeParent.status === "active" ? "Deactivate Parent Login" : "Reactivate Parent Login"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </aside>
          </div>
        </OverlayPortal>
      )}

      {/* Create Parent Modal */}
      {showCreate && (
        <OverlayPortal>
          <div className="fixed inset-0 z-[125] flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm">
            <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-2xl">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-lg font-extrabold text-foreground">Create Parent Portal Login</h2>
                <button type="button" onClick={() => setShowCreate(false)} className="rounded-lg p-1 text-muted-foreground hover:bg-muted">
                  <X size={18} />
                </button>
              </div>
              {error && (
                <div className="mb-3 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-bold text-destructive">
                  {error}
                </div>
              )}
              <form className="space-y-3.5" onSubmit={submitCreate}>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-muted-foreground">Full Name *</label>
                    <input
                      className="field w-full"
                      required
                      placeholder="Parent / Guardian Name"
                      value={form.fullName}
                      onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-muted-foreground">Mobile Phone *</label>
                    <input
                      className="field w-full"
                      required
                      placeholder="10-digit mobile"
                      value={form.phone}
                      onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                    />
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-muted-foreground">Login ID *</label>
                    <input
                      className="field w-full font-mono uppercase"
                      required
                      placeholder="e.g. P9848011223"
                      value={form.loginId}
                      onChange={(e) => setForm((f) => ({ ...f, loginId: e.target.value.toUpperCase() }))}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-muted-foreground">Email (Optional)</label>
                    <input
                      className="field w-full"
                      type="email"
                      placeholder="parent@example.com"
                      value={form.email}
                      onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                    />
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-muted-foreground">Password (min 8 chars) *</label>
                    <PasswordInput
                      required
                      minLength={8}
                      value={form.password}
                      onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-muted-foreground">Confirm Password *</label>
                    <PasswordInput
                      required
                      minLength={8}
                      value={form.confirmPassword}
                      onChange={(e) => setForm((f) => ({ ...f, confirmPassword: e.target.value }))}
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowCreate(false)}
                    className="rounded-xl border border-border px-4 py-2 text-xs font-bold text-muted-foreground hover:bg-muted"
                  >
                    Cancel
                  </button>
                  <button type="submit" disabled={creating} className="btn-primary">
                    {creating ? "Creating…" : "Create Parent Account"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </OverlayPortal>
      )}

      <RowContextMenu menu={rowMenu} onClose={() => setRowMenu(null)} />
    </>
  );
}
