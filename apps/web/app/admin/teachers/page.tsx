"use client";

import { PageHeader } from "@/components/PageHeader";
import { PasswordInput } from "@/components/PasswordInput";
import { ActionMenu } from "@/components/ActionMenu";
import { usePopup } from "@/components/CenterPopup";
import { useAdminSession } from "@/components/AdminSessionContext";
import { auth, isFirebaseConfigured } from "@sri-narayana/shared/firebase/client";
import { demoTeachers, formatLabel, type Teacher } from "@sri-narayana/shared";
import { CheckCircle2, Edit3, Eye, KeyRound, Loader2, Plus, RotateCw, Search, Trash2, UserX, X } from "lucide-react";
import type { FormEvent } from "react";
import { useRefreshOnFocus } from "@/lib/useRefreshOnFocus";
import RowContextMenu, { type ContextMenuItem } from "@/components/RowContextMenu";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { payrollSessionHeaders } from "@/lib/payrollSessionClient";
import { adminApiRequest } from "@/lib/adminApiClient";

type ExtendedTeacher = Teacher & {
  loginLinked?: boolean;
  linkedAccountEmail?: string;
  linkedAccountUid?: string;
  missingTeacherProfile?: boolean;
};

type TeacherFormState = {
  fullName: string;
  employeeId: string;
  subject: string;
  phone: string;
  baseSalary: string;
  biometricUserId: string;
  password: string;
  confirmPassword: string;
  status: "active" | "inactive";
  employmentType: "full_time" | "part_time_morning" | "part_time_afternoon";
};

const blankForm: TeacherFormState = {
  fullName: "",
  employeeId: "",
  subject: "",
  phone: "",
  baseSalary: "",
  biometricUserId: "",
  password: "",
  confirmPassword: "",
  status: "active",
  employmentType: "full_time"
};

function formFromTeacher(teacher: Teacher): TeacherFormState {
  return {
    fullName: teacher.fullName ?? "",
    employeeId: teacher.employeeId ?? "",
    subject: teacher.subject ?? "",
    phone: teacher.phone ?? "",
    baseSalary: String(teacher.baseSalary ?? ""),
    biometricUserId: teacher.biometricUserId ?? "",
    password: "",
    confirmPassword: "",
    status: teacher.status === "inactive" ? "inactive" : "active",
    employmentType: teacher.employmentType ?? "full_time"
  };
}

function teacherPayload(form: TeacherFormState, isCreate: boolean) {
  const base = {
    fullName: form.fullName.trim(),
    employeeId: form.employeeId.trim(),
    subject: form.subject.trim(),
    phone: form.phone.trim(),
    biometricUserId: form.biometricUserId.trim(),
    baseSalary: Number(form.baseSalary || 0),
    status: form.status,
    employmentType: form.employmentType
  };
  return isCreate
    ? { ...base, password: form.password, confirmPassword: form.confirmPassword }
    : base;
}

const DEMO_DATA_ENABLED = process.env.NODE_ENV !== "production";

