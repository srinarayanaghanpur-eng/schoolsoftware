"use client";

import { ALL, isValidRole, type UserRole } from "@sri-narayana/shared";
import { useAuth } from "@/components/AuthProvider";
import { consumeLogoutRedirect } from "@/lib/authStorage";
import { BACK_OFFICE_ROLES, rolesForPath } from "@/lib/routeAccess";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef } from "react";
import AppLoader from "./AppLoader";
import { AutoLogoutProvider } from "./auth/AutoLogoutProvider";

export function AuthGate({
  role,
  roles,
  children
}: {
  role?: UserRole;
  roles?: readonly UserRole[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  // Explicit role/roles props win; otherwise fall back to the central route
  // table so a layout can simply render <AuthGate> and get per-path rules.
  const allowedRoles = useMemo(() => {
    if (roles) return roles;
    if (role) return [role];
    return rolesForPath(pathname) ?? [];
  }, [role, roles, pathname]);
  const router = useRouter();
  const { status, role: actualRole, permissions } = useAuth();
  const redirectRef = useRef<string | null>(null);

  const hasDynamicBackOfficeGrant = useMemo(() => {
    if (role || roles) return false;
    if (!actualRole || !BACK_OFFICE_ROLES.includes(actualRole)) return false;
    if (!pathname.startsWith("/admin")) return false;
    if (pathname.startsWith("/admin/schools") || pathname.startsWith("/admin/settings/academic-years") || pathname.startsWith("/admin/settings/activity-logs")) {
      return false;
    }
    return Boolean(permissions && (permissions.includes(ALL) || permissions.some((p) => p.endsWith(".view"))));
  }, [actualRole, pathname, permissions, role, roles]);

  const roleAllowed = useMemo(() => {
    if (allowedRoles.length === 0) return true;
    if (!isValidRole(actualRole)) return false;
    return allowedRoles.includes(actualRole) || hasDynamicBackOfficeGrant;
  }, [actualRole, allowedRoles, hasDynamicBackOfficeGrant]);

  useEffect(() => {
    redirectRef.current = null;
  }, [pathname]);

  useEffect(() => {
    if (status === "checking") return;

    const redirectOnce = (href: string) => {
      if (redirectRef.current === href) return;
      redirectRef.current = href;
      router.replace(href);
    };

    if (status === "unauthenticated") {
      redirectOnce(consumeLogoutRedirect() ? "/login?loggedOut=1" : "/login");
      return;
    }

    if (status === "error") {
      redirectOnce("/login?reason=auth-error");
      return;
    }

    if (!roleAllowed) {
      redirectOnce(actualRole === "driver" ? "/use-mobile-app?role=driver" : "/unauthorized");
    }
  }, [actualRole, roleAllowed, router, status]);

  if (
    status === "checking" ||
    status === "unauthenticated" ||
    status === "error" ||
    !roleAllowed
  ) {
    return <AppLoader message="Checking your session…" />;
  }

  return <AutoLogoutProvider>{children}</AutoLogoutProvider>;
}
