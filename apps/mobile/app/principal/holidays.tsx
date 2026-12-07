import React from "react";
import { PrincipalShell } from "@/features/admin/shell";
import { HolidaysScreen } from "@/features/admin/screens";

export default function PrincipalHolidaysRoute() {
  return (
    <PrincipalShell>
      <HolidaysScreen />
    </PrincipalShell>
  );
}
