import test from "node:test";
import assert from "node:assert/strict";
import {
  BUILT_IN_TEMPLATES,
  applyTemplatePlaceholders,
  clearTemplatesCache,
  getTemplatesCache,
  mergeBuiltInTemplates,
  setTemplatesCache
} from "./templateUtils";

test("mergeBuiltInTemplates includes all 5 system templates and respects custom defaults", () => {
  const mergedNoCustom = mergeBuiltInTemplates([]);
  assert.equal(mergedNoCustom.length, BUILT_IN_TEMPLATES.length);
  assert.ok(mergedNoCustom.every((item) => item.isDefault === true && item.isBuiltIn === true));

  const mergedWithCustom = mergeBuiltInTemplates([
    { id: "custom-1", category: "certificate", name: "Custom TC", isDefault: true }
  ]);
  const builtInCert = mergedWithCustom.find((item) => item.id === "builtin:certificate");
  const builtInReceipt = mergedWithCustom.find((item) => item.id === "builtin:fee_receipt");
  assert.equal(builtInCert?.isDefault, false);
  assert.equal(builtInReceipt?.isDefault, true);
});

test("applyTemplatePlaceholders sanitizes scripts and substitutes tokens", () => {
  const html = applyTemplatePlaceholders(
    `<div onclick="evil()"><script>alert(1)</script>Hello {{studentName}} ({{className}})</div>`,
    { "{{studentName}}": "Aarav <Test>", "{{className}}": "Class 8" }
  );
  assert.equal(html.includes("<script"), false);
  assert.equal(html.includes("onclick"), false);
  assert.ok(html.includes("Aarav &lt;Test&gt;"));
  assert.ok(html.includes("Class 8"));
});

test("templates cache stores and clears cleanly", () => {
  clearTemplatesCache();
  assert.equal(getTemplatesCache("school-1"), null);
  setTemplatesCache("school-1", [{ id: "t1", name: "Test" }]);
  assert.equal(getTemplatesCache("school-1")?.length, 1);
  clearTemplatesCache();
  assert.equal(getTemplatesCache("school-1"), null);
});
