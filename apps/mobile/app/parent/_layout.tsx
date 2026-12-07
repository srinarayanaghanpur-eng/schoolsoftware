/**
 * Parent group layout — scopes the shared child selection to every screen
 * in this group. (The visual chrome lives in features/parent/shell.tsx,
 * which each screen wraps itself in.)
 */
import React from "react";
import { ThemedStack } from "@/lib/ThemedStack";
import { SelectedChildProvider } from "@/features/parent/SelectedChild";
import { WorkspaceGuard } from "@/lib/WorkspaceGuard";
import type { Role } from "@sri-narayana/shared";

const ALLOWED: Role[] = ["parent"];

export default function ParentLayout() {
  return (
    <WorkspaceGuard allowed={ALLOWED}>
      <SelectedChildProvider>
        <ThemedStack animation="fade" />
      </SelectedChildProvider>
    </WorkspaceGuard>
  );
}
