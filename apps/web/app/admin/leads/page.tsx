"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, Calendar, Phone, Plus, Send, UserPlus } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import OverlayPortal from "@/components/OverlayPortal";
import { usePopup } from "@/components/CenterPopup";
import { useAdminSession } from "@/components/AdminSessionContext";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";
import { CLASS_SELECTOR_CLASSES } from "@/lib/studentClasses";
import { localIsoDate } from "@/lib/utils/localDate";

type LeadStage = "enquiry" | "visit_scheduled" | "applied" | "admitted" | "lost";

type Lead = {
  id: string;
  studentName: string;
  parentName?: string;
  phone: string;
  applyingClass: string;
  source?: string;
  stage: LeadStage;
  followUpDate?: string;
  notes?: string;
};

const COLUMNS: Array<{ id: LeadStage; label: string; accent: string }> = [
  { id: "enquiry", label: "New Enquiry", accent: "border-t-sky-500" },
  { id: "visit_scheduled", label: "Campus Visit", accent: "border-t-amber-500" },
  { id: "applied", label: "Form Submitted", accent: "border-t-indigo-500" },
  { id: "admitted", label: "Admitted", accent: "border-t-emerald-500" },
  { id: "lost", label: "Closed / Lost", accent: "border-t-stone-400" }
];

