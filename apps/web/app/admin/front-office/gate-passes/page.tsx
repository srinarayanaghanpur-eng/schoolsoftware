"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, Printer, Send, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { DataExportBar, type ExportColumn } from "@/components/DataExportBar";
import { StudentSearchPicker, type StudentPickerOption } from "@/components/StudentSearchPicker";
import { usePopup } from "@/components/CenterPopup";
import { useAcademicYears } from "@/components/AcademicYearContext";
import { useAdminSession } from "@/components/AdminSessionContext";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";

type GatePass = {
  id: string;
  passNumber: string;
  passType: "student_early_exit" | "visitor_entry";
  studentId?: string;
  studentName: string;
  className?: string;
  guardianName: string;
  phone: string;
  reason: string;
  idProof?: string;
  status: "active" | "returned" | "checked_out";
  issuedBy?: string;
  createdAt?: string;
};

export default function GatePassKioskPage() {
  const { hasPermission } = useAdminSession();
  const { selectedYear } = useAcademicYears();
  const popup = usePopup();

  const canView = hasPermission("students.view");
  const canCreate = hasPermission("students.create");

  const [passes, setPasses] = useState<GatePass[]>([]);
  const [loading, setLoading] = useState(true);
  const [issuing, setIssuing] = useState(false);
  const [printPass, setPrintPass] = useState<GatePass | null>(null);
  const [selectedStudent, setSelectedStudent] = useState<StudentPickerOption | null>(null);
  const [form, setForm] = useState({
    passType: "student_early_exit" as GatePass["passType"],
    studentId: "",
    studentName: "",
    className: "",
    guardianName: "",
    phone: "",
    reason: "",
    idProof: ""
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminApiRequest<{ passes: GatePass[] }>("/api/admin/front-office/gate-passes", undefined, {
        fresh: true
      });
      setPasses(res.passes ?? []);
    } catch {
      setPasses([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const issuePass = async (e: FormEvent) => {
    e.preventDefault();
    if (issuing) return;
    setIssuing(true);
    try {
      const res = await adminApiRequest<{ ok: true; id: string; passNumber: string }>(
        "/api/admin/front-office/gate-passes",
        {
          method: "POST",
          body: JSON.stringify(form)
        }
      );
      const issued: GatePass = {
        id: res.id,
        passNumber: res.passNumber,
        passType: form.passType,
        studentId: form.studentId,
        studentName: form.studentName,
        className: form.className,
        guardianName: form.guardianName,
        phone: form.phone,
        reason: form.reason,
        idProof: form.idProof,
        status: "active",
        createdAt: new Date().toISOString()
      };
      setPrintPass(issued);
      setSelectedStudent(null);
      setForm({
        passType: "student_early_exit",
        studentId: "",
        studentName: "",
        className: "",
        guardianName: "",
        phone: "",
        reason: "",
        idProof: ""
      });
      popup.success("Gate Pass Issued", `Pass #${res.passNumber}`);
      await load();
    } catch (err) {
      popup.error("Could not issue pass", err instanceof AdminApiError ? err.message : "Try again.");
    } finally {
      setIssuing(false);
    }
  };

  const markStatus = async (pass: GatePass, status: GatePass["status"]) => {
    try {
      await adminApiRequest("/api/admin/front-office/gate-passes", {
        method: "PATCH",
        body: JSON.stringify({ id: pass.id, status })
      });
      await load();
    } catch (err) {
      popup.error("Update failed", err instanceof AdminApiError ? err.message : "Try again.");
    }
  };

  const notifyParent = async (pass: GatePass) => {
    try {
      const res = await adminApiRequest<{ sentCount: number }>("/api/admin/openwa/send", {
        method: "POST",
        body: JSON.stringify({
          message: `Security Alert: Gate Pass ${pass.passNumber} issued for ${pass.studentName}${pass.className ? ` (Class ${pass.className})` : ""} with ${pass.guardianName}. Reason: ${pass.reason}. - Sri Narayana High School`,
          recipients: [
            {
              studentId: pass.studentId || "",
              name: pass.studentName,
              parentName: pass.guardianName,
              className: pass.className || "",
              phone: pass.phone
            }
          ]
        })
      });
      popup.success("Parent Notified", `Delivered via OpenWA: ${res.sentCount ?? 0}`);
    } catch (err) {
      popup.error("OpenWA Failed", err instanceof AdminApiError ? err.message : "Gateway unavailable.");
    }
  };

  const exportCols: ExportColumn<GatePass>[] = [
    { header: "Pass #", accessor: (r) => r.passNumber },
    { header: "Type", accessor: (r) => r.passType },
    { header: "Student / Visitor", accessor: (r) => r.studentName },
    { header: "Class", accessor: (r) => r.className || "" },
    { header: "Guardian / Escort", accessor: (r) => r.guardianName },
    { header: "Phone", accessor: (r) => r.phone },
    { header: "Reason", accessor: (r) => r.reason },
    { header: "Status", accessor: (r) => r.status }
  ];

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
        title="Gate Pass & Visitor Desk"
        description="Issue printable early-exit student passes and campus visitor slips with instant parent OpenWA alerts."
        action={<DataExportBar rows={passes} columns={exportCols} filename="gate-passes" sheetName="Gate Passes" />}
      />

      {printPass && (
        <div className="hidden print:block p-6 font-sans text-black">
          <div className="mx-auto max-w-md border-2 border-black p-5">
            <h2 className="text-center text-lg font-extrabold">SRI NARAYANA HIGH SCHOOL</h2>
            <p className="text-center text-xs font-bold uppercase tracking-wider">Campus Gate Pass · #{printPass.passNumber}</p>
            <div className="mt-4 space-y-1.5 border-t border-b border-black py-3 text-sm">
              <p>Type: <strong>{printPass.passType === "student_early_exit" ? "Student Early Exit" : "Visitor Entry"}</strong></p>
              <p>Name: <strong>{printPass.studentName}</strong> {printPass.className ? `(Class ${printPass.className})` : ""}</p>
              <p>Escort / Guardian: <strong>{printPass.guardianName}</strong></p>
              <p>Mobile: <strong>{printPass.phone}</strong></p>
              <p>Reason: <strong>{printPass.reason}</strong></p>
              <p>Issued At: <strong>{printPass.createdAt ? new Date(printPass.createdAt).toLocaleString("en-IN") : new Date().toLocaleString("en-IN")}</strong></p>
            </div>
            <div className="mt-8 flex justify-between text-xs font-bold">
              <span>Office Seal</span>
              <span>Security Guard Signature</span>
            </div>
          </div>
        </div>
      )}

      <section className="grid gap-5 p-4 md:p-6 lg:grid-cols-12 print:hidden">
        {canCreate && (
          <form onSubmit={issuePass} className="card space-y-3 p-5 lg:col-span-5">
            <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-foreground">
              <ShieldCheck size={16} className="text-primary" /> Issue New Gate Pass
            </h2>

            <div className="inline-flex rounded-xl border border-border bg-muted/40 p-1">
              <button
                type="button"
                onClick={() => setForm((f) => ({ ...f, passType: "student_early_exit" }))}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                  form.passType === "student_early_exit" ? "bg-primary text-primary-foreground" : "text-muted-foreground"
                }`}
              >
                Student Early Exit
              </button>
              <button
                type="button"
                onClick={() => setForm((f) => ({ ...f, passType: "visitor_entry", studentId: "" }))}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                  form.passType === "visitor_entry" ? "bg-primary text-primary-foreground" : "text-muted-foreground"
                }`}
              >
                Visitor Pass
              </button>
            </div>

            {form.passType === "student_early_exit" && (
              <StudentSearchPicker
                academicYearId={selectedYear?.id ?? ""}
                value={form.studentId}
                selectedStudent={selectedStudent}
                label="Select Student"
                onSelect={(stu) => {
                  setSelectedStudent(stu);
                  if (stu) {
                    setForm((f) => ({
                      ...f,
                      studentId: stu.id,
                      studentName: stu.studentName,
                      className: stu.class || "",
                      guardianName: stu.fatherName || f.guardianName,
                      phone: stu.fatherPhone || stu.phone || f.phone
                    }));
                  }
                }}
              />
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-muted-foreground">
                {form.passType === "student_early_exit" ? "Student Name *" : "Visitor Name *"}
                <input
                  required
                  className="field mt-1"
                  value={form.studentName}
                  onChange={(e) => setForm({ ...form, studentName: e.target.value })}
                />
              </label>
              <label className="text-xs font-semibold text-muted-foreground">
                Guardian / Person Escorting *
                <input
                  required
                  className="field mt-1"
                  value={form.guardianName}
                  onChange={(e) => setForm({ ...form, guardianName: e.target.value })}
                />
              </label>
              <label className="text-xs font-semibold text-muted-foreground">
                Verified Mobile *
                <input
                  required
                  className="field mt-1"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </label>
              <label className="text-xs font-semibold text-muted-foreground">
                ID Proof / Purpose Ref
                <input
                  className="field mt-1"
                  placeholder="Aadhaar / DL / Optional"
                  value={form.idProof}
                  onChange={(e) => setForm({ ...form, idProof: e.target.value })}
                />
              </label>
            </div>

            <label className="block text-xs font-semibold text-muted-foreground">
              Reason *
              <textarea
                required
                rows={2}
                className="field mt-1"
                placeholder="Medical appointment, family emergency, parent meeting…"
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
              />
            </label>

            <button type="submit" disabled={issuing} className="btn-primary w-full text-xs">
              {issuing ? "Issuing Pass…" : "Issue Gate Pass"}
            </button>
          </form>
        )}

        <div className="card overflow-hidden lg:col-span-7">
          <div className="border-b border-border px-4 py-3">
            <h2 className="text-sm font-extrabold text-foreground">Gate Pass Log ({passes.length})</h2>
          </div>
          {loading ? (
            <div className="p-8 text-center text-sm text-muted-foreground">Loading gate passes…</div>
          ) : passes.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">No gate passes issued yet.</div>
          ) : (
            <div className="divide-y divide-border/60">
              {passes.map((pass) => (
                <div key={pass.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-extrabold text-primary">{pass.passNumber}</span>
                      <span className="font-bold text-foreground">{pass.studentName}</span>
                      {pass.className && (
                        <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
                          {pass.className}
                        </span>
                      )}
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                          pass.status === "active"
                            ? "bg-amber-500/15 text-amber-700"
                            : "bg-emerald-500/15 text-emerald-700"
                        }`}
                      >
                        {pass.status.replace("_", " ")}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Escort: {pass.guardianName} ({pass.phone}) · {pass.reason}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setPrintPass(pass);
                        window.setTimeout(() => window.print(), 80);
                      }}
                      className="rounded-lg border border-border px-2.5 py-1 text-xs font-bold hover:bg-muted"
                    >
                      <Printer size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void notifyParent(pass)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600/10 px-2.5 py-1 text-xs font-bold text-emerald-700 hover:bg-emerald-600/20 dark:text-emerald-400"
                    >
                      <Send size={12} /> Alert
                    </button>
                    {pass.status === "active" && (
                      <button
                        type="button"
                        onClick={() => void markStatus(pass, "checked_out")}
                        className="inline-flex items-center gap-1 rounded-lg bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary hover:bg-primary/20"
                      >
                        <CheckCircle2 size={12} /> Close Out
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
