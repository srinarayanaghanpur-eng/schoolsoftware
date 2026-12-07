import React from "react";
import { AdminShell } from "@/features/admin/shell";
import { TransportFleetScreen } from "@/features/admin/screens";

export default function AdminTransportRoute() {
  return (
    <AdminShell>
      <TransportFleetScreen />
    </AdminShell>
  );
}
