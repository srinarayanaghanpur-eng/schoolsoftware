import React from "react";
import { AdminShell } from "@/features/admin/shell";
import { HolidaysScreen } from "@/features/admin/screens";

export default function AdminHolidaysRoute() {
  return (
    <AdminShell>
      <HolidaysScreen />
    </AdminShell>
  );
}
