import { NextResponse } from "next/server";
import { requireRole } from "@/lib/apiUtils";
import { pruneExpiredActivityLogs } from "@/lib/activityLogCleanup";

export const runtime = "nodejs";

async function isAuthorizedCronOrAdmin(req: Request): Promise<boolean> {
  const secret = process.env.CRON_SECRET;
  const authHeader = req.headers.get("authorization");
  if (secret && (req.headers.get("x-cron-secret") === secret || authHeader === `Bearer ${secret}`)) {
    return true;
  }
  return Boolean(await requireRole(req, ["settings_manager"]));
}

async function runCleanup(req: Request) {
  if (!(await isAuthorizedCronOrAdmin(req))) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const result = await pruneExpiredActivityLogs({ force: true });
  return NextResponse.json({ ok: true, ...result });
}

export async function GET(req: Request) {
  return runCleanup(req);
}

export async function PUT(req: Request) {
  return runCleanup(req);
}
