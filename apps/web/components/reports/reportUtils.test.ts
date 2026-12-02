import test from "node:test";
import assert from "node:assert/strict";
import { downloadCsv, downloadExcel, isSummableColumn, printReport } from "./reportUtils";

test("reportUtils guards block CSV, Excel, and print downloads when rows are empty", async () => {
  assert.equal(downloadCsv([], "empty-report"), false);
  assert.equal(await downloadExcel([], "empty-report"), false);
  assert.equal(printReport("Empty Report", []), false);
});

test("isSummableColumn sums totalFeePaid while skipping averageAnnualFee and percentages", () => {
  assert.equal(isSummableColumn("totalFeePaid"), true);
  assert.equal(isSummableColumn("totalFeeAmount"), true);
  assert.equal(isSummableColumn("totalStudents"), true);
  assert.equal(isSummableColumn("averageAnnualFee"), false);
  assert.equal(isSummableColumn("feePaidPercentage"), false);
});
