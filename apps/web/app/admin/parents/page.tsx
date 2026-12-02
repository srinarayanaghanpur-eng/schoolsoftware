"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  CheckCircle2,
  Edit3,
  KeyRound,
  Link2,
  Link2Off,
  Loader2,
  Mail,
  Phone,
  Plus,
  RotateCcw,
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
import { usePopup } from "@/components/CenterPopup";
import OverlayPortal from "@/components/OverlayPortal";
import RowContextMenu, { type ContextMenuItem } from "@/components/RowContextMenu";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";

type Parent = {
  uid: string;
  id: string;
  displayName: string;
  phone: string;
  email?: string;
  employeeId?: string;
  status?: string;
  createdAt?: string;
};

type Student = { id: string; studentName: string; admissionNumber: string; class: string; section?: string };
type Link = { id: string; parentUid: string; studentId: string; relationship: string; isPrimary: boolean };

const RELATIONS = ["father", "mother", "guardian", "other"] as const;
const CLASS_OPTIONS = ["Nur", "LKG", "UKG", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10"];

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "PA";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function ParentsPage() {
  const { hasPermission } = useAdminSession();
  const popup = usePopup();

  const [parents, setParents] = useState<Parent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [linking, setLinking] = useState<string | null>(null);
  const [loadingLinks, setLoadingLinks] = useState(false);
  const [resetPass, setResetPass] = useState<string | null>(null);
  const [savingPass, setSavingPass] = useState(false);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  const [form, setForm] = useState({ fullName: "", phone: "", loginId: "", email: "", password: "", confirmPassword: "" });
  const [editForm, setEditForm] = useState({ fullName: "", phone: "", email: "" });
  const [passForm, setPassForm] = useState({ password: "", confirmPassword: "" });

  const [linkSearch, setLinkSearch] = useState("");
  const [debouncedLinkSearch, setDebouncedLinkSearch] = useState("");
  const [linkStudents, setLinkStudents] = useState<Student[]>([]);
  const [linkRelation, setLinkRelation] = useState<string>("father");
  const [existingLinks, setExistingLinks] = useState<{ links: Link[]; students: Student[] }>({ links: [], students: [] });
  const [linkTab, setLinkTab] = useState<"all" | "linked" | "unlinked">("all");
  const [rowMenu, setRowMenu] = useState<{ x: number; y: number; items: ContextMenuItem[] } | null>(null);
  const [classFilter, setClassFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [linkCounts, setLinkCounts] = useState<Record<string, number>>({});
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadParentsIdRef = useRef(0);

  const getParentMenuItems = (p: Parent): ContextMenuItem[] => [
    { label: "Edit details", icon: <Edit3 size={15} />, disabled: editing === p.uid, onSelect: () => startEdit(p) },
    { label: "Link students", icon: <Link2 size={15} />, onSelect: () => void loadLinkData(p.uid) },
    {
      label: "Reset password",
      icon: <KeyRound size={15} />,
      onSelect: () => {
        setResetPass(p.uid);
        setPassForm({ password: "", confirmPassword: "" });
      }
    },
    {
      label: (p.status ?? "active") === "active" ? "Deactivate" : "Activate",
      icon: (p.status ?? "active") === "active" ? <X size={15} /> : <CheckCircle2 size={15} />,
      danger: (p.status ?? "active") === "active",
      onSelect: () => void toggleParentStatus(p)
    }
  ];

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedLinkSearch(linkSearch), 300);
    return () => window.clearTimeout(timer);
  }, [linkSearch]);

  async function loadParents(cursor?: string | null, append = false) {
    const requestId = ++loadParentsIdRef.current;
    if (append) {
      if (loadingMore || !hasMore) return;
      setLoadingMore(true);
    } else {
      setLoading(true);
    }
    try {
      const params = new URLSearchParams({ pageSize: "50" });
      if (debouncedSearch) params.set("q", debouncedSearch);
      if (classFilter) params.set("classId", classFilter);
      if (statusFilter !== "all") params.set("status", statusFilter);
      if (append && cursor) params.set("cursor", cursor);
      const data = await adminApiRequest<{
        parents: Parent[];
        linkCounts?: Record<string, number>;
        nextCursor?: string | null;
        hasMore?: boolean;
      }>(`/api/admin/parents?${params}`);
      if (loadParentsIdRef.current !== requestId) return;
      setParents((prev) => (append ? [...prev, ...(data.parents ?? [])] : (data.parents ?? [])));
      setLinkCounts((prev) => (append ? { ...prev, ...(data.linkCounts ?? {}) } : (data.linkCounts ?? {})));
      setNextCursor(data.nextCursor ?? null);
      setHasMore(Boolean(data.hasMore));
      setError("");
    } catch (e) {
      if (loadParentsIdRef.current !== requestId) return;
      setError(e instanceof AdminApiError ? e.message : "Failed to load parent directory");
    } finally {
      if (loadParentsIdRef.current === requestId) {
        if (append) setLoadingMore(false);
        else setLoading(false);
      }
    }
  }

  useEffect(() => {
    void loadParents();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch, classFilter, statusFilter]);

  async function toggleParentStatus(p: Parent) {
    const next = (p.status ?? "active") === "active" ? "inactive" : "active";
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
      await adminApiRequest(`/api/admin/parents/${p.uid}`, { method: "PATCH", body: JSON.stringify({ status: next }) });
      popup.success(`Parent ${next === "active" ? "activated" : "deactivated"}.`);
      await loadParents();
    } catch (e) {
      setError(e instanceof AdminApiError ? e.message : "Failed to update status");
    }
  }

  async function loadLinkStudents() {
    try {
      const params = debouncedLinkSearch ? `?q=${encodeURIComponent(debouncedLinkSearch)}&pageSize=25` : "?pageSize=25";
      const studentsData = await adminApiRequest<{ data?: Student[] }>(`/api/admin/students${params}`);
      const allStudents = studentsData.data || [];
      setLinkStudents(allStudents.filter((s) => !existingLinks.links.find((l) => l.studentId === s.id)));
    } catch (e) {
      setError(e instanceof AdminApiError ? e.message : "Failed to load students");
    }
  }

  async function loadLinkData(parentUid: string) {
    setLinking(parentUid);
    setLoadingLinks(true);
    setLinkSearch("");
    setDebouncedLinkSearch("");
    setLinkStudents([]);
    setLinkRelation("father");
    try {
      const linksData = await adminApiRequest<{ links: Link[]; students: Student[] }>(`/api/admin/parents/${parentUid}/links`, undefined, {
        fresh: true
      });
      setExistingLinks(linksData);
      setLinkCounts((prev) => ({ ...prev, [parentUid]: linksData.links.length }));
      const studentsData = await adminApiRequest<{ data?: Student[] }>("/api/admin/students?pageSize=25");
      const allStudents = studentsData.data || [];
      setLinkStudents(allStudents.filter((s) => !linksData.links.find((l) => l.studentId === s.id)));
    } catch (e) {
      setError(e instanceof AdminApiError ? e.message : "Failed to load links");
    } finally {
      setLoadingLinks(false);
    }
  }

  useEffect(() => {
    if (linking) void loadLinkStudents();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedLinkSearch]);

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
      await loadParents();
    } catch (e) {
      setError(e instanceof AdminApiError ? e.message : "Failed to create parent");
    } finally {
      setCreating(false);
    }
  }

  async function submitEdit(uid: string) {
    if (savingEdit) return;
    setSavingEdit(true);
    setError("");
    try {
      await adminApiRequest(`/api/admin/parents/${uid}`, { method: "PATCH", body: JSON.stringify(editForm) });
      popup.success("Parent updated.");
      setEditing(null);
      await loadParents();
    } catch (e) {
      setError(e instanceof AdminApiError ? e.message : "Failed to update");
    } finally {
      setSavingEdit(false);
    }
  }

  async function submitReset(uid: string) {
    if (savingPass) return;
    setSavingPass(true);
    setError("");
    try {
      await adminApiRequest(`/api/admin/parents/${uid}/reset-password`, { method: "POST", body: JSON.stringify(passForm) });
      popup.success("Password updated.");
      setPassForm({ password: "", confirmPassword: "" });
      setResetPass(null);
    } catch (e) {
      setError(e instanceof AdminApiError ? e.message : "Failed to reset password");
    } finally {
      setSavingPass(false);
    }
  }

  async function linkStudent(parentUid: string, studentId: string) {
    setError("");
    try {
      await adminApiRequest(`/api/admin/parents/${parentUid}/links`, {
        method: "POST",
        body: JSON.stringify({ studentId, relationship: linkRelation, isPrimary: existingLinks.links.length === 0 })
      });
      setLinkStudents((prev) => prev.filter((s) => s.id !== studentId));
      const linksData = await adminApiRequest<{ links: Link[]; students: Student[] }>(`/api/admin/parents/${parentUid}/links`, undefined, {
        fresh: true
      });
      setExistingLinks(linksData);
      setLinkCounts((prev) => ({ ...prev, [parentUid]: linksData.links.length }));
    } catch (e) {
      setError(e instanceof AdminApiError ? e.message : "Failed to link student");
    }
  }

  async function unlinkStudent(parentUid: string, linkId: string) {
    setError("");
    try {
      await adminApiRequest(`/api/admin/parents/${parentUid}/links?linkId=${linkId}`, { method: "DELETE" });
      await loadLinkData(parentUid);
    } catch (e) {
      setError(e instanceof AdminApiError ? e.message : "Failed to unlink student");
    }
  }

  function startEdit(p: Parent) {
    setEditing(p.uid);
    setEditForm({ fullName: p.displayName, phone: p.phone, email: p.email || "" });
  }

  const handleParentContextMenu = (e: React.MouseEvent, p: Parent) => {
    e.preventDefault();
    setRowMenu({ x: e.clientX, y: e.clientY, items: getParentMenuItems(p) });
  };

  const stats = useMemo(() => {
    const linked = parents.filter((p) => (linkCounts[p.uid] ?? 0) > 0).length;
    const unlinked = parents.length - linked;
    const active = parents.filter((p) => (p.status ?? "active") === "active").length;
    return { total: parents.length, linked, unlinked, active };
  }, [parents, linkCounts]);

  const visibleParents = useMemo(
    () =>
      parents.filter((p) => {
        if (linkTab === "linked") return (linkCounts[p.uid] ?? 0) > 0;
        if (linkTab === "unlinked") return (linkCounts[p.uid] ?? 0) === 0;
        return true;
      }),
    [linkCounts, linkTab, parents]
  );

  const linkingParent = useMemo(() => parents.find((p) => p.uid === linking) ?? null, [linking, parents]);
  const resetPassParent = useMemo(() => parents.find((p) => p.uid === resetPass) ?? null, [parents, resetPass]);
  const hasFilters = Boolean(search.trim() || classFilter || statusFilter !== "all" || linkTab !== "all");

  if (!hasPermission("parents.view")) {
    return (
      <section className="p-7">
        <div className="card border-l-4 border-l-destructive p-5 font-semibold text-destructive">Access denied.</div>
      </section>
    );
  }

  return (
    <>
      <PageHeader
        title="Parent Directory"
        description="Manage guardian portal logins, family contacts, and student-parent relationships."
        action={
          <button
            type="button"
            className="btn-primary inline-flex items-center gap-2 shadow-sm"
            onClick={() => setShowCreate(true)}
          >
            <UserPlus size={16} />
            New Parent Login
          </button>
        }
      />

      <section className="space-y-5 p-4 md:p-7">
        {error && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm font-semibold text-destructive">
            <span>{error}</span>
            <button type="button" onClick={() => setError("")} className="rounded-lg p-1 hover:bg-destructive/10">
              <X size={15} />
            </button>
          </div>
        )}

        {/* KPI Overview Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-muted-foreground">Loaded Families</span>
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-primary/10 text-primary">
                <Users size={16} />
              </span>
            </div>
            <p className="mt-2 text-2xl font-extrabold tracking-tight text-foreground">{stats.total}</p>
            <p className="mt-0.5 text-xs font-medium text-muted-foreground">Directory accounts loaded</p>
          </div>

          <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/50 p-4 shadow-sm dark:border-emerald-900/60 dark:bg-emerald-950/25">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-emerald-700 dark:text-emerald-400">Linked Accounts</span>
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <Link2 size={16} />
              </span>
            </div>
            <p className="mt-2 text-2xl font-extrabold tracking-tight text-foreground">{stats.linked}</p>
            <p className="mt-0.5 text-xs font-medium text-muted-foreground">
              {stats.total > 0 ? `${Math.round((stats.linked / stats.total) * 100)}% mapped to students` : "No families yet"}
            </p>
          </div>

          <div className="rounded-2xl border border-amber-200/80 bg-amber-50/50 p-4 shadow-sm dark:border-amber-900/60 dark:bg-amber-950/25">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-amber-700 dark:text-amber-400">Unlinked</span>
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
                <Link2Off size={16} />
              </span>
            </div>
            <p className="mt-2 text-2xl font-extrabold tracking-tight text-foreground">{stats.unlinked}</p>
            <p className="mt-0.5 text-xs font-medium text-muted-foreground">Needs student mapping</p>
          </div>

          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-muted-foreground">Active Portals</span>
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400">
                <UserCheck size={16} />
              </span>
            </div>
            <p className="mt-2 text-2xl font-extrabold tracking-tight text-foreground">{stats.active}</p>
            <p className="mt-0.5 text-xs font-medium text-muted-foreground">Enabled for Parent Portal</p>
          </div>
        </div>

        {/* Modern Filter & Segment Bar */}
        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative min-w-0 flex-1">
              <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                className="field !pl-10"
                placeholder="Search by parent name, mobile, email, or login ID…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                className="field w-auto text-xs font-bold"
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                aria-label="Filter by student class"
              >
                <option value="">All Classes</option>
                {CLASS_OPTIONS.map((c) => (
                  <option key={c} value={c}>Class {c}</option>
                ))}
              </select>

              <select
                className="field w-auto text-xs font-bold"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as "all" | "active" | "inactive")}
                aria-label="Filter by status"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active Only</option>
                <option value="inactive">Inactive Only</option>
              </select>

              <div
                className="inline-flex items-center rounded-xl border border-border bg-muted/40 p-1 text-xs font-bold"
                role="tablist"
                aria-label="Link filter"
              >
                {([
                  { id: "all", label: "All", count: stats.total },
                  { id: "linked", label: "Linked", count: stats.linked },
                  { id: "unlinked", label: "Unlinked", count: stats.unlinked }
                ] as const).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={linkTab === t.id}
                    onClick={() => setLinkTab(t.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                      linkTab === t.id
                        ? "bg-card text-primary shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <span>{t.label}</span>
                    <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-extrabold text-foreground">
                      {t.count}
                    </span>
                  </button>
                ))}
              </div>

              {hasFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setClassFilter("");
                    setStatusFilter("all");
                    setLinkTab("all");
                  }}
                  className="rounded-xl border border-border px-3 py-2 text-xs font-bold text-muted-foreground transition hover:bg-muted hover:text-foreground"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Directory List / Cards */}
        {loading && parents.length === 0 ? (
          <div className="flex items-center justify-center rounded-2xl border border-border bg-card p-12 text-sm font-semibold text-muted-foreground shadow-sm">
            <Loader2 size={18} className="mr-2 animate-spin text-primary" />
            Loading parent directory…
          </div>
        ) : visibleParents.length === 0 ? (
          <div className="flex flex-col items-center rounded-2xl border border-dashed border-border bg-card p-12 text-center shadow-sm">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-primary/10 text-primary">
              <Users size={22} />
            </span>
            <h3 className="mt-3 text-base font-extrabold text-foreground">No parents found</h3>
            <p className="mt-1 max-w-sm text-sm font-medium text-muted-foreground">
              {hasFilters
                ? "Try clearing your search or class filters to see more family accounts."
                : "Create a parent portal account and link it to one or more students."}
            </p>
            {!hasFilters && (
              <button type="button" onClick={() => setShowCreate(true)} className="btn-primary mt-4">
                <Plus size={16} /> Create Parent Login
              </button>
            )}
          </div>
        ) : (
          <div className="grid gap-3.5 xl:grid-cols-2">
            {visibleParents.map((p) => {
              const linkedCount = linkCounts[p.uid] ?? 0;
              const isActive = (p.status ?? "active") === "active";
              const isEditingRow = editing === p.uid;
              return (
                <article
                  key={p.uid}
                  onContextMenu={(e) => handleParentContextMenu(e, p)}
                  className="group flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-4 shadow-sm transition hover:border-primary/30 hover:shadow-md sm:p-5"
                >
                  {isEditingRow ? (
                    <form
                      className="space-y-3"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void submitEdit(p.uid);
                      }}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold uppercase tracking-wider text-primary">Edit Parent Profile</span>
                        <button
                          type="button"
                          onClick={() => setEditing(null)}
                          className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
                          aria-label="Cancel edit"
                        >
                          <X size={15} />
                        </button>
                      </div>
                      <div className="grid gap-2.5 sm:grid-cols-3">
                        <input
                          className="field"
                          required
                          placeholder="Full name"
                          value={editForm.fullName}
                          onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
                        />
                        <input
                          className="field"
                          required
                          placeholder="Phone"
                          value={editForm.phone}
                          onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                        />
                        <input
                          className="field"
                          type="email"
                          placeholder="Email"
                          value={editForm.email}
                          onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditing(null)}
                          className="rounded-xl border border-border px-3 py-1.5 text-xs font-bold text-muted-foreground hover:bg-muted"
                        >
                          Cancel
                        </button>
                        <button type="submit" disabled={savingEdit} className="btn-primary !py-1.5 text-xs">
                          {savingEdit ? "Saving…" : "Save Changes"}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <div className="flex items-start gap-3.5">
                        <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-sm font-extrabold text-primary">
                          {initialsOf(p.displayName)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="truncate text-base font-extrabold text-foreground">{p.displayName}</h3>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                                isActive
                                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                                  : "bg-destructive/15 text-destructive"
                              }`}
                            >
                              {isActive ? "Active" : "Inactive"}
                            </span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                                linkedCount > 0
                                  ? "bg-primary/10 text-primary"
                                  : "bg-amber-500/15 text-amber-700 dark:text-amber-400"
                              }`}
                            >
                              {linkedCount > 0 ? `${linkedCount} linked child${linkedCount === 1 ? "" : "ren"}` : "Unlinked"}
                            </span>
                          </div>

                          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-semibold text-muted-foreground">
                            {p.phone && (
                              <a href={`tel:${p.phone}`} className="inline-flex items-center gap-1.5 hover:text-foreground">
                                <Phone size={13} className="text-primary" />
                                {p.phone}
                              </a>
                            )}
                            {p.email && (
                              <a href={`mailto:${p.email}`} className="inline-flex items-center gap-1.5 truncate hover:text-foreground">
                                <Mail size={13} className="text-primary" />
                                <span className="truncate">{p.email}</span>
                              </a>
                            )}
                            {p.employeeId && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 font-mono text-[11px] font-bold text-foreground">
                                <ShieldCheck size={12} className="text-primary" />
                                {p.employeeId}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => void loadLinkData(p.uid)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/10 px-3 py-1.5 text-xs font-extrabold text-emerald-700 transition hover:bg-emerald-500/20 dark:text-emerald-400"
                          >
                            <Link2 size={13} /> Link Students
                          </button>
                          <button
                            type="button"
                            onClick={() => startEdit(p)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-primary/10 px-3 py-1.5 text-xs font-extrabold text-primary transition hover:bg-primary/20"
                          >
                            <Edit3 size={13} /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setResetPass(p.uid);
                              setPassForm({ password: "", confirmPassword: "" });
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/10 px-3 py-1.5 text-xs font-extrabold text-amber-700 transition hover:bg-amber-500/20 dark:text-amber-400"
                          >
                            <KeyRound size={13} /> Reset Pwd
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => void toggleParentStatus(p)}
                          title={isActive ? "Deactivate login" : "Activate login"}
                          className={`rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                            isActive
                              ? "border border-border bg-muted/50 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                              : "bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/25 dark:text-emerald-400"
                          }`}
                        >
                          {isActive ? "Deactivate" : "Activate"}
                        </button>
                      </div>
                    </>
                  )}
                </article>
              );
            })}
          </div>
        )}

        {hasMore && linkTab === "all" && !classFilter && (
          <div className="pt-2 text-center">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => void loadParents(nextCursor, true)}
              disabled={loadingMore}
            >
              {loadingMore ? "Loading…" : `Load more (${parents.length} shown)`}
            </button>
          </div>
        )}

        {/* Create Parent Login Modal */}
        {showCreate && (
          <OverlayPortal>
            <div
              className="fixed inset-0 z-[120] grid place-items-center bg-slate-950/55 p-4 backdrop-blur-sm"
              role="dialog"
              aria-modal="true"
              aria-label="Create parent login"
            >
              <form
                onSubmit={submitCreate}
                className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-2xl"
              >
                <div className="mb-4 flex items-center justify-between border-b border-border pb-3">
                  <div>
                    <h3 className="text-lg font-extrabold text-foreground">Create Parent Login</h3>
                    <p className="text-xs font-medium text-muted-foreground">
                      Provision a Parent Portal account to link children and track fees.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCreate(false)}
                    className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
                    aria-label="Close"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="grid gap-3.5 sm:grid-cols-2">
                  <label className="text-xs font-bold text-foreground">
                    Full Name *
                    <input
                      className="field mt-1"
                      required
                      value={form.fullName}
                      onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                      placeholder="e.g. Ramesh Kumar"
                    />
                  </label>
                  <label className="text-xs font-bold text-foreground">
                    Mobile Number *
                    <input
                      className="field mt-1"
                      required
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      placeholder="e.g. 9876543210"
                    />
                  </label>
                  <label className="text-xs font-bold text-foreground">
                    Login ID *
                    <input
                      className="field mt-1"
                      required
                      value={form.loginId}
                      onChange={(e) => setForm({ ...form, loginId: e.target.value })}
                      placeholder="e.g. PARENT001"
                    />
                  </label>
                  <label className="text-xs font-bold text-foreground">
                    Email (optional)
                    <input
                      className="field mt-1"
                      type="email"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      placeholder="parent@example.com"
                    />
                  </label>
                  <label className="text-xs font-bold text-foreground">
                    Password *
                    <PasswordInput
                      className="field mt-1"
                      required
                      minLength={8}
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                    />
                  </label>
                  <label className="text-xs font-bold text-foreground">
                    Confirm Password *
                    <PasswordInput
                      className="field mt-1"
                      required
                      minLength={8}
                      value={form.confirmPassword}
                      onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                    />
                  </label>
                </div>

                {form.password && form.confirmPassword && form.password !== form.confirmPassword && (
                  <p className="mt-2 text-xs font-semibold text-destructive">Passwords do not match.</p>
                )}

                <div className="mt-5 flex justify-end gap-2 border-t border-border pt-4">
                  <button
                    type="button"
                    onClick={() => setShowCreate(false)}
                    className="rounded-xl border border-border px-4 py-2 text-xs font-bold text-muted-foreground hover:bg-muted"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={creating || Boolean(form.password && form.confirmPassword && form.password !== form.confirmPassword)}
                    className="btn-primary text-xs"
                  >
                    {creating ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                    {creating ? "Creating…" : "Create Parent Login"}
                  </button>
                </div>
              </form>
            </div>
          </OverlayPortal>
        )}

        {/* Reset password modal */}
        {resetPass && (
          <OverlayPortal>
            <div
              className="fixed inset-0 z-[120] grid place-items-center bg-slate-950/55 p-4 backdrop-blur-sm"
              role="dialog"
              aria-modal="true"
              aria-label="Reset password"
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitReset(resetPass);
                }}
                className="w-full max-w-sm space-y-4 rounded-2xl border border-border bg-card p-5 shadow-2xl"
              >
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <div>
                    <h3 className="font-extrabold text-foreground">Reset Password</h3>
                    {resetPassParent && (
                      <p className="text-xs font-medium text-muted-foreground">{resetPassParent.displayName}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setResetPass(null)}
                    aria-label="Close"
                    className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
                  >
                    <X size={16} />
                  </button>
                </div>
                <label className="block text-xs font-bold text-foreground">
                  New password
                  <PasswordInput
                    className="field mt-1"
                    required
                    minLength={8}
                    value={passForm.password}
                    onChange={(e) => setPassForm({ ...passForm, password: e.target.value })}
                  />
                </label>
                <label className="block text-xs font-bold text-foreground">
                  Confirm password
                  <PasswordInput
                    className="field mt-1"
                    required
                    minLength={8}
                    value={passForm.confirmPassword}
                    onChange={(e) => setPassForm({ ...passForm, confirmPassword: e.target.value })}
                  />
                </label>
                {passForm.password && passForm.confirmPassword && passForm.password !== passForm.confirmPassword && (
                  <p className="text-xs font-semibold text-destructive">Passwords do not match.</p>
                )}
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    className="rounded-xl border border-border px-3.5 py-2 text-xs font-bold text-muted-foreground hover:bg-muted"
                    onClick={() => setResetPass(null)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn-primary text-xs"
                    disabled={savingPass || passForm.password !== passForm.confirmPassword || !passForm.password}
                  >
                    {savingPass ? "Updating…" : "Update Password"}
                  </button>
                </div>
              </form>
            </div>
          </OverlayPortal>
        )}

        {/* Link students modal */}
        {linking && (
          <OverlayPortal>
            <div
              className="fixed inset-0 z-[120] grid place-items-center bg-slate-950/55 p-4 backdrop-blur-sm"
              role="dialog"
              aria-modal="true"
              aria-label="Link students"
            >
              <div className="flex max-h-[85vh] w-full max-w-2xl flex-col gap-4 rounded-2xl border border-border bg-card p-5 shadow-2xl">
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <div>
                    <h3 className="text-base font-extrabold text-foreground">Link Students to Parent</h3>
                    {linkingParent && (
                      <p className="text-xs font-medium text-muted-foreground">
                        {linkingParent.displayName} {linkingParent.phone ? `· ${linkingParent.phone}` : ""}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setLinking(null);
                      setExistingLinks({ links: [], students: [] });
                      setLinkStudents([]);
                    }}
                    aria-label="Close"
                    className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-[200px] flex-1">
                    <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <input
                      className="field !pl-9"
                      placeholder="Search students by name or admission no…"
                      value={linkSearch}
                      onChange={(e) => setLinkSearch(e.target.value)}
                    />
                  </div>
                  <select
                    className="field w-auto capitalize text-xs font-bold"
                    value={linkRelation}
                    onChange={(e) => setLinkRelation(e.target.value)}
                    aria-label="Relationship"
                  >
                    {RELATIONS.map((r) => (
                      <option key={r} value={r} className="capitalize">
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto pr-1">
                  <h4 className="mb-2 text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">
                    Already Linked ({existingLinks.students.length})
                  </h4>
                  {loadingLinks ? (
                    <div className="flex items-center justify-center rounded-xl bg-muted/40 py-6 text-xs font-semibold text-muted-foreground">
                      <Loader2 size={15} className="mr-2 animate-spin" /> Loading family links…
                    </div>
                  ) : existingLinks.students.length === 0 ? (
                    <p className="rounded-xl bg-muted/40 px-3 py-3 text-center text-xs font-semibold text-muted-foreground">
                      No students linked yet.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {existingLinks.students.map((s) => {
                        const link = existingLinks.links.find((l) => l.studentId === s.id);
                        return (
                          <li
                            key={s.id}
                            className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background/60 px-3.5 py-2.5"
                          >
                            <div className="min-w-0">
                              <div className="truncate text-sm font-bold text-foreground">{s.studentName}</div>
                              <div className="text-[11px] font-semibold text-muted-foreground">
                                {s.admissionNumber} · Class {s.class}
                                {s.section ? `-${s.section}` : ""}
                                {link ? ` · ${link.relationship}${link.isPrimary ? " (primary)" : ""}` : ""}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={!link}
                              onClick={() => {
                                if (link) void unlinkStudent(linking, link.id);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-destructive/10 px-2.5 py-1.5 text-xs font-bold text-destructive hover:bg-destructive/20 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <Unlink size={13} /> Unlink
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  <h4 className="mb-2 mt-4 text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">
                    Available Students ({linkStudents.length})
                  </h4>
                  {linkStudents.length === 0 ? (
                    <p className="rounded-xl bg-muted/40 px-3 py-3 text-center text-xs font-semibold text-muted-foreground">
                      No matching unlinked students.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {linkStudents.map((s) => (
                        <li
                          key={s.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background/60 px-3.5 py-2.5"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-sm font-bold text-foreground">{s.studentName}</div>
                            <div className="text-[11px] font-semibold text-muted-foreground">
                              {s.admissionNumber} · Class {s.class}
                              {s.section ? `-${s.section}` : ""}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void linkStudent(linking, s.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-500/25 dark:text-emerald-400"
                          >
                            <Link2 size={13} /> Link
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          </OverlayPortal>
        )}

        <RowContextMenu menu={rowMenu} onClose={() => setRowMenu(null)} />
      </section>
    </>
  );
}
