"use client";

import { useEffect, useState } from "react";
import { Eye, Loader2, Sparkles } from "lucide-react";
import { useAdminSession } from "@/components/AdminSessionContext";
import { usePopup } from "@/components/CenterPopup";
import { openWorkflowBannerPopup } from "@/components/ErpWorkflowBannerModal";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";

export function WorkflowBannerSettingsCard() {
  const { role } = useAdminSession();
  const popup = usePopup();
  const canToggle = role === "super_admin" || role === "settings_manager";

  const [enabled, setEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await adminApiRequest<{ ok: boolean; enabled: boolean }>("/api/admin/workflow-banner");
        if (!cancelled) setEnabled(res.enabled !== false);
      } catch {
        // Fallback silently.
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleToggle = async (next: boolean) => {
    if (!canToggle || saving) return;
    setSaving(true);
    try {
      const res = await adminApiRequest<{ ok: boolean; enabled: boolean }>("/api/admin/workflow-banner", {
        method: "PUT",
        body: JSON.stringify({ enabled: next })
      });
      setEnabled(res.enabled);
      popup.success(
        res.enabled ? "Workflow Banner Enabled" : "Workflow Banner Turned Off",
        res.enabled
          ? "Staff & admins will see the ERP workflow showcase popup once after sign-in on Web & Desktop."
          : "The after-login ERP workflow popup is now completely turned off across Web & Desktop."
      );
    } catch (err) {
      popup.error("Update Failed", err instanceof AdminApiError ? err.message : "Unable to update workflow banner setting.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
            <Sparkles size={20} />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-extrabold text-foreground">After-Login ERP Workflow Banner</h3>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                  enabled
                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                {enabled ? "Active" : "Disabled"}
              </span>
            </div>
            <p className="mt-1 text-xs font-medium leading-relaxed text-muted-foreground">
              Built-in 5-slide ERP workflow tour popup shown after login on Web &amp; Desktop only. Settings Manager and Super Admin can turn it completely on or off.
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openWorkflowBannerPopup()}
            className="btn-secondary !py-2 text-xs"
          >
            <Eye size={14} /> Preview Popup
          </button>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2 text-xs font-extrabold text-foreground">
            {loading || saving ? (
              <Loader2 size={14} className="animate-spin text-primary" />
            ) : (
              <input
                type="checkbox"
                checked={enabled}
                disabled={!canToggle || saving}
                onChange={(e) => void handleToggle(e.target.checked)}
                className="h-4 w-4 accent-primary"
              />
            )}
            <span>{enabled ? "Enabled" : "Off"}</span>
          </label>
        </div>
      </div>

      {!canToggle && (
        <p className="mt-3 text-[11px] font-semibold text-muted-foreground">
          Only Settings Manager or Super Admin can change this toggle.
        </p>
      )}
    </div>
  );
}
