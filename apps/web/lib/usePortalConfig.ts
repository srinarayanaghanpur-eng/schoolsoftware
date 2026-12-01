"use client";

import { useCallback, useEffect, useState } from "react";
import { adminApiRequest } from "@/lib/adminApiClient";
import { DEFAULT_PORTAL_CONFIG, normalizePortalConfig, type PortalConfig } from "@/lib/portalConfig";

export const PORTALS_UPDATED_EVENT = "snhs-portals-updated";

export function usePortalConfig(enabled = true) {
  const [config, setConfig] = useState<PortalConfig>(DEFAULT_PORTAL_CONFIG);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async (fresh = false) => {
    if (!enabled) return;
    try {
      const res = await adminApiRequest<{ ok: boolean; config: PortalConfig }>(
        "/api/settings/portals",
        undefined,
        fresh ? { fresh: true } : undefined
      );
      if (res?.config) {
        setConfig(normalizePortalConfig(res.config));
      }
    } catch {
      // Keep default-enabled config if settings cannot be fetched (e.g. offline/unauthenticated).
    } finally {
      setLoaded(true);
    }
  }, [enabled]);

  useEffect(() => {
    void load(false);
    const onUpdate = () => void load(true);
    window.addEventListener(PORTALS_UPDATED_EVENT, onUpdate);
    return () => window.removeEventListener(PORTALS_UPDATED_EVENT, onUpdate);
  }, [load]);

  return { config, loaded };
}
