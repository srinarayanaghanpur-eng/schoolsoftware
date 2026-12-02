export type StaffCategory = "teacher" | "driver" | "support";

const DRIVER_KEYWORDS =
  /\b(driver|bus\s*driver|cab\s*driver|van\s*driver|driving|transport|conductor|route)\b/i;

const SUPPORT_KEYWORDS =
  /\b(peon|watchman|guard|security|ayah|aaya|attender|cleaner|sweeper|helper|clerk|accountant|receptionist|office|admin|support|principal|librarian|lab\s*assistant)\b/i;

export type StaffLike = {
  role?: string | null;
  staffRole?: string | null;
  driverId?: string | null;
  staffCategory?: string | null;
  designation?: string | null;
  department?: string | null;
  subject?: string | null;
};

export function classifyStaffCategory(record: StaffLike): StaffCategory {
  const role = String(record.role ?? record.staffRole ?? "")
    .trim()
    .toLowerCase();
  const explicit = String(record.staffCategory ?? "")
    .trim()
    .toLowerCase();

  if (
    role === "driver" ||
    explicit === "driver" ||
    Boolean(String(record.driverId ?? "").trim())
  ) {
    return "driver";
  }

  const descriptors = [record.designation, record.department, record.subject]
    .map((value) => String(value ?? "").trim())
    .filter(Boolean)
    .join(" ");

  if (DRIVER_KEYWORDS.test(descriptors)) {
    return "driver";
  }

  if (
    explicit === "support" ||
    role === "accountant" ||
    role === "admin" ||
    role === "super_admin" ||
    role === "principal" ||
    role === "settings_manager" ||
    SUPPORT_KEYWORDS.test(descriptors)
  ) {
    return "support";
  }

  return "teacher";
}

export function isDriverStaff(record: StaffLike): boolean {
  return classifyStaffCategory(record) === "driver";
}

export function isTeachingStaff(record: StaffLike): boolean {
  return classifyStaffCategory(record) === "teacher";
}

export function staffCategoryLabel(category: StaffCategory): string {
  switch (category) {
    case "driver":
      return "Driver";
    case "support":
      return "Support Staff";
    default:
      return "Teacher";
  }
}
