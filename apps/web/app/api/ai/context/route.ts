import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/apiUtils";
import { AI_PERMISSIONS } from "@/lib/ai/aiPermissions";
import { buildLiveErpContext } from "@/lib/ai/liveContext";
import { getSchoolId } from "@/lib/schoolScope";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const token = await requirePermission(req, AI_PERMISSIONS.CHAT);
    if (!token) return NextResponse.json({ ok: false, error: "Access denied" }, { status: 403 });

    const { searchParams } = new URL(req.url);
    const schoolId = getSchoolId(token);
    const academicYearId = searchParams.get("academicYearId") || undefined;
    const refresh = searchParams.get("refresh") === "1";

    const context = await buildLiveErpContext({ schoolId, academicYearId, refresh });
    return NextResponse.json({ ok: true, data: context });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load context";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
