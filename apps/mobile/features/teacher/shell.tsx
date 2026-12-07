/**
 * TeacherShell — teacher workspace chrome: shared app header + tab bar.
 * Screens own their content only; top insets belong to the header, so
 * screen containers must not add their own paddingTop.
 */
import React from "react";
import { View } from "react-native";
import { usePathname } from "expo-router";
import { AppHeader, AppShell, type ShellTab } from "@/design-system/shell";
import { Card, DSText, Icon } from "@/design-system/components";
import { space } from "@/design-system/tokens";
import { useTheme } from "@/lib/Theme";
import { useMobilePortalConfig } from "@/lib/usePortalConfig";

const TABS: ShellTab[] = [
  { href: "/teacher", match: ["/teacher", "/teacher/index"], icon: "home", label: "Home" },
  { href: "/teacher/attendance", match: ["/teacher/attendance", "/teacher/face"], icon: "how-to-reg", label: "Attend." },
  { href: "/teacher/academics", match: ["/teacher/academics"], icon: "school", label: "Academics" },
  { href: "/teacher/inbox", match: ["/teacher/inbox"], icon: "mail-outline", label: "Inbox" },
  { href: "/teacher/profile", match: ["/teacher/profile"], icon: "person", label: "Profile" }
];

export function TeacherShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { t } = useTheme();
  const cfg = useMobilePortalConfig();

  const visibleTabs = TABS.filter((tab) => {
    if (!cfg.portals.teacherPortal) return tab.href === "/teacher/profile";
    if (tab.href === "/teacher/attendance") return cfg.teacherTabs.attendance;
    if (tab.href === "/teacher/academics") return cfg.teacherTabs.homework || cfg.teacherTabs.assignments;
    return true;
  });

  const routeDisabled =
    !cfg.portals.teacherPortal ||
    (pathname.startsWith("/teacher/attendance") && !cfg.teacherTabs.attendance) ||
    (pathname.startsWith("/teacher/homework") && !cfg.teacherTabs.homework) ||
    (pathname.startsWith("/teacher/academics") && !cfg.teacherTabs.homework && !cfg.teacherTabs.assignments) ||
    (pathname.startsWith("/teacher/salary") && !cfg.teacherTabs.salary) ||
    (pathname.startsWith("/teacher/exams") && cfg.modules.exams === false);

  const allowProfile = pathname.startsWith("/teacher/profile");

  return (
    <AppShell tabs={visibleTabs} header={<AppHeader subtitle="Teacher" />}>
      {routeDisabled && !allowProfile ? (
        <View style={{ flex: 1, justifyContent: "center", padding: space.lg }}>
          <Card style={{ padding: space.lg, gap: 10, alignItems: "center" }}>
            <Icon name="block" size={32} tint={t.bad} />
            <DSText variant="bodyMedium" style={{ fontWeight: "800", textAlign: "center" }}>
              Feature Disabled
            </DSText>
            <DSText variant="caption" style={{ textAlign: "center" }}>
              This teacher portal feature has been turned off by the school administration.
            </DSText>
          </Card>
        </View>
      ) : (
        children
      )}
    </AppShell>
  );
}
