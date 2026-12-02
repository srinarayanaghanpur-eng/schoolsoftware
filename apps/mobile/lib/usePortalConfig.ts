import { useEffect, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { auth } from "./firebase";
import { API_BASE_URL, API_REQUESTS_AVAILABLE, apiFetch, readJson } from "./api";

export type MobilePortalConfig = {
  portals: {
    parentPortal: boolean;
    teacherPortal: boolean;
    driverPortal: boolean;
  };
  parentTabs: {
    attendance: boolean;
    homework: boolean;
    fees: boolean;
    exams: boolean;
    onlineExams: boolean;
    notices: boolean;
    calendar: boolean;
    gallery: boolean;
    ptm: boolean;
    transport: boolean;
    downloads: boolean;
    contact: boolean;
  };
  teacherTabs: {
    homework: boolean;
    assignments: boolean;
    attendance: boolean;
    lessonPlans: boolean;
    salary: boolean;
  };
  modules: {
    transport: boolean;
    [key: string]: boolean;
  };
};

export const DEFAULT_MOBILE_PORTAL_CONFIG: MobilePortalConfig = {
  portals: { parentPortal: true, teacherPortal: true, driverPortal: true },
  parentTabs: {
    attendance: true,
    homework: true,
    fees: true,
    exams: true,
    onlineExams: true,
    notices: true,
    calendar: true,
    gallery: true,
    ptm: true,
    transport: true,
    downloads: true,
    contact: true
  },
  teacherTabs: {
    homework: true,
    assignments: true,
    attendance: true,
    lessonPlans: true,
    salary: true
  },
  modules: { transport: true }
};

let cachedConfig: MobilePortalConfig | null = null;
let cachedAt = 0;
const TTL_MS = 120_000;

export function useMobilePortalConfig(): MobilePortalConfig {
  const [config, setConfig] = useState<MobilePortalConfig>(cachedConfig ?? DEFAULT_MOBILE_PORTAL_CONFIG);

  useEffect(() => {
    if (!API_REQUESTS_AVAILABLE) return;
    if (cachedConfig && Date.now() - cachedAt < TTL_MS) {
      setConfig(cachedConfig);
      return;
    }

    let cancelled = false;
    const fetchForUser = (user: User | null) => {
      if (!user || cancelled) return;
      void user
        .getIdToken()
        .then((token) =>
          apiFetch(`${API_BASE_URL}/api/settings/portals`, {
            headers: { Authorization: `Bearer ${token}` }
          })
        )
        .then((res) => (res.ok ? readJson<{ ok?: boolean; config?: MobilePortalConfig }>(res) : null))
        .then((data) => {
          if (cancelled || !data?.config) return;
          const merged: MobilePortalConfig = {
            portals: { ...DEFAULT_MOBILE_PORTAL_CONFIG.portals, ...data.config.portals },
            parentTabs: { ...DEFAULT_MOBILE_PORTAL_CONFIG.parentTabs, ...data.config.parentTabs },
            teacherTabs: { ...DEFAULT_MOBILE_PORTAL_CONFIG.teacherTabs, ...data.config.teacherTabs },
            modules: { ...DEFAULT_MOBILE_PORTAL_CONFIG.modules, ...data.config.modules }
          };
          cachedConfig = merged;
          cachedAt = Date.now();
          setConfig(merged);
        })
        .catch(() => undefined);
    };

    if (auth.currentUser) {
      fetchForUser(auth.currentUser);
      return () => {
        cancelled = true;
      };
    }

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        fetchForUser(user);
        unsubscribe();
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  return config;
}
