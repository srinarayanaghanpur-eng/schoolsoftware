"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Building2, CheckCircle2, Pencil, Plus, Power, ShieldCheck, X } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import OverlayPortal from "@/components/OverlayPortal";
import { usePopup } from "@/components/CenterPopup";
import { useOptionalActiveSchool } from "@/components/ActiveSchoolContext";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";

type SchoolRow = {
  id: string;
  name: string;
  code: string;
  mode: "day_school" | "boarding" | "hybrid";
  board?: string;
  phone?: string;
  email?: string;
  address?: string;
  plan?: string;
  studentLimit?: number;
  status: "active" | "suspended";
};

export default function SchoolsManagerPage() {
  const popup = usePopup();
  const { activeSchoolId, setActiveSchoolId, refreshSchools } = useOptionalActiveSchool();
  const [schools, setSchools] = useState<SchoolRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [mode, setMode] = useState<"day_school" | "boarding" | "hybrid">("day_school");
  const [board, setBoard] = useState("CBSE");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [plan, setPlan] = useState<"spark_free" | "standard" | "enterprise">("spark_free");
  const [studentLimit, setStudentLimit] = useState("1000");

  const [editingSchool, setEditingSchool] = useState<SchoolRow | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editName, setEditName] = useState("");
  const [editBoard, setEditBoard] = useState("CBSE");
  const [editPhone, setEditPhone] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editAddress, setEditAddress] = useState("");
  const [editMode, setEditMode] = useState<"day_school" | "boarding" | "hybrid">("day_school");
  const [editPlan, setEditPlan] = useState<"spark_free" | "standard" | "enterprise">("spark_free");
  const [editLimit, setEditLimit] = useState("1000");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await adminApiRequest<{ ok: boolean; schools: SchoolRow[] }>("/api/admin/schools", undefined, { fresh: true });
      setSchools(res.schools ?? []);
    } catch (err) {
      setError(err instanceof AdminApiError ? err.message : "Failed to load schools");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await adminApiRequest("/api/admin/schools", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          code: code.trim(),
          mode,
          board: board.trim(),
          phone: phone.trim(),
          email: email.trim(),
          address: address.trim(),
          plan,
          studentLimit: Number(studentLimit || 1000)
        })
      });
      window.dispatchEvent(new Event("snhs-schools-updated"));
      await refreshSchools();
      popup.success("School added", `${name.trim()} created.`);
      setShowCreate(false);
      setName("");
      setCode("");
      setPhone("");
      setEmail("");
      setAddress("");
      await load();
    } catch (err) {
      popup.error("Create failed", err instanceof AdminApiError ? err.message : "Could not add school.");
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (school: SchoolRow) => {
    setEditingSchool(school);
    setEditName(school.name || "");
    setEditBoard(school.board || "CBSE");
    setEditPhone(school.phone || "");
    setEditEmail(school.email || "");
    setEditAddress(school.address || "");
    setEditMode(school.mode || "day_school");
    setEditPlan((school.plan as "spark_free" | "standard" | "enterprise") || "spark_free");
    setEditLimit(String(school.studentLimit ?? 1000));
  };

  const handleSaveEdit = async (event: FormEvent) => {
    event.preventDefault();
    if (!editingSchool || editSaving) return;
    setEditSaving(true);
    try {
      await adminApiRequest("/api/admin/schools", {
        method: "PATCH",
        body: JSON.stringify({
          id: editingSchool.id,
          name: editName.trim(),
          board: editBoard.trim(),
          phone: editPhone.trim(),
          email: editEmail.trim(),
          address: editAddress.trim(),
          mode: editMode,
          plan: editPlan,
          studentLimit: Number(editLimit || 1000)
        })
      });
      window.dispatchEvent(new Event("snhs-schools-updated"));
      await refreshSchools();
      popup.success("School updated", `${editName.trim()} changes saved.`);
      setEditingSchool(null);
      await load();
    } catch (err) {
      popup.error("Update failed", err instanceof AdminApiError ? err.message : "Could not update school.");
    } finally {
      setEditSaving(false);
    }
  };

  const toggleStatus = async (school: SchoolRow) => {
    const nextStatus = school.status === "active" ? "suspended" : "active";
    try {
      await adminApiRequest("/api/admin/schools", {
        method: "PATCH",
        body: JSON.stringify({ id: school.id, status: nextStatus })
      });
      window.dispatchEvent(new Event("snhs-schools-updated"));
      await refreshSchools();
      popup.success("Updated", `${school.name} marked ${nextStatus}.`);
      await load();
    } catch (err) {
      popup.error("Update failed", err instanceof AdminApiError ? err.message : "Could not update school.");
    }
  };

  return (
    <>
      <PageHeader
        title="Multi-School Manager"
        description="Manage tenant schools, plans, and campus configurations when Multi-School Mode is enabled."
        action={
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/branches" className="btn-secondary">
              Branches
            </Link>
            <button type="button" className="btn-primary inline-flex items-center gap-2" onClick={() => setShowCreate(true)}>
              <Plus size={16} /> Add school
            </button>
          </div>
        }
      />

      <section className="space-y-4 p-4 md:p-7">
        <div className="card flex items-start gap-3 p-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <ShieldCheck size={19} />
          </span>
          <p className="text-xs font-medium text-muted-foreground">
            Multi-School mode is controlled by <Link href="/admin/portal" className="font-bold text-primary underline">Portal &amp; Module Switches</Link>. Turning it off returns to single Day School mode while preserving your school records safely.
          </p>
        </div>

        {error && (
          <div className="card flex items-center justify-between gap-3 border-l-4 border-l-destructive p-4 text-sm font-semibold text-destructive">
            <span>{error}</span>
            <button type="button" className="btn-secondary !py-1.5 text-xs" onClick={() => void load()}>
              Retry
            </button>
          </div>
        )}

        {showCreate && (
          <form onSubmit={handleCreate} className="card space-y-4 p-5">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-extrabold text-foreground">Register School</h2>
              <button type="button" onClick={() => setShowCreate(false)} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted">
                <X size={18} />
              </button>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-muted-foreground">School Name</label>
                <input className="field" required placeholder="Sri Narayana High School" value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-muted-foreground">Code</label>
                <input className="field uppercase" required placeholder="SNHS01" value={code} onChange={(e) => setCode(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-muted-foreground">School Mode</label>
                <select className="field" value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
                  <option value="day_school">Day School</option>
                  <option value="boarding">Boarding</option>
                  <option value="hybrid">Day + Boarding</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-muted-foreground">Board</label>
                <input className="field" placeholder="CBSE / State" value={board} onChange={(e) => setBoard(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-muted-foreground">Tier / Plan</label>
                <select className="field" value={plan} onChange={(e) => setPlan(e.target.value as typeof plan)}>
                  <option value="spark_free">Spark Free Friendly</option>
                  <option value="standard">Standard</option>
                  <option value="enterprise">Enterprise</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-muted-foreground">Student Limit</label>
                <input type="number" className="field" min={10} max={50000} value={studentLimit} onChange={(e) => setStudentLimit(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-muted-foreground">Phone</label>
                <input className="field" placeholder="6300038389" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-muted-foreground">Email</label>
                <input type="email" className="field" placeholder="campus@school.edu" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-muted-foreground">Address</label>
                <input className="field" placeholder="City, District" value={address} onChange={(e) => setAddress(e.target.value)} />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setShowCreate(false)}>Cancel</button>
              <button type="submit" className="btn-primary" disabled={saving}>{saving ? "Saving…" : "Save school"}</button>
            </div>
          </form>
        )}

        <div className="card overflow-hidden">
          {loading ? (
            <div className="p-8 text-center text-sm font-semibold text-muted-foreground">Loading schools…</div>
          ) : schools.length === 0 ? (
            <div className="p-10 text-center">
              <Building2 size={28} className="mx-auto text-muted-foreground" />
              <p className="mt-2 text-base font-extrabold text-foreground">No additional schools registered yet</p>
              <p className="mt-1 text-sm text-muted-foreground">Add your first school campus or tenant above.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-muted">
                  <tr>
                    <th className="px-4 py-3 text-xs font-bold uppercase text-muted-foreground">School</th>
                    <th className="px-4 py-3 text-xs font-bold uppercase text-muted-foreground">Mode</th>
                    <th className="px-4 py-3 text-xs font-bold uppercase text-muted-foreground">Plan / Cap</th>
                    <th className="px-4 py-3 text-xs font-bold uppercase text-muted-foreground">Status</th>
                    <th className="px-4 py-3 text-right text-xs font-bold uppercase text-muted-foreground">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {schools.map((school) => (
                    <tr key={school.id} className="border-b border-border last:border-b-0">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <p className="font-extrabold text-foreground">{school.name}</p>
                          {activeSchoolId === school.id && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-extrabold text-primary">
                              <CheckCircle2 size={11} /> Active Context
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-mono text-muted-foreground">
                          {school.code} · {school.board || "CBSE"}
                          {school.phone ? ` · ${school.phone}` : ""}
                        </p>
                        {school.address && <p className="text-[11px] text-muted-foreground">{school.address}</p>}
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold capitalize text-muted-foreground">
                        {String(school.mode || "day_school").replace("_", " ")}
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold text-muted-foreground">
                        {school.plan || "spark_free"} · {school.studentLimit ?? 1000} students
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-extrabold ${school.status === "suspended" ? "bg-[#ffebed] text-[#c83f4d]" : "bg-[#e6f8ef] text-[#0f8d52]"}`}>
                          {school.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {activeSchoolId !== school.id && school.status !== "suspended" && (
                            <button
                              type="button"
                              className="btn-secondary !py-1.5 text-xs"
                              onClick={() => {
                                setActiveSchoolId(school.id);
                                popup.success("Active school switched", `${school.name} is now selected.`);
                              }}
                            >
                              Use Campus
                            </button>
                          )}
                          <button type="button" className="btn-secondary !py-1.5 text-xs" onClick={() => openEditModal(school)}>
                            <Pencil size={13} /> Edit
                          </button>
                          <button type="button" className="btn-secondary !py-1.5 text-xs" onClick={() => void toggleStatus(school)}>
                            <Power size={13} /> {school.status === "active" ? "Suspend" : "Activate"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {editingSchool && (
        <OverlayPortal>
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm">
          <form onSubmit={handleSaveEdit} className="card w-full max-w-2xl max-h-[90vh] overflow-y-auto space-y-4 p-5">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h2 className="text-base font-extrabold text-foreground">Edit School</h2>
                <p className="text-xs font-mono text-muted-foreground">{editingSchool.code}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingSchool(null)}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
              >
                <X size={18} />
              </button>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-muted-foreground">School Name</label>
                <input className="field" required value={editName} onChange={(e) => setEditName(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-muted-foreground">Board</label>
                <input className="field" value={editBoard} onChange={(e) => setEditBoard(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-muted-foreground">Phone</label>
                <input className="field" value={editPhone} onChange={(e) => setEditPhone(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-muted-foreground">Email</label>
                <input type="email" className="field" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} />
              </div>
              <div className="md:col-span-2">
                <label className="mb-1 block text-xs font-bold text-muted-foreground">Address</label>
                <input className="field" value={editAddress} onChange={(e) => setEditAddress(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-muted-foreground">School Mode</label>
                <select className="field" value={editMode} onChange={(e) => setEditMode(e.target.value as typeof editMode)}>
                  <option value="day_school">Day School</option>
                  <option value="boarding">Boarding</option>
                  <option value="hybrid">Day + Boarding</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-muted-foreground">Tier / Plan</label>
                <select className="field" value={editPlan} onChange={(e) => setEditPlan(e.target.value as typeof editPlan)}>
                  <option value="spark_free">Spark Free Friendly</option>
                  <option value="standard">Standard</option>
                  <option value="enterprise">Enterprise</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-muted-foreground">Student Limit</label>
                <input
                  type="number"
                  className="field"
                  min={10}
                  max={50000}
                  value={editLimit}
                  onChange={(e) => setEditLimit(e.target.value)}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-border pt-3">
              <button type="button" className="btn-secondary" onClick={() => setEditingSchool(null)}>
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={editSaving}>
                {editSaving ? "Saving…" : "Save changes"}
              </button>
            </div>
          </form>
        </div>
        </OverlayPortal>
      )}
    </>
  );
}
