/**
 * ParentShell — parent workspace chrome: shared app header + tab bar.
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
  { href: "/parent", match: ["/parent", "/parent/index"], icon: "home", label: "Home" },
  { href: "/parent/fees", match: ["/parent/fees"], icon: "receipt-long", label: "Finance" },
  { href: "/parent/attendance", match: ["/parent/attendance"], icon: "event-available", label: "Attend." },
  { href: "/parent/homework", match: ["/parent/homework"], icon: "menu-book", label: "Homework" },
  { href: "/parent/profile", match: ["/parent/profile"], icon: "person", label: "Profile" }
];

function DisabledNotice({ message }: { message: string }) {
  const { t } = useTheme();
  return (
    <View style={{ flex: 1, justifyContent: "center", padding: space.lg }}>
      <Card style={{ padding: space.lg, gap: 10, alignItems: "center" }}>
        <Icon name="block" size={32} tint={t.bad} />
        <DSText variant="bodyMedium" style={{ fontWeight: "800", textAlign: "center" }}>
          Feature Disabled
        </DSText>
        <DSText variant="caption" style={{ textAlign: "center" }}>
          {message}
        </DSText>
      </Card>
    </View>
  );
}

export function ParentShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const cfg = useMobilePortalConfig();

  const visibleTabs = TABS.filter((tab) => {
    if (!cfg.portals.parentPortal) return tab.href === "/parent/profile";
    if (tab.href === "/parent/fees") return cfg.parentTabs.fees;
    if (tab.href === "/parent/attendance") return cfg.parentTabs.attendance;
    if (tab.href === "/parent/homework") return cfg.parentTabs.homework;
    return true;
  });

  const routeDisabled =
    !cfg.portals.parentPortal ||
    (pathname.startsWith("/parent/fees") && !cfg.parentTabs.fees) ||
    (pathname.startsWith("/parent/attendance") && !cfg.parentTabs.attendance) ||
    (pathname.startsWith("/parent/homework") && !cfg.parentTabs.homework) ||
    (pathname.startsWith("/parent/hall-ticket") && !cfg.parentTabs.exams) ||
    (pathname.startsWith("/parent/exams") && !cfg.parentTabs.exams) ||
    (pathname.startsWith("/parent/online-exams") && (!cfg.parentTabs.onlineExams || !cfg.modules.onlineExams)) ||
    (pathname.startsWith("/parent/calendar") && !cfg.parentTabs.calendar) ||
    (pathname.startsWith("/parent/transport") && (!cfg.parentTabs.transport || !cfg.modules.transport)) ||
    (pathname.startsWith("/parent/messages") && !cfg.parentTabs.contact);

  const allowProfile = pathname.startsWith("/parent/profile");

  return (
    <AppShell tabs={visibleTabs} header={<AppHeader subtitle="Parent portal" />}>
      {routeDisabled && !allowProfile ? (
        <DisabledNotice message="This portal feature has been turned off by the school administration." />
      ) : (
        children
      )}
    </AppShell>
  );
}
