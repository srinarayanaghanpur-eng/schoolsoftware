"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { SCHOOL_CONTACT, type BranchInfo } from "@sri-narayana/shared";
import { adminApiRequest, invalidateAdminApiCache } from "@/lib/adminApiClient";
import { useAdminSession } from "@/components/AdminSessionContext";
import { usePortalConfig } from "@/lib/usePortalConfig";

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
  branches: BranchInfo[];
  activeBranchId: string;
  activeBranch: BranchInfo | null;
  loading: boolean;
  setActiveSchoolId: (id: string) => void;
  setActiveBranchId: (id: string) => void;
  refreshSchools: () => Promise<void>;
  refreshBranches: () => Promise<void>;
  schoolDisplay: {
    name: string;
    address: string;
    phone: string;
  };
};

const STORAGE_KEY = "narayanaos.activeSchoolId";
const BRANCH_STORAGE_KEY = "narayanaos.activeBranchId";
const ActiveSchoolContext = createContext<ActiveSchoolContextValue | null>(null);

export function ActiveSchoolProvider({ children }: { children: ReactNode }) {
  const { loading: sessionLoading, role, hasPermission } = useAdminSession();
  const isAuthenticated = !sessionLoading && Boolean(role);
  const { config: portalConfig } = usePortalConfig(isAuthenticated);
  const multiSchoolEnabled = Boolean(portalConfig.modules.multiSchool);
  const canReadSchools =
    isAuthenticated &&
    multiSchoolEnabled &&
    (hasPermission("schools.view") || hasPermission("settings.view"));
  const canReadBranches =
    isAuthenticated &&
    multiSchoolEnabled &&
    (hasPermission("schools.view") || hasPermission("settings.view") || hasPermission("fees.view"));

  const [schools, setSchools] = useState<SchoolProfile[]>([]);
  const [activeSchoolId, setActiveSchoolIdState] = useState<string>("");
  const [branches, setBranches] = useState<BranchInfo[]>([]);
  const [activeBranchId, setActiveBranchIdState] = useState<string>("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) || "";
      if (saved) setActiveSchoolIdState(saved);
      const savedBranch = localStorage.getItem(BRANCH_STORAGE_KEY) || "";
      if (savedBranch) setActiveBranchIdState(savedBranch);
    } catch {
      // Ignore storage access errors in SSR/restricted contexts
    }
  }, []);

  const refreshSchools = useCallback(async () => {
    if (!canReadSchools) {
      setSchools([]);
      return;
    }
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

  const refreshBranches = useCallback(async () => {
    if (!canReadBranches) {
      setBranches([]);
      return;
    }
    try {
      const res = await adminApiRequest<{ ok?: boolean; branches?: BranchInfo[] }>(
        "/api/admin/branches",
        undefined,
        { fresh: true }
      );
      const list = Array.isArray(res.branches) ? res.branches : [];
      setBranches(list);
      setActiveBranchIdState((prev) => {
        if (!prev) return "";
        if (list.some((b) => b.id === prev && b.isActive)) return prev;
        try {
          localStorage.removeItem(BRANCH_STORAGE_KEY);
        } catch {
          // ignore
        }
        return "";
      });
    } catch {
      // Ignore branch fetch errors when branches are unavailable
    }
  }, [canReadBranches]);

  useEffect(() => {
    void refreshSchools();
    void refreshBranches();
    const onSchoolsUpdated = () => void refreshSchools();
    const onBranchesUpdated = () => void refreshBranches();
    const onForceSync = () => {
      void refreshSchools();
      void refreshBranches();
    };
    window.addEventListener("snhs-schools-updated", onSchoolsUpdated);
    window.addEventListener("snhs-branches-updated", onBranchesUpdated);
    window.addEventListener("snhs-force-sync", onForceSync);
    return () => {
      window.removeEventListener("snhs-schools-updated", onSchoolsUpdated);
      window.removeEventListener("snhs-branches-updated", onBranchesUpdated);
      window.removeEventListener("snhs-force-sync", onForceSync);
    };
  }, [refreshSchools, refreshBranches]);

  const setActiveSchoolId = useCallback((id: string) => {
    setActiveSchoolIdState(id);
    try {
      if (id) localStorage.setItem(STORAGE_KEY, id);
      else localStorage.removeItem(STORAGE_KEY);
      invalidateAdminApiCache();
      window.dispatchEvent(new CustomEvent("snhs-active-school-changed", { detail: { schoolId: id } }));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const setActiveBranchId = useCallback((id: string) => {
    setActiveBranchIdState(id);
    try {
      if (id) localStorage.setItem(BRANCH_STORAGE_KEY, id);
      else localStorage.removeItem(BRANCH_STORAGE_KEY);
      invalidateAdminApiCache();
      window.dispatchEvent(new CustomEvent("snhs-active-branch-changed", { detail: { branchId: id } }));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const activeSchool = useMemo(
    () =>
      multiSchoolEnabled
        ? schools.find((s) => s.id === activeSchoolId) ?? schools.find((s) => s.status !== "suspended") ?? schools[0] ?? null
        : null,
    [activeSchoolId, multiSchoolEnabled, schools]
  );

  const activeBranch = useMemo(
    () => (multiSchoolEnabled && activeBranchId ? branches.find((b) => b.id === activeBranchId) ?? null : null),
    [activeBranchId, branches, multiSchoolEnabled]
  );

  const schoolDisplay = useMemo(
    () => ({
      name: (multiSchoolEnabled ? activeBranch?.name?.trim() || activeSchool?.name?.trim() : "") || SCHOOL_CONTACT.name,
      address: (multiSchoolEnabled ? activeBranch?.address?.trim() || activeSchool?.address?.trim() : "") || SCHOOL_CONTACT.address,
      phone: (multiSchoolEnabled ? activeBranch?.phone?.trim() || activeSchool?.phone?.trim() : "") || SCHOOL_CONTACT.phone
    }),
    [activeBranch, activeSchool, multiSchoolEnabled]
  );

  const value = useMemo<ActiveSchoolContextValue>(
    () => ({
      schools,
      activeSchoolId: activeSchool?.id ?? "",
      activeSchool,
      branches,
      activeBranchId: activeBranch?.id ?? "",
      activeBranch,
      loading,
      setActiveSchoolId,
      setActiveBranchId,
      refreshSchools,
      refreshBranches,
      schoolDisplay
    }),
    [schools, activeSchool, branches, activeBranch, loading, setActiveSchoolId, setActiveBranchId, refreshSchools, refreshBranches, schoolDisplay]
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
    branches: [] as BranchInfo[],
    activeBranchId: "",
    activeBranch: null,
    loading: false,
    setActiveSchoolId: () => undefined,
    setActiveBranchId: () => undefined,
    refreshSchools: async () => undefined,
    refreshBranches: async () => undefined,
    schoolDisplay: {
      name: SCHOOL_CONTACT.name,
      address: SCHOOL_CONTACT.address,
      phone: SCHOOL_CONTACT.phone
    }
  };
}
