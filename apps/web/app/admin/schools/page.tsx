"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Building2, Plus, Power, ShieldCheck, X } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { usePopup } from "@/components/CenterPopup";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";

type SchoolRow = {
  id: string;
  name: string;
  code: string;
  mode: "day_school" | "boarding" | "hybrid";
  board?: string;
  plan?: string;
  studentLimit?: number;
  status: "active" | "suspended";
};

export default function SchoolsManagerPage() {
  const popup = usePopup();
  const [schools, setSchools] = useState<SchoolRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [mode, setMode] = useState<"day_school" | "boarding" | "hybrid">("day_school");
  const [board, setBoard] = useState("CBSE");
  const [plan, setPlan] = useState<"spark_free" | "standard" | "enterprise">("spark_free");
  const [studentLimit, setStudentLimit] = useState("1000");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await adminApiRequest<{ ok: boolean; schools: SchoolRow[] }>("/api/admin/schools");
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
          plan,
          studentLimit: Number(studentLimit || 1000)
        })
      });
      popup.success("School added", `${name.trim()} created.`);
      setShowCreate(false);
      setName("");
      setCode("");
      await load();
    } catch (err) {
      popup.error("Create failed", err instanceof AdminApiError ? err.message : "Could not add school.");
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (school: SchoolRow) => {
    const nextStatus = school.status === "active" ? "suspended" : "active";
    try {
      await adminApiRequest("/api/admin/schools", {
        method: "PATCH",
        body: JSON.stringify({ id: school.id, status: nextStatus })
      });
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
                        <p className="font-extrabold text-foreground">{school.name}</p>
                        <p className="text-xs font-mono text-muted-foreground">{school.code} · {school.board || "CBSE"}</p>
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
                        <button type="button" className="btn-secondary !py-1.5 text-xs" onClick={() => void toggleStatus(school)}>
                          <Power size={13} /> {school.status === "active" ? "Suspend" : "Activate"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
