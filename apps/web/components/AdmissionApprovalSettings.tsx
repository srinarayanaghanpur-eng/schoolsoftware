"use client";

import { useAdminSession } from "@/components/AdminSessionContext";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";
import { ShieldCheck, Save } from "lucide-react";
import { useEffect, useState } from "react";

export function AdmissionApprovalSettings() {
  const { hasPermission } = useAdminSession();
  const canView = hasPermission("settings.view");
  const canEdit = hasPermission("settings.edit");
  const [requireApproval, setRequireApproval] = useState(true);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!canView) return;
    adminApiRequest<{ ok: boolean; requireApproval: boolean }>("/api/admin/settings/admissions")
      .then((res) => {
        if (typeof res.requireApproval === "boolean") setRequireApproval(res.requireApproval);
      })
      .catch(() => setMessage("Could not load admission settings."));
  }, [canView]);

  if (!canView) return null;

  const save = async () => {
    if (!canEdit) return;
    setLoading(true);
    setMessage(null);
    try {
      await adminApiRequest<{ ok: boolean; requireApproval: boolean }>("/api/admin/settings/admissions", {
        method: "PUT",
        body: JSON.stringify({ requireApproval })
      });
      setMessage("Admission approval setting saved.");
    } catch (error) {
      setMessage(error instanceof AdminApiError || error instanceof Error ? error.message : "Unable to save admission settings.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="card space-y-4 p-4 xl:col-span-2">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Admission approval</h2>
          <p className="mt-1 text-sm font-medium text-[#7d86a8]">
            When ON, every new admission is created as <strong>pending</strong> and must be approved on the Approvals page
            before it is final. When OFF, admissions are approved immediately.
          </p>
        </div>
        <ShieldCheck className="text-[#3033a1]" size={22} />
      </div>

      <label className="flex items-center gap-3 text-sm font-semibold text-[#303247]">
        <input
          type="checkbox"
          className="h-5 w-5 accent-[#3033a1]"
          checked={requireApproval}
          disabled={!canEdit}
          onChange={(event) => setRequireApproval(event.target.checked)}
        />
        Require admin approval for new admissions
      </label>

      <div className="flex items-center gap-3">
        {canEdit && (
          <button className="btn-primary" disabled={loading} onClick={save}>
            <Save size={16} />
            {loading ? "Saving..." : "Save"}
          </button>
        )}
        {message && <p className="rounded-xl bg-[#f7f8fd] px-3 py-2 text-sm font-medium text-[#7d86a8]">{message}</p>}
      </div>
    </div>
  );
}
