import test from "node:test";
import assert from "node:assert/strict";
import { resolveBranchIdFromRequest } from "./branchRequest";

test("resolveBranchIdFromRequest reads x-erp-branch-id header before query params", () => {
  const fromHeader = new Request("https://snhssoftware.vercel.app/api/admin/students?branchId=br_query", {
    headers: { "x-erp-branch-id": " br_header " }
  });
  assert.equal(resolveBranchIdFromRequest(fromHeader), "br_header");

  const fromQuery = new Request("https://snhssoftware.vercel.app/api/admin/students?branchId=br_adarsh");
  assert.equal(resolveBranchIdFromRequest(fromQuery), "br_adarsh");

  const emptyReq = new Request("https://snhssoftware.vercel.app/api/admin/students");
  assert.equal(resolveBranchIdFromRequest(emptyReq), "");
});
