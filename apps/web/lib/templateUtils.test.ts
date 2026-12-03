import test from "node:test";
import assert from "node:assert/strict";
import {
  BUILT_IN_TEMPLATES,
  TEMPLATE_PLACEHOLDERS,
  applyTemplatePlaceholders,
  clearTemplatesCache,
  getTemplatesCache,
  isSafeTemplateImageDataUrl,
  mergeBuiltInTemplates,
  resolvePlainPlaceholders,
  sanitizeVisualConfig,
  setTemplatesCache
} from "./templateUtils";
import { buildTemplateValues } from "./templatePlaceholders";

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

test("isSafeTemplateImageDataUrl accepts raster images and rejects svg/html payloads", () => {
  assert.equal(isSafeTemplateImageDataUrl("data:image/png;base64,iVBORw0KGgo="), true);
  assert.equal(isSafeTemplateImageDataUrl("data:image/jpeg;base64,/9j/4AAQSkZJRg=="), true);
  assert.equal(isSafeTemplateImageDataUrl("data:image/jpg;base64,/9j/4AAQSkZJRg=="), true);
  assert.equal(isSafeTemplateImageDataUrl("data:image/webp;base64,UklGRg=="), true);

  assert.equal(isSafeTemplateImageDataUrl("data:image/svg+xml;base64,PHN2Zz4="), false);
  assert.equal(isSafeTemplateImageDataUrl("data:image/svg+xml,<svg onload=alert(1)>"), false);
  assert.equal(isSafeTemplateImageDataUrl("data:text/html;base64,PHNjcmlwdD4="), false);
  assert.equal(isSafeTemplateImageDataUrl("data:image/gif;base64,R0lGODlhAQAB"), false);
  assert.equal(isSafeTemplateImageDataUrl("https://example.com/photo.png"), false);
  assert.equal(isSafeTemplateImageDataUrl(""), false);
});

test("sanitizeVisualConfig clamps coordinates and strips invalid color strings", () => {
  const config = sanitizeVisualConfig(
    {
      accentColor: "red",
      backgroundColor: "#GGGGGG",
      fields: [
        {
          id: "f1",
          token: "{{studentName}}",
          xPct: -50,
          yPct: 150,
          widthPct: 1000,
          fontSizePt: 999,
          color: "not-a-color"
        },
        {
          id: "f2",
          token: "{{className}}",
          xPct: 12.345,
          yPct: 20,
          widthPct: 30,
          fontSizePt: 12,
          color: "#1e293b"
        }
      ]
    },
    "certificate"
  );

  assert.equal(config.accentColor, "#1a237e");
  assert.equal(config.backgroundColor, "#ffffff");
  assert.equal(config.fields[0].xPct, 0);
  assert.equal(config.fields[0].yPct, 96);
  assert.equal(config.fields[0].widthPct, 100);
  assert.equal(config.fields[0].fontSizePt, 42);
  assert.equal(config.fields[0].color, "#111827");
  assert.equal(config.fields[1].xPct, 12.35);
  assert.equal(config.fields[1].color, "#1e293b");
});

test("resolvePlainPlaceholders substitutes tokens without HTML escaping", () => {
  const out = resolvePlainPlaceholders("Hello {{studentName}} of {{className}}", {
    "{{studentName}}": "Aarav <A>",
    "{{className}}": "8"
  });
  assert.equal(out, "Hello Aarav <A> of 8");
});

test("buildTemplateValues resolves standard tokens, formats amounts, and covers every placeholder", () => {
  const values = buildTemplateValues({
    student: {
      studentName: "Aarav Sharma",
      admissionNumber: "ADM-1",
      rollNumber: "14",
      className: "8th Class",
      section: "A",
      fatherName: "Rajesh Sharma",
      motherName: "Lakshmi Sharma",
      parentMobile: "9876543210",
      dateOfBirth: "2013-06-15",
      admissionDate: "2022-06-12",
      gender: "Male",
      bloodGroup: "O+",
      address: "Main Road, Ghanpur",
      busRoute: "Route 2"
    },
    certificate: {
      certificateNumber: "CERT-1",
      issueDate: "2026-12-03",
      conduct: "Good",
      studyFrom: "1st Class",
      studyTo: "8th Class"
    },
    receipt: {
      receiptNumber: "R-1",
      amountPaid: 12500,
      balanceDue: "4500",
      paymentMethod: "UPI",
      paymentType: "Tuition Fee",
      paymentDate: "2026-12-03"
    },
    reportCard: {
      examName: "SA-1 Examination",
      totalMarks: 542,
      maxMarks: 600,
      percentage: 90.333,
      grade: "A+",
      rank: 2
    },
    staff: { employeeId: "EMP-014", designation: "Teacher" },
    school: { name: "Sri Narayana High School", address: "Ghanpur", phone: "6300038389" },
    extra: { academicYear: "2026-27" }
  });

  assert.equal(values["{{schoolName}}"], "Sri Narayana High School");
  assert.equal(values["{{schoolAddress}}"], "Ghanpur");
  assert.equal(values["{{schoolPhone}}"], "6300038389");
  assert.equal(values["{{academicYear}}"], "2026-27");
  assert.equal(values["{{issueDate}}"], "03-12-2026");
  assert.equal(values["{{certificateNumber}}"], "CERT-1");
  assert.equal(values["{{studentName}}"], "Aarav Sharma");
  assert.equal(values["{{admissionNumber}}"], "ADM-1");
  assert.equal(values["{{rollNumber}}"], "14");
  assert.equal(values["{{className}}"], "8th Class");
  assert.equal(values["{{section}}"], "A");
  assert.equal(values["{{fatherName}}"], "Rajesh Sharma");
  assert.equal(values["{{motherName}}"], "Lakshmi Sharma");
  assert.equal(values["{{parentMobile}}"], "9876543210");
  assert.equal(values["{{dateOfBirth}}"], "15-06-2013");
  assert.equal(values["{{admissionDate}}"], "12-06-2022");
  assert.equal(values["{{gender}}"], "Male");
  assert.equal(values["{{bloodGroup}}"], "O+");
  assert.equal(values["{{address}}"], "Main Road, Ghanpur");
  assert.equal(values["{{conduct}}"], "Good");
  assert.equal(values["{{studyFrom}}"], "1st Class");
  assert.equal(values["{{studyTo}}"], "8th Class");
  assert.equal(values["{{receiptNumber}}"], "R-1");
  assert.equal(values["{{amountPaid}}"], "₹12,500");
  assert.equal(values["{{balanceDue}}"], "₹4,500");
  assert.equal(values["{{paymentMethod}}"], "UPI");
  assert.equal(values["{{paymentType}}"], "Tuition Fee");
  assert.equal(values["{{paymentDate}}"], "03-12-2026");
  assert.equal(values["{{examName}}"], "SA-1 Examination");
  assert.equal(values["{{totalMarks}}"], "542");
  assert.equal(values["{{maxMarks}}"], "600");
  assert.equal(values["{{percentage}}"], "90.33%");
  assert.equal(values["{{grade}}"], "A+");
  assert.equal(values["{{rank}}"], "2");
  assert.equal(values["{{employeeId}}"], "EMP-014");
  assert.equal(values["{{designation}}"], "Teacher");
  assert.equal(values["{{busRoute}}"], "Route 2");

  for (const spec of TEMPLATE_PLACEHOLDERS) {
    assert.equal(typeof values[spec.token], "string");
  }

  const empty = buildTemplateValues({});
  assert.equal(empty["{{studentName}}"], "");
  assert.equal(empty["{{amountPaid}}"], "");
});
