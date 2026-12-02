export function resolveBranchIdFromRequest(req: Request): string {
  const fromHeader = req.headers.get("x-erp-branch-id")?.trim();
  if (fromHeader) return fromHeader;
  try {
    const fromQuery = new URL(req.url).searchParams.get("branchId")?.trim();
    return fromQuery || "";
  } catch {
    return "";
  }
}
