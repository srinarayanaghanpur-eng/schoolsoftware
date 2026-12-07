import React from "react";
import { PrincipalShell } from "@/features/admin/shell";
import { TransportFleetScreen } from "@/features/admin/screens";

export default function PrincipalTransportRoute() {
  return (
    <PrincipalShell>
      <TransportFleetScreen />
    </PrincipalShell>
  );
}