export default function AdmissionLeadsKanbanPage() {
  const { hasPermission } = useAdminSession();
  const popup = usePopup();

  const canView = hasPermission("students.view");
  const canCreate = hasPermission("students.create");
  const canEdit = hasPermission("students.edit");

  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    studentName: "",
    parentName: "",
    phone: "",
    applyingClass: CLASS_SELECTOR_CLASSES[0]?.id ?? "1",
    source: "Walk-in",
    followUpDate: localIsoDate(),
    notes: ""
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApiRequest<{ leads: Lead[] }>("/api/admin/leads", undefined, { fresh: true });
      setLeads(res.leads ?? []);
    } catch {
      setLeads([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const submitLead = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await adminApiRequest("/api/admin/leads", {
        method: "POST",
        body: JSON.stringify(form)
      });
      setShowModal(false);
      setForm({
        studentName: "",
        parentName: "",
        phone: "",
        applyingClass: CLASS_SELECTOR_CLASSES[0]?.id ?? "1",
        source: "Walk-in",
        followUpDate: localIsoDate(),
        notes: ""
      });
      popup.success("Enquiry Added");
      await load();
    } catch (err) {
      popup.error("Failed to save enquiry", err instanceof AdminApiError ? err.message : "Try again.");
    } finally {
      setSaving(false);
    }
  };

  const moveStage = async (lead: Lead, nextStage: LeadStage) => {
    if (!canEdit || lead.stage === nextStage) return;
    setLeads((prev) => prev.map((l) => (l.id === lead.id ? { ...l, stage: nextStage } : l)));
    try {
      await adminApiRequest("/api/admin/leads", {
        method: "PATCH",
        body: JSON.stringify({ id: lead.id, stage: nextStage })
      });
    } catch {
      await load();
    }
  };

  const sendOpenWaFollowUp = async (lead: Lead) => {
    setSendingId(lead.id);
    try {
      const res = await adminApiRequest<{ sentCount: number }>("/api/admin/openwa/send", {
        method: "POST",
        body: JSON.stringify({
          message: `Dear ${lead.parentName || "Parent"}, thank you for enquiring about admission for ${lead.studentName} (Class ${lead.applyingClass}) at Sri Narayana High School. Visit us or call 6300038389 to complete enrollment.`,
          recipients: [
            {
              name: lead.studentName,
              parentName: lead.parentName || "Parent",
              className: lead.applyingClass,
              phone: lead.phone
            }
          ]
        })
      });
      popup.success("Follow-up Sent", `Delivered: ${res.sentCount ?? 0}`);
    } catch (err) {
      popup.error("OpenWA Send Failed", err instanceof AdminApiError ? err.message : "Check OpenWA gateway.");
    } finally {
      setSendingId(null);
    }
  };

  if (!canView) {
    return (
      <section className="p-7">
        <div className="card p-5 font-semibold text-rose-600">Access denied.</div>
      </section>
    );
  }

  return (
    <>
      <PageHeader
        title="Admission Leads CRM"
        description="Track prospective admissions from initial enquiry through campus visit and enrollment."
        action={
          canCreate && (
            <button
              type="button"
              onClick={() => setShowModal(true)}
              className="btn-primary inline-flex items-center gap-1.5 text-xs"
            >
              <Plus size={14} /> New Enquiry
            </button>
          )
        }
      />

      <section className="p-4 md:p-6">
        {loading ? (
          <div className="card p-10 text-center text-sm text-muted-foreground">Loading admission pipeline…</div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
            {COLUMNS.map((col, colIndex) => {
              const items = leads.filter((l) => l.stage === col.id);
              const nextCol = COLUMNS[colIndex + 1];
              return (
                <div key={col.id} className={`card flex flex-col border-t-4 ${col.accent} p-3`}>
                  <div className="mb-3 flex items-center justify-between px-1">
                    <h2 className="text-xs font-extrabold uppercase tracking-wider text-foreground">{col.label}</h2>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-bold text-muted-foreground">
                      {items.length}
                    </span>
                  </div>

                  <div className="flex-1 space-y-2.5">
                    {items.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                        No leads
                      </p>
                    ) : (
                      items.map((lead) => (
                        <div key={lead.id} className="rounded-xl border border-border bg-background/70 p-3 shadow-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-extrabold text-foreground">{lead.studentName}</p>
                              <p className="text-xs text-muted-foreground">
                                Class {lead.applyingClass} · {lead.source || "Walk-in"}
                              </p>
                            </div>
                          </div>

                          <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                            {lead.parentName && <p>Parent: {lead.parentName}</p>}
                            <p className="flex items-center gap-1 font-medium text-foreground">
                              <Phone size={11} /> {lead.phone}
                            </p>
                            {lead.followUpDate && (
                              <p className="flex items-center gap-1">
                                <Calendar size={11} /> Follow-up: {lead.followUpDate}
                              </p>
                            )}
                            {lead.notes && <p className="line-clamp-2 italic">{lead.notes}</p>}
                          </div>

                          <div className="mt-3 flex flex-wrap items-center justify-between gap-1.5 border-t border-border/60 pt-2">
                            <button
                              type="button"
                              disabled={sendingId === lead.id}
                              onClick={() => void sendOpenWaFollowUp(lead)}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-600/10 px-2 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-600/20 dark:text-emerald-400"
                            >
                              <Send size={11} /> {sendingId === lead.id ? "…" : "OpenWA"}
                            </button>

                            {lead.stage === "applied" || lead.stage === "admitted" ? (
                              <Link
                                href={`/admin/students/${encodeURIComponent(lead.applyingClass)}`}
                                className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-1 text-[11px] font-bold text-primary hover:bg-primary/20"
                              >
                                <UserPlus size={11} /> Enroll
                              </Link>
                            ) : null}

                            {canEdit && nextCol && lead.stage !== "lost" && (
                              <button
                                type="button"
                                onClick={() => void moveStage(lead, nextCol.id)}
                                className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-1 text-[11px] font-bold text-foreground hover:bg-muted/80"
                                title={`Move to ${nextCol.label}`}
                              >
                                Next <ArrowRight size={11} />
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {showModal && (
        <OverlayPortal>
          <div
            className="fixed inset-0 z-[120] grid place-items-center bg-black/45 p-4 backdrop-blur-xs"
            onClick={() => setShowModal(false)}
          >
            <form
              onSubmit={submitLead}
              onClick={(e) => e.stopPropagation()}
              className="card max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto p-6 shadow-2xl"
            >
              <h3 className="text-lg font-extrabold text-foreground">New Admission Enquiry</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold text-muted-foreground">
                  Student Name *
                  <input
                    required
                    className="field mt-1"
                    value={form.studentName}
                    onChange={(e) => setForm({ ...form, studentName: e.target.value })}
                  />
                </label>
                <label className="text-xs font-semibold text-muted-foreground">
                  Parent Name
                  <input
                    className="field mt-1"
                    value={form.parentName}
                    onChange={(e) => setForm({ ...form, parentName: e.target.value })}
                  />
                </label>
                <label className="text-xs font-semibold text-muted-foreground">
                  Mobile Number *
                  <input
                    required
                    className="field mt-1"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  />
                </label>
                <label className="text-xs font-semibold text-muted-foreground">
                  Applying For Class *
                  <select
                    className="field mt-1"
                    value={form.applyingClass}
                    onChange={(e) => setForm({ ...form, applyingClass: e.target.value })}
                  >
                    {CLASS_SELECTOR_CLASSES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-semibold text-muted-foreground">
                  Lead Source
                  <select
                    className="field mt-1"
                    value={form.source}
                    onChange={(e) => setForm({ ...form, source: e.target.value })}
                  >
                    <option value="Walk-in">Walk-in</option>
                    <option value="Phone Call">Phone Call</option>
                    <option value="Referral">Parent Referral</option>
                    <option value="Website / WhatsApp">Website / WhatsApp</option>
                  </select>
                </label>
                <label className="text-xs font-semibold text-muted-foreground">
                  Follow-Up Date
                  <input
                    type="date"
                    className="field mt-1"
                    value={form.followUpDate}
                    onChange={(e) => setForm({ ...form, followUpDate: e.target.value })}
                  />
                </label>
              </div>
              <label className="block text-xs font-semibold text-muted-foreground">
                Counselor Notes
                <textarea
                  rows={2}
                  className="field mt-1"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                />
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="btn-secondary text-xs">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="btn-primary text-xs">
                  {saving ? "Saving…" : "Create Lead"}
                </button>
              </div>
            </form>
          </div>
        </OverlayPortal>
      )}
    </>
  );
}
