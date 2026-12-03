import { TEMPLATE_PLACEHOLDERS } from "./templateUtils";

type UnknownRecord = Record<string, unknown>;

export interface BuildTemplateValuesInput {
  student?: Record<string, unknown>;
  certificate?: Record<string, unknown>;
  receipt?: Record<string, unknown>;
  reportCard?: Record<string, unknown>;
  staff?: Record<string, unknown>;
  school?: { name?: string; address?: string; phone?: string };
  extra?: Record<string, string>;
}

function asRecord(value: unknown): UnknownRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as UnknownRecord) : {};
}

function text(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return "";
}

function pick(sources: UnknownRecord[], keys: string[]): unknown {
  for (const source of sources) {
    for (const key of keys) {
      const value = source[key];
      if (value !== null && value !== undefined && !(typeof value === "string" && value.trim() === "")) {
        return value;
      }
    }
  }
  return undefined;
}

function toDate(value: unknown): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (value && typeof value === "object") {
    const candidate = value as { toDate?: () => Date; _seconds?: number; _nanoseconds?: number };
    if (typeof candidate.toDate === "function") {
      try {
        const date = candidate.toDate();
        return date instanceof Date && !Number.isNaN(date.getTime()) ? date : null;
      } catch {
        return null;
      }
    }
    if (typeof candidate._seconds === "number") {
      const date = new Date(candidate._seconds * 1000 + (candidate._nanoseconds ?? 0) / 1e6);
      return Number.isNaN(date.getTime()) ? null : date;
    }
  }
  if (typeof value === "string") {
    const raw = value.trim();
    if (!raw) return null;
    const date = new Date(raw);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}

