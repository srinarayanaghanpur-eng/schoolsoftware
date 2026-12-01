import type { ReactNode } from "react";
import { AuthGate } from "@/components/AuthGate";
import { PopupProvider } from "@/components/CenterPopup";
import { PortalChildProvider } from "@/components/PortalChildContext";

export default function PortalLayout({ children }: { children: ReactNode }) {
  return (
    <AuthGate roles={["parent"]}>
      <PopupProvider>
        <PortalChildProvider>{children}</PortalChildProvider>
      </PopupProvider>
    </AuthGate>
  );
}
