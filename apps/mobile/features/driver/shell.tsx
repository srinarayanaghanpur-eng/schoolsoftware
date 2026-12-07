import React from "react";
import { View } from "react-native";
import { usePathname } from "expo-router";
import { AppHeader, AppShell, type ShellTab } from "@/design-system/shell";
import { Card, DSText, Icon } from "@/design-system/components";
import { space } from "@/design-system/tokens";
import { useTheme } from "@/lib/Theme";
import { useMobilePortalConfig } from "@/lib/usePortalConfig";

const TABS: ShellTab[] = [
  { href: "/driver", match: ["/driver", "/driver/index"], icon: "home", label: "Home" },
  { href: "/driver/route", match: ["/driver/route"], icon: "route", label: "Route" },
  { href: "/driver/logs", match: ["/driver/logs"], icon: "receipt-long", label: "Logs" },
  { href: "/driver/profile", match: ["/driver/profile"], icon: "person", label: "Profile" }
];

export function DriverShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { t } = useTheme();
  const cfg = useMobilePortalConfig();

  const enabled = cfg.portals.driverPortal && cfg.modules.transport !== false;
  const visibleTabs = enabled ? TABS : TABS.filter((tab) => tab.href === "/driver/profile");
  const allowProfile = pathname.startsWith("/driver/profile");

  return (
    <AppShell tabs={visibleTabs} header={<AppHeader subtitle="Driver" />}>
      {!enabled && !allowProfile ? (
        <View style={{ flex: 1, justifyContent: "center", padding: space.lg }}>
          <Card style={{ padding: space.lg, gap: 10, alignItems: "center" }}>
            <Icon name="block" size={32} tint={t.bad} />
            <DSText variant="bodyMedium" style={{ fontWeight: "800", textAlign: "center" }}>
              Driver Tracking Disabled
            </DSText>
            <DSText variant="caption" style={{ textAlign: "center" }}>
              The driver transport portal has been turned off by the school administration.
            </DSText>
          </Card>
        </View>
      ) : (
        children
      )}
    </AppShell>
  );
}
