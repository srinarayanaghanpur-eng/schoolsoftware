import { NextResponse } from "next/server";
import { authorizePortalRequest, getPortalLinkedStudents } from "@/lib/portalHelpers";

export async function GET(req: Request) {
  const access = await authorizePortalRequest(req);
  if (!access.ok) {
    return NextResponse.json(
      { ok: false, error: access.status === 401 ? "Authentication required" : "Portal access denied" },
      { status: access.status }
    );
  }

  const children = await getPortalLinkedStudents(access.token);
  return NextResponse.json({ ok: true, children });
}
