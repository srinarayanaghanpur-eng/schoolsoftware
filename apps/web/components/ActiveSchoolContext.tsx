"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { SCHOOL_CONTACT } from "@sri-narayana/shared";
import { adminApiRequest } from "@/lib/adminApiClient";
import { useAdminSession } from "@/components/AdminSessionContext";

export type SchoolProfile = {
  id: string;
  name: string;
  code: string;
  board?: string;
  mode?: string;
  plan?: string;
  studentLimit?: number;
  status: string;
  phone?: string;
  email?: string;
  address?: string;
};

type ActiveSchoolContextValue = {
  schools: SchoolProfile[];
  activeSchoolId: string;
  activeSchool: SchoolProfile | null;
  loading: boolean;
  setActiveSchoolId: (id: string) => void;
  refreshSchools: () => Promise<void>;
  schoolDisplay: {
    name: string;
    address: string;
    phone: string;
  };
};

const STORAGE_KEY = "narayanaos.activeSchoolId";
const ActiveSchoolContext = createContext<ActiveSchoolContextValue | null>(null);

export function ActiveSchoolProvider({ children }: { children: ReactNode }) {
  const { loading: sessionLoading, role, hasPermission } = useAdminSession();
  const canReadSchools = !sessionLoading && Boolean(role) && (hasPermission("schools.view") || hasPermission("settings.view"));

  const [schools, setSchools] = useState<SchoolProfile[]>([]);
  const [activeSchoolId, setActiveSchoolIdState] = useState<string>("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) || "";
      if (saved) setActiveSchoolIdState(saved);
    } catch {
      // Ignore storage access errors in SSR/restricted contexts
    }
  }, []);

  const refreshSchools = useCallback(async () => {
    if (!canReadSchools) return;
    setLoading(true);
    try {
      const res = await adminApiRequest<{ ok?: boolean; schools?: SchoolProfile[] }>(
        "/api/admin/schools",
        undefined,
        { fresh: true }
      );
      const list = Array.isArray(res.schools) ? res.schools : [];
      setSchools(list);
      setActiveSchoolIdState((prev) => {
        if (prev && list.some((s) => s.id === prev)) return prev;
        const firstActive = list.find((s) => s.status !== "suspended") ?? list[0];
        return firstActive?.id ?? "";
      });
    } catch {
      // Single-school mode or module disabled: keep default SCHOOL_CONTACT fallback
    } finally {
      setLoading(false);
    }
  }, [canReadSchools]);

  useEffect(() => {
    void refreshSchools();
    const onUpdated = () => void refreshSchools();
    window.addEventListener("snhs-schools-updated", onUpdated);
    window.addEventListener("snhs-force-sync", onUpdated);
    return () => {
      window.removeEventListener("snhs-schools-updated", onUpdated);
      window.removeEventListener("snhs-force-sync", onUpdated);
    };
  }, [refreshSchools]);

  const setActiveSchoolId = useCallback((id: string) => {
    setActiveSchoolIdState(id);
    try {
      if (id) localStorage.setItem(STORAGE_KEY, id);
      else localStorage.removeItem(STORAGE_KEY);
      window.dispatchEvent(new CustomEvent("snhs-active-school-changed", { detail: { schoolId: id } }));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const activeSchool = useMemo(
    () => schools.find((s) => s.id === activeSchoolId) ?? schools.find((s) => s.status !== "suspended") ?? schools[0] ?? null,
    [activeSchoolId, schools]
  );

  const schoolDisplay = useMemo(
    () => ({
      name: activeSchool?.name?.trim() || SCHOOL_CONTACT.name,
      address: activeSchool?.address?.trim() || SCHOOL_CONTACT.address,
      phone: activeSchool?.phone?.trim() || SCHOOL_CONTACT.phone
    }),
    [activeSchool]
  );

  const value = useMemo<ActiveSchoolContextValue>(
    () => ({
      schools,
      activeSchoolId: activeSchool?.id ?? "",
      activeSchool,
      loading,
      setActiveSchoolId,
      refreshSchools,
      schoolDisplay
    }),
    [schools, activeSchool, loading, setActiveSchoolId, refreshSchools, schoolDisplay]
  );

  return <ActiveSchoolContext.Provider value={value}>{children}</ActiveSchoolContext.Provider>;
}

export function useOptionalActiveSchool() {
  const ctx = useContext(ActiveSchoolContext);
  if (ctx) return ctx;
  return {
    schools: [] as SchoolProfile[],
    activeSchoolId: "",
    activeSchool: null,
    loading: false,
    setActiveSchoolId: () => undefined,
    refreshSchools: async () => undefined,
    schoolDisplay: {
      name: SCHOOL_CONTACT.name,
      address: SCHOOL_CONTACT.address,
      phone: SCHOOL_CONTACT.phone
    }
  };
}