function formatDate(value: unknown): string {
  if (typeof value === "string") {
    const raw = value.trim();
    if (!raw) return "";
    const iso = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/);
    if (iso) {
      return `${iso[3].padStart(2, "0")}-${iso[2].padStart(2, "0")}-${iso[1]}`;
    }
    const dmy = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
    if (dmy) {
      const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
      return `${dmy[1].padStart(2, "0")}-${dmy[2].padStart(2, "0")}-${year}`;
    }
  }
  const date = toDate(value);
  if (!date) return text(value);
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${day}-${month}-${date.getFullYear()}`;
}

function formatINR(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string" && value.trim() === "") return "";
  const amount =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number(value.replace(/[₹,\s]/g, ""))
        : Number.NaN;
  if (!Number.isFinite(amount)) return text(value);
  return `₹${amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

function formatPercent(value: unknown): string {
  const raw = text(value);
  if (!raw) return "";
  if (raw.includes("%")) return raw;
  const amount = Number(raw.replace(/,/g, ""));
  if (!Number.isFinite(amount)) return raw;
  const rounded = Math.round(amount * 100) / 100;
  return `${rounded}%`;
}

export function buildTemplateValues(input: BuildTemplateValuesInput = {}): Record<string, string> {
  const student = asRecord(input.student);
  const certificate = asRecord(input.certificate);
  const receipt = asRecord(input.receipt);
  const reportCard = asRecord(input.reportCard);
  const staff = asRecord(input.staff);
  const school = asRecord(input.school);

  const values: Record<string, string> = {};
  for (const spec of TEMPLATE_PLACEHOLDERS) {
    values[spec.token] = "";
  }

  values["{{schoolName}}"] = text(pick([school], ["name"]));
  values["{{schoolAddress}}"] = text(pick([school], ["address"]));
  values["{{schoolPhone}}"] = text(pick([school], ["phone"]));

  values["{{academicYear}}"] = text(
    pick([student, certificate, receipt, reportCard], ["academicYearName", "academicYear", "academicYearLabel"])
  );
  values["{{issueDate}}"] = formatDate(
    pick([certificate, receipt, reportCard, student], ["issueDate", "issuedOn", "date", "createdAt"])
  );
  values["{{certificateNumber}}"] = text(
    pick([certificate], ["certificateNumber", "certificateNo", "certNo", "serialNumber", "number"])
  );

  values["{{studentName}}"] = text(
    pick([student, certificate, receipt, reportCard], ["studentName", "name", "fullName"])
  );
  values["{{admissionNumber}}"] = text(
    pick([student, certificate, receipt, reportCard], ["admissionNumber", "admissionNo", "admNo"])
  );
  values["{{rollNumber}}"] = text(pick([student, reportCard], ["rollNumber", "rollNo", "roll"]));
  values["{{className}}"] = text(
    pick([student, certificate, receipt, reportCard], ["className", "class", "classApplied"])
  );
  values["{{section}}"] = text(pick([student, certificate, receipt, reportCard], ["section"]));
  values["{{fatherName}}"] = text(
    pick([student, certificate, receipt], ["fatherName", "father", "parentName", "guardianName"])
  );
  values["{{motherName}}"] = text(pick([student, certificate, receipt], ["motherName", "mother"]));
  values["{{parentMobile}}"] = text(
    pick(
      [student, certificate, receipt],
      ["parentMobile", "fatherMobile", "motherMobile", "guardianMobile", "phone", "mobile"]
    )
  );
  values["{{dateOfBirth}}"] = formatDate(
    pick([student, certificate], ["dateOfBirth", "dob", "birthDate"])
  );
  values["{{dobWords}}"] = text(
    pick([student, certificate], ["dobWords", "dateOfBirthWords", "dobInWords", "birthDateWords"])
  );
  values["{{admissionDate}}"] = formatDate(
    pick([student, certificate], ["admissionDate", "dateOfAdmission", "admissionOn", "createdAt"])
  );
  values["{{gender}}"] = text(pick([student, certificate], ["gender", "sex"]));
  values["{{bloodGroup}}"] = text(pick([student, certificate], ["bloodGroup", "blood"]));
  values["{{address}}"] = text(
    pick(
      [student, certificate],
      ["address", "addressLine", "fullAddress", "residentialAddress", "permanentAddress"]
    )
  );
  values["{{conduct}}"] = text(pick([certificate, student], ["conduct", "behaviour", "behavior"]));
  values["{{studyFrom}}"] = text(
    pick([certificate, student], ["studyFrom", "fromClass", "studiedFrom"])
  );
  values["{{studyTo}}"] = text(pick([certificate, student], ["studyTo", "toClass", "studiedTo"]));

  values["{{receiptNumber}}"] = text(
    pick([receipt], ["receiptNumber", "receiptNo", "receiptId", "number"])
  );
  values["{{amountPaid}}"] = formatINR(
    pick([receipt], ["amountPaid", "paidAmount", "totalPaid", "amount"])
  );
  values["{{balanceDue}}"] = formatINR(
    pick([receipt], ["balanceDue", "remainingAmount", "remaining", "dueAmount", "due", "balance"])
  );
  values["{{paymentMethod}}"] = text(pick([receipt], ["paymentMethod", "method", "mode"]));
  values["{{paymentType}}"] = text(
    pick([receipt], ["paymentType", "feeType", "feeHead", "towards", "type"])
  );
  values["{{paymentDate}}"] = formatDate(
    pick([receipt], ["paymentDate", "paidOn", "date", "createdAt"])
  );

  values["{{examName}}"] = text(
    pick([reportCard], ["examName", "exam", "examination", "term", "testName"])
  );
  values["{{totalMarks}}"] = text(
    pick([reportCard], ["totalMarks", "marksObtained", "obtainedMarks", "total", "score"])
  );
  values["{{maxMarks}}"] = text(
    pick([reportCard], ["maxMarks", "totalMaxMarks", "maximumMarks", "outOf", "totalPossible"])
  );
  values["{{percentage}}"] = formatPercent(
    pick([reportCard], ["percentage", "percent", "percentageObtained"])
  );
  values["{{grade}}"] = text(pick([reportCard], ["grade", "overallGrade", "result"]));
  values["{{rank}}"] = text(pick([reportCard], ["rank", "classRank", "position"]));

  values["{{employeeId}}"] = text(pick([staff], ["employeeId", "employeeCode", "staffId", "id"]));
  values["{{designation}}"] = text(pick([staff], ["designation", "role", "title", "position"]));
  values["{{busRoute}}"] = text(
    pick([student, staff], ["busRoute", "busRouteName", "transportRouteName", "routeName", "transportRoute"])
  );

  for (const [key, value] of Object.entries(asRecord(input.extra))) {
    const token = key.startsWith("{{") && key.endsWith("}}") ? key : `{{${key}}}`;
    values[token] = String(value ?? "");
  }

  return values;
}