export default function TeachersPage() {
  const { role } = useAdminSession();
  const toast = usePopup();
  const canManageTeachers = role === "super_admin";
  const hideSalary = role === "accountant" || role === "principal";
  const [query, setQuery] = useState("");
  const [includeLinked, setIncludeLinked] = useState(true);
  const [includeSupport, setIncludeSupport] = useState(false);
  const [teachers, setTeachers] = useState<ExtendedTeacher[]>(!isFirebaseConfigured && DEMO_DATA_ENABLED ? demoTeachers : []);
  const [form, setForm] = useState<TeacherFormState>(blankForm);
  const [editingTeacher, setEditingTeacher] = useState<ExtendedTeacher | null>(null);
  const [linkingUid, setLinkingUid] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [resetTeacher, setResetTeacher] = useState<ExtendedTeacher | null>(null);
  const [resetPassword, setResetPassword] = useState({ password: "", confirmPassword: "" });
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [rowMenu, setRowMenu] = useState<{ x: number; y: number; items: ContextMenuItem[] } | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query), 150);
    return () => clearTimeout(timer);
  }, [query]);

  const filteredTeachers = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    if (!q) return teachers;
    return teachers.filter((teacher) =>
      `${teacher.fullName} ${teacher.employeeId} ${teacher.subject ?? ""} ${teacher.phone ?? ""} ${teacher.biometricUserId ?? ""} ${teacher.email ?? ""} ${teacher.linkedAccountEmail ?? ""} ${teacher.uid ?? ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [teachers, debouncedQuery]);

  const apiRequest = async <T,>(path: string, init?: RequestInit): Promise<T> => {
    return adminApiRequest<T>(path, init, init?.method && init.method !== "GET" ? undefined : { fresh: false });
  };

  const loadTeachers = async (_cursor?: string | null, _append = false, fresh = false) => {
    if (!isFirebaseConfigured) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        pageSize: "300",
        excludeDrivers: "1",
        includeLinked: includeLinked ? "1" : "0",
        includeNonTeaching: includeSupport ? "1" : "0"
      });
      const result = await adminApiRequest<{ teachers: ExtendedTeacher[]; nextCursor?: string | null; hasMore?: boolean }>(
        `/api/admin/teachers?${params}`,
        undefined,
        fresh ? { fresh: true } : undefined
      );
      setTeachers(result.teachers ?? []);
      setNextCursor(result.nextCursor ?? null);
      setHasMore(Boolean(result.hasMore));
    } catch (err) {
      toast.error("Unable to load teachers", err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTeachers();
  }, [includeLinked, includeSupport]);
  useRefreshOnFocus(() => { void loadTeachers(); });

  const startCreate = () => {
    if (!canManageTeachers) return;
    setEditingTeacher(null);
    setForm(blankForm);
    setShowForm(true);
  };

  const createProfileForLinkedAccount = async (teacher: ExtendedTeacher) => {
    const uid = teacher.linkedAccountUid || teacher.uid;
    if (!uid) return;
    setLinkingUid(uid);
    try {
      await apiRequest(`/api/admin/users/${uid}/attendance-link`, {
        method: "POST",
        body: JSON.stringify({
          fullName: teacher.fullName,
          employeeId: teacher.employeeId || `TCH${uid.slice(0, 6).toUpperCase()}`,
          subject: teacher.subject && teacher.subject !== "Unassigned" ? teacher.subject : "General",
          biometricUserId: teacher.biometricUserId || "",
          employmentType: "full_time",
          baseSalary: 0
        })
      });
      toast.success("Teacher profile linked cleanly.");
      await loadTeachers(null, false, true);
    } catch (err) {
      toast.error("Unable to link profile", err instanceof Error ? err.message : undefined);
    } finally {
      setLinkingUid(null);
    }
  };

  const startEdit = (teacher: ExtendedTeacher) => {
    if (!canManageTeachers) return;
    if (teacher.missingTeacherProfile) {
      void createProfileForLinkedAccount(teacher);
      return;
    }
    setEditingTeacher(teacher);
    setForm(formFromTeacher(teacher));
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditingTeacher(null);
    setForm(blankForm);
  };

  // Helper to create context menu items for a teacher
  const getTeacherMenuItems = (teacher: Teacher): ContextMenuItem[] => [
    {
      label: "View details",
      icon: <Eye size={15} />,
      onSelect: () => {
        setEditingTeacher(teacher);
        setForm(formFromTeacher(teacher));
        setShowForm(true);
      }
    },
    ...(canManageTeachers
      ? [
          { label: "Edit", icon: <Edit3 size={15} />, disabled: loading, onSelect: () => void startEdit(teacher) },
          { label: "Reset password", icon: <KeyRound size={15} />, disabled: loading, onSelect: () => void setResetTeacher(teacher) },
          {
            label: teacher.status === "active" ? "Deactivate" : "Activate",
            icon: teacher.status === "active" ? <UserX size={15} /> : <CheckCircle2 size={15} />,
            disabled: loading,
            onSelect: () => void toggleStatus(teacher)
          },
          { label: "Delete permanently", icon: <Trash2 size={15} />, danger: true, disabled: loading, onSelect: () => void deleteTeacher(teacher) }
        ]
      : [])
  ];

  const handleTeacherContextMenu = (e: React.MouseEvent, teacher: Teacher) => {
    e.preventDefault();
    setRowMenu({ x: e.clientX, y: e.clientY, items: getTeacherMenuItems(teacher) });
  };

  const submitTeacher = async (event: FormEvent) => {
    event.preventDefault();
    setLoading(true);
    try {
      if (!isFirebaseConfigured) {
        throw new Error("Firebase web config is required before creating teacher logins.");
      }

      if (editingTeacher) {
        const result = await apiRequest<{ message?: string }>(`/api/admin/teachers/${editingTeacher.id}`, {
          method: "PATCH",
          body: JSON.stringify({ teacher: teacherPayload(form, false) })
        });
        toast.success(result.message ?? "Teacher details updated.");
      } else {
        const result = await apiRequest<{ message?: string }>("/api/admin/teachers", {
          method: "POST",
          body: JSON.stringify({ teacher: teacherPayload(form, true) })
        });
        toast.success(result.message ?? "Teacher login and Firestore profile created.");
      }
      closeForm();
      await loadTeachers();
    } catch (err) {
      toast.error("Unable to save teacher", err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  };

  const toggleStatus = async (teacher: Teacher) => {
    if (!canManageTeachers) return;
    setLoading(true);
    try {
      const result = await apiRequest<{ message?: string }>(`/api/admin/teachers/${teacher.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          teacher: {
            fullName: teacher.fullName,
            employeeId: teacher.employeeId,
            subject: teacher.subject,
            phone: teacher.phone ?? "",
            baseSalary: teacher.baseSalary,
            biometricUserId: teacher.biometricUserId ?? "",
            status: teacher.status === "active" ? "inactive" : "active"
          }
        })
      });
      toast.success(result.message ?? (teacher.status === "active" ? "Teacher deactivated." : "Teacher activated."));
      await loadTeachers();
    } catch (err) {
      toast.error("Unable to update status", err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  };

  const submitResetPassword = async (event: FormEvent) => {
    event.preventDefault();
    if (!resetTeacher) return;
    setLoading(true);
    try {
      const result = await apiRequest<{ message?: string }>(`/api/admin/teachers/${resetTeacher.id}/reset-password`, {
        method: "POST",
        body: JSON.stringify(resetPassword)
      });
      setResetTeacher(null);
      setResetPassword({ password: "", confirmPassword: "" });
      toast.success(result.message ?? "Teacher password reset in Firebase Auth.");
    } catch (err) {
      toast.error("Unable to reset password", err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  };

  const deleteTeacher = async (teacher: Teacher) => {
    if (!canManageTeachers) return;
    const ok = await toast.confirm(
      `Permanently delete ${teacher.fullName}?`,
      `${teacher.employeeId}. Their login will be removed. Attendance history is kept.`,
      { okLabel: "Delete", danger: true }
    );
    if (!ok) return;
    setLoading(true);
    try {
      await apiRequest(`/api/admin/teachers/${teacher.id}`, { method: "DELETE" });
      toast.success("Teacher deleted.");
      await loadTeachers();
    } catch (err) {
      toast.error("Unable to delete teacher", err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Teacher Management"
        description="Create Employee ID logins, maintain teacher profiles, and control active access."
        action={
          canManageTeachers ? (
            <button className="btn-primary" onClick={startCreate}>
              <Plus size={16} /> Add Teacher Login
            </button>
          ) : null
        }
      />

      <section className="space-y-5 p-4 md:p-7">
        {!isFirebaseConfigured && (
          <div className="rounded-2xl border border-[#ffe1ab] bg-[#fff8ea] px-4 py-3 text-sm font-semibold text-[#9f7116]">
            Firebase web config is not set yet. Add Teacher Login needs Firebase Auth and Admin credentials.
          </div>
        )}

        {showForm && (
          <form onSubmit={submitTeacher} className="card p-4">
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-[#1f2136]">{editingTeacher ? "Edit teacher" : "Add Teacher Login"}</h2>
                <p className="mt-1 text-sm font-medium text-[#7d86a8]">
                  Employee ID becomes the hidden Firebase email automatically. Password is sent only to Firebase Auth.
                </p>
              </div>
              <button type="button" className="grid h-9 w-9 place-items-center rounded-xl text-[#7d86a8] hover:bg-[#f4f5fb] hover:text-[#3033a1]" onClick={closeForm} title="Close">
                <X size={18} />
              </button>
            </div>

            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              <label className="space-y-1 text-sm font-medium">
                <span>Full name</span>
                <input className="field" value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} required />
              </label>
              <label className="space-y-1 text-sm font-medium">
                <span>Employee ID</span>
                <input className="field uppercase" value={form.employeeId} onChange={(event) => setForm({ ...form, employeeId: event.target.value })} required />
              </label>
              <label className="space-y-1 text-sm font-medium">
                <span>Subject</span>
                <input className="field" value={form.subject} onChange={(event) => setForm({ ...form, subject: event.target.value })} required />
              </label>
              <label className="space-y-1 text-sm font-medium">
                <span>Phone number</span>
                <input className="field" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} />
              </label>
              <label className="space-y-1 text-sm font-medium">
                <span>Base salary</span>
                <input className="field" type="number" min="0" value={form.baseSalary} onChange={(event) => setForm({ ...form, baseSalary: event.target.value })} required />
              </label>
              <label className="space-y-1 text-sm font-medium">
                <span>Biometric User ID</span>
                <input className="field" value={form.biometricUserId} onChange={(event) => setForm({ ...form, biometricUserId: event.target.value })} />
              </label>
              <label className="space-y-1 text-sm font-medium">
                <span>Status</span>
                <select className="field" value={form.status} onChange={(event) => {
                  const value = event.target.value;
                  setForm({ ...form, status: value === "active" || value === "inactive" ? value : form.status });
                }}>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </label>
              <label className="space-y-1 text-sm font-medium">
                <span>Employment type</span>
                <select
                  className="field"
                  value={form.employmentType}
                  onChange={(event) => setForm({ ...form, employmentType: event.target.value === "full_time" || event.target.value === "part_time_morning" || event.target.value === "part_time_afternoon" ? event.target.value : form.employmentType })}
                >
                  <option value="full_time">Full-time (6:00–9:30 in · 4:30–5:30 out)</option>
                  <option value="part_time_morning">Part-time Morning (in by 9:30 · out by 12:00)</option>
                  <option value="part_time_afternoon">Part-time Afternoon (in 12:00–1:00 · out 4:30–5:30)</option>
                </select>
              </label>
              {!editingTeacher && (
                <>
                  <label className="space-y-1 text-sm font-medium">
                    <span>Password</span>
                    <PasswordInput className="field" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required />
                  </label>
                  <label className="space-y-1 text-sm font-medium">
                    <span>Confirm password</span>
                    <PasswordInput value={form.confirmPassword} onChange={(event) => setForm({ ...form, confirmPassword: event.target.value })} required />
                  </label>
                </>
              )}
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button className="btn-primary" disabled={loading}>
                {loading ? <Loader2 size={16} className="animate-spin" /> : <RotateCw size={16} />}
                {loading ? "Saving..." : editingTeacher ? "Save changes" : "Create teacher login"}
              </button>
              <button type="button" className="btn-secondary" onClick={closeForm}>
                Cancel
              </button>
            </div>
          </form>
        )}

        {resetTeacher && (
          <form onSubmit={submitResetPassword} className="card p-4">
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-[#1f2136]">Reset password</h2>
                <p className="mt-1 text-sm font-medium text-[#7d86a8]">{resetTeacher.fullName} · {resetTeacher.employeeId}</p>
              </div>
              <button type="button" className="grid h-9 w-9 place-items-center rounded-xl text-[#7d86a8] hover:bg-[#f4f5fb] hover:text-[#3033a1]" onClick={() => setResetTeacher(null)} title="Close">
                <X size={18} />
              </button>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <PasswordInput placeholder="New password" value={resetPassword.password} onChange={(event) => setResetPassword({ ...resetPassword, password: event.target.value })} required />
              <PasswordInput placeholder="Confirm new password" value={resetPassword.confirmPassword} onChange={(event) => setResetPassword({ ...resetPassword, confirmPassword: event.target.value })} required />
            </div>
            <button className="btn-primary mt-4" disabled={loading}>
              <KeyRound size={16} /> {loading ? "Resetting..." : "Reset password"}
            </button>
          </form>
        )}

        <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="relative min-w-[260px] flex-1 max-w-md">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8490b9]" />
            <input
              className="field pl-10"
              placeholder="Search name, Emp ID, subject, Bio ID, email, or linked account"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs font-bold text-[#4b5375]">
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[#3033a1]"
                checked={includeLinked}
                onChange={(e) => setIncludeLinked(e.target.checked)}
              />
              Include Linked Login Accounts
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[#3033a1]"
                checked={includeSupport}
                onChange={(e) => setIncludeSupport(e.target.checked)}
              />
              Include Office/Support
            </label>
            <button type="button" className="btn-secondary !py-1.5 text-xs" onClick={() => void loadTeachers(null, false, true)} disabled={loading}>
              <RotateCw size={13} /> Refresh
            </button>
          </div>
        </div>

        {/* Mobile: staff cards */}
        <div className="space-y-3 md:hidden">
          {filteredTeachers.map((teacher) => (
            <div key={teacher.id} className="card p-4" onContextMenu={(e) => handleTeacherContextMenu(e, teacher)}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-base font-bold text-[#1f2136]">{teacher.fullName}</p>
                  <p className="mt-0.5 text-xs font-medium text-[#7d86a8]">{teacher.subject || "—"} · {teacher.employeeId}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className={teacher.status === "active" ? "rounded-full bg-[#e6f8ef] px-2.5 py-1 text-xs font-bold text-[#13a961]" : "rounded-full bg-[#eef0f7] px-2.5 py-1 text-xs font-bold text-[#7d86a8]"}>
                    {formatLabel(teacher.status)}
                  </span>
                  {canManageTeachers && (
                    <ActionMenu
                      items={[
                        { label: "Edit", icon: Edit3, onClick: () => startEdit(teacher), disabled: !isFirebaseConfigured || loading },
                        { label: "Reset password", icon: KeyRound, onClick: () => setResetTeacher(teacher), disabled: !isFirebaseConfigured || loading },
                        { label: teacher.status === "active" ? "Deactivate" : "Activate", icon: teacher.status === "active" ? UserX : CheckCircle2, onClick: () => toggleStatus(teacher), disabled: !isFirebaseConfigured || loading },
                        { label: "Delete permanently", icon: Trash2, destructive: true, onClick: () => void deleteTeacher(teacher) }
                      ]}
                    />
                  )}
                </div>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2">
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-[#8490b9]">Phone</dt>
                  <dd className="text-sm font-semibold text-[#303247]">{teacher.phone ? <a href={`tel:${teacher.phone}`} className="text-[#3033a1]">{teacher.phone}</a> : "--"}</dd>
                </div>
                {!hideSalary && (
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-[#8490b9]">Base Salary</dt>
                    <dd className="text-sm font-semibold text-[#303247]">₹{Number(teacher.baseSalary ?? 0).toLocaleString("en-IN")}</dd>
                  </div>
                )}
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-[#8490b9]">Biometric ID</dt>
                    <dd className="text-sm font-semibold text-[#303247]">{teacher.biometricUserId || "--"}</dd>
                </div>
              </dl>
            </div>
          ))}
          {!filteredTeachers.length && (
            <div className="card p-8 text-center text-sm font-medium text-[#7d86a8]">{loading ? "Loading teachers..." : "No teachers found."}</div>
          )}
        </div>

        {/* Desktop / tablet: table */}
        <div className="card hidden overflow-x-auto md:block">
          <table className="w-full min-w-[980px] text-left text-sm">
            <thead className="bg-stone-50 text-xs uppercase text-stone-500">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Employee ID</th>
                <th className="px-4 py-3">Subject</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">Biometric ID</th>
                {!hideSalary && <th className="px-4 py-3">Base salary</th>}
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredTeachers.map((teacher) => (
                <tr key={teacher.id} className="border-t border-stone-100" onContextMenu={(e) => handleTeacherContextMenu(e, teacher)}>
                  <td className="px-4 py-3 font-medium">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span>{teacher.fullName}</span>
                      {teacher.missingTeacherProfile && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-800">
                          Linked Account (No Profile)
                        </span>
                      )}
                      {teacher.loginLinked && !teacher.missingTeacherProfile && (
                        <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                          Login Linked
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3">{teacher.employeeId}</td>
                  <td className="px-4 py-3">{teacher.subject}</td>
                  <td className="px-4 py-3">{teacher.phone || "--"}</td>
                  <td className="px-4 py-3">{teacher.biometricUserId || "--"}</td>
                  {!hideSalary && <td className="px-4 py-3 font-semibold">₹{Number(teacher.baseSalary ?? 0).toLocaleString("en-IN")}</td>}
                  <td className="px-4 py-3">
                    <span className={teacher.status === "active" ? "rounded-full bg-[#e6f8ef] px-2.5 py-1 text-xs font-bold text-[#13a961]" : "rounded-full bg-[#eef0f7] px-2.5 py-1 text-xs font-bold text-[#7d86a8]"}>
                      {teacher.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {teacher.missingTeacherProfile ? (
                      canManageTeachers ? (
                        <button
                          type="button"
                          className="btn-primary !py-1.5 text-xs"
                          disabled={linkingUid === (teacher.linkedAccountUid || teacher.uid)}
                          onClick={() => void createProfileForLinkedAccount(teacher)}
                        >
                          {linkingUid === (teacher.linkedAccountUid || teacher.uid) ? "Linking…" : "Create / Link Profile"}
                        </button>
                      ) : (
                        <span className="text-xs font-semibold text-amber-700">Profile missing</span>
                      )
                    ) : canManageTeachers ? (
                      <div className="flex flex-wrap gap-2">
                        <button className="btn-secondary" onClick={() => startEdit(teacher)} disabled={!isFirebaseConfigured || loading}>
                          <Edit3 size={15} /> Edit
                        </button>
                        <button className="btn-secondary" onClick={() => setResetTeacher(teacher)} disabled={!isFirebaseConfigured || loading}>
                          <KeyRound size={15} /> Reset
                        </button>
                        <button className="btn-secondary" onClick={() => toggleStatus(teacher)} disabled={!isFirebaseConfigured || loading}>
                          {teacher.status === "active" ? <UserX size={15} /> : <CheckCircle2 size={15} />}
                          {teacher.status === "active" ? "Deactivate" : "Activate"}
                        </button>
                        <button className="btn-secondary !text-[#ed515d]" onClick={() => deleteTeacher(teacher)} disabled={!isFirebaseConfigured || loading}>
                          <Trash2 size={15} /> Delete
                        </button>
                      </div>
                    ) : (
                      <span className="text-sm font-medium text-[#9aa4c4]">View only</span>
                    )}
                  </td>
                </tr>
              ))}
              {!filteredTeachers.length && (
                <tr>
                  <td className="px-4 py-8 text-center text-sm font-medium text-[#7d86a8]" colSpan={8}>
                    {loading ? "Loading teachers..." : "No teachers found."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {hasMore && (
          <div className="mt-4 text-center">
            <button
              type="button"
              className="btn-secondary"
              disabled={loadingMore}
              onClick={() => void loadTeachers(nextCursor, true)}
            >
              {loadingMore ? "Loading…" : `Load more (${teachers.length} shown)`}
            </button>
          </div>
        )}
      </section>
      <RowContextMenu menu={rowMenu} onClose={() => setRowMenu(null)} />
    </>
  );
}