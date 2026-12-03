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

test("applyTemplatePlaceholders blocks iframe, svg, javascript URIs, CSS expressions, and nested script tags", () => {
  const payload = [
    `<scr<script>alert(1)</script>ipt>bad`,
    `<iframe srcdoc="<script>alert(1)</script>"></iframe>`,
    `<svg onload="alert(1)"><circle /></svg>`,
    `<img src="x" onerror=alert(1) />`,
    `<a href="java\tscript:alert(1)">click</a>`,
    `<div style="width: expression(alert(1)); background: url('javascript:alert(1)'); color:#1e293b;">ok</div>`
  ].join("");
  const out = applyTemplatePlaceholders(payload, {});
  assert.equal(/<script|<iframe|<svg|onerror|onload|javascript:|expression\s*\(/i.test(out), false);
  assert.ok(out.includes("color:#1e293b;"));
  assert.ok(out.includes("ok"));
});

test("templates cache stores and clears cleanly", () => {
  clearTemplatesCache();
  assert.equal(getTemplatesCache("school-1"), null);
  setTemplatesCache("school-1", [{ id: "t1", name: "Test" }]);
  assert.equal(getTemplatesCache("school-1")?.length, 1);
  clearTemplatesCache();
  assert.equal(getTemplatesCache("school-1"), null);
});
