import "server-only";
import { adminDb } from "@/lib/firebaseAdmin";
import { cached, invalidateServerCache } from "@/lib/serverCache";

export const PARENT_DIRECTORY_CACHE = "admin:parents:directory";
const DIRECTORY_TTL_MS = 120_000;

export type ParentLinkedChild = {
  linkId: string;
  studentId: string;
  studentName: string;
  admissionNumber: string;
  className: string;
  section: string;
  relationship: string;
  isPrimary: boolean;
  status: string;
  totalFeesDue: number;
  branchId: string;
};

export type ParentDirectoryEntry = {
  uid: string;
  id: string;
  displayName: string;
  phone: string;
  email: string;
  employeeId: string;
  status: "active" | "inactive";
  createdAt: string;
  linkedCount: number;
  children: ParentLinkedChild[];
  totalFamilyDue: number;
};

type IndexedParentRow = ParentDirectoryEntry & {
  searchText: string;
};

function toIsoDate(value: unknown): string {
  if (!value) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number") return new Date(value).toISOString();
  if (typeof value === "object" && value !== null && "toDate" in value) {
    try {
      const fn = (value as { toDate?: () => Date }).toDate;
      if (typeof fn === "function") return fn.call(value).toISOString();
    } catch {
      return "";
    }
  }
  return "";
}

async function fetchLinkedStudentsMap(studentIds: string[]): Promise<Map<string, Record<string, unknown>>> {
  const map = new Map<string, Record<string, unknown>>();
  if (studentIds.length === 0) return map;

  const db = adminDb();
  const chunks: string[][] = [];
  for (let i = 0; i < studentIds.length; i += 30) {
    chunks.push(studentIds.slice(i, i + 30));
  }

  // Batch in parallel chunks of 30 with field projection to keep memory and latency low.
  const snaps = await Promise.all(
    chunks.map((chunk) =>
      db
        .collection("students")
        .where("__name__", "in", chunk)
        .select("studentName", "admissionNumber", "class", "section", "status", "totalFeesDue", "branchId")
        .get()
        .catch(() => null)
    )
  );

  for (const snap of snaps) {
    if (!snap) continue;
    for (const doc of snap.docs) {
      map.set(doc.id, (doc.data() ?? {}) as Record<string, unknown>);
    }
  }
  return map;
}

/**
 * Cached joined index of all parent portal accounts and their linked children.
 * Uses a 2-minute TTL cache invalidated immediately on parent or link writes so
 * directories of 450+ families paginate and search accurately without exceeding
 * Firebase Spark daily read quotas.
 */
async function loadParentDirectoryIndex(): Promise<IndexedParentRow[]> {
  return cached(PARENT_DIRECTORY_CACHE, "all", DIRECTORY_TTL_MS, async () => {
    const db = adminDb();
    const [parentsSnap, linksSnap] = await Promise.all([
      db
        .collection("users")
        .where("role", "==", "parent")
        .select("displayName", "phone", "email", "employeeId", "status", "createdAt")
        .limit(3000)
        .get(),
      db.collection("parent_student_links").limit(5000).get()
    ]);

    const rawLinksByParent = new Map<
      string,
      Array<{ linkId: string; studentId: string; relationship: string; isPrimary: boolean }>
    >();
    const uniqueStudentIds = new Set<string>();

    for (const doc of linksSnap.docs) {
      const d = doc.data() as Record<string, unknown>;
      const parentUid = String(d.parentUid ?? "").trim();
      const studentId = String(d.studentId ?? "").trim();
      if (!parentUid || !studentId) continue;
      uniqueStudentIds.add(studentId);
      const list = rawLinksByParent.get(parentUid) ?? [];
      list.push({
        linkId: doc.id,
        studentId,
        relationship: String(d.relationship ?? "guardian"),
        isPrimary: Boolean(d.isPrimary)
      });
      rawLinksByParent.set(parentUid, list);
    }

    const studentsMap = await fetchLinkedStudentsMap([...uniqueStudentIds]);

    const rows: IndexedParentRow[] = parentsSnap.docs.map((doc) => {
      const d = (doc.data() ?? {}) as Record<string, unknown>;
      const rawLinks = rawLinksByParent.get(doc.id) ?? [];

      const children: ParentLinkedChild[] = rawLinks
        .map((link) => {
          const st = studentsMap.get(link.studentId);
          return {
            linkId: link.linkId,
            studentId: link.studentId,
            studentName: String(st?.studentName ?? "Student"),
            admissionNumber: String(st?.admissionNumber ?? ""),
            className: String(st?.class ?? ""),
            section: String(st?.section ?? ""),
            relationship: link.relationship,
            isPrimary: link.isPrimary,
            status: String(st?.status ?? "active"),
            totalFeesDue: Number(st?.totalFeesDue ?? 0) || 0,
            branchId: String(st?.branchId ?? "")
          };
        })
        .filter((child) => child.status !== "archived");

      const displayName = String(d.displayName ?? "").trim() || "Parent Account";
      const phone = String(d.phone ?? "").trim();
      const email = String(d.email ?? "").trim();
      const employeeId = String(d.employeeId ?? "").trim();
      const status: "active" | "inactive" = d.status === "inactive" ? "inactive" : "active";
      const createdAt = toIsoDate(d.createdAt);
      const totalFamilyDue = children.reduce((sum, c) => sum + (Number.isFinite(c.totalFeesDue) ? c.totalFeesDue : 0), 0);

      const childSearchParts = children
        .map((c) => `${c.studentName} ${c.admissionNumber} ${c.className} ${c.section}`)
        .join(" ");

      return {
        uid: doc.id,
        id: doc.id,
        displayName,
        phone,
        email,
        employeeId,
        status,
        createdAt,
        linkedCount: children.length,
        children,
        totalFamilyDue,
        searchText: `${displayName} ${phone} ${employeeId} ${email} ${childSearchParts}`.toLowerCase()
      };
    });

    rows.sort((a, b) => a.displayName.localeCompare(b.displayName));
    return rows;
  });
}

export function invalidateParentDirectoryCache(): void {
  invalidateServerCache(PARENT_DIRECTORY_CACHE);
}

export type ParentQueryOptions = {
  q?: string;
  classId?: string;
  status?: string;
  linkStatus?: string;
  branchId?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
  exportAll?: boolean;
};

export async function queryParentDirectory(opts: ParentQueryOptions) {
  const allRows = await loadParentDirectoryIndex();
  const q = (opts.q ?? "").trim().toLowerCase();
  const classId = (opts.classId ?? "").trim();
  const statusFilter = (opts.status ?? "").trim().toLowerCase();
  const linkStatus = (opts.linkStatus ?? "all").trim().toLowerCase();
  const branchId = (opts.branchId ?? "").trim();
  const sort = (opts.sort ?? "name_asc").trim().toLowerCase();

  // Scope by branch if requested and any linked child carries branchId (keep unlinked visible unless strict).
  const branchScoped = branchId
    ? allRows.filter((row) => row.children.length === 0 || row.children.some((c) => !c.branchId || c.branchId === branchId))
    : allRows;

  // Global summary across all families (before table-level filters so KPI cards always show directory health).
  let activeFamilies = 0;
  let inactiveFamilies = 0;
  let linkedFamilies = 0;
  let unlinkedFamilies = 0;
  let multiChildFamilies = 0;
  let totalFamilyDue = 0;
  const classSet = new Set<string>();

  for (const row of branchScoped) {
    if (row.status === "inactive") inactiveFamilies++;
    else activeFamilies++;
    if (row.linkedCount > 0) linkedFamilies++;
    else unlinkedFamilies++;
    if (row.linkedCount >= 2) multiChildFamilies++;
    totalFamilyDue += row.totalFamilyDue;
    for (const c of row.children) {
      if (c.className) classSet.add(c.className);
    }
  }

  let filtered = branchScoped.filter((row) => {
    if (q && !row.searchText.includes(q)) return false;
    if (statusFilter === "active" && row.status !== "active") return false;
    if (statusFilter === "inactive" && row.status !== "inactive") return false;
    if (classId && !row.children.some((c) => c.className === classId)) return false;
    if (linkStatus === "linked" && row.linkedCount === 0) return false;
    if (linkStatus === "unlinked" && row.linkedCount > 0) return false;
    if (linkStatus === "siblings" && row.linkedCount < 2) return false;
    return true;
  });

  if (sort === "name_desc") {
    filtered = [...filtered].sort((a, b) => b.displayName.localeCompare(a.displayName));
  } else if (sort === "children_desc") {
    filtered = [...filtered].sort((a, b) => b.linkedCount - a.linkedCount || a.displayName.localeCompare(b.displayName));
  } else if (sort === "due_desc") {
    filtered = [...filtered].sort((a, b) => b.totalFamilyDue - a.totalFamilyDue || a.displayName.localeCompare(b.displayName));
  } else if (sort === "recent") {
    filtered = [...filtered].sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
  }

  const totalFiltered = filtered.length;
  const pageSize = Math.min(Math.max(Number(opts.pageSize) || 25, 10), 100);
  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
  const page = Math.min(Math.max(Number(opts.page) || 1, 1), totalPages);
  const slice = opts.exportAll ? filtered.slice(0, 2000) : filtered.slice((page - 1) * pageSize, page * pageSize);

  const parents: ParentDirectoryEntry[] = slice.map(({ searchText: _ignored, ...rest }) => rest);
  const linkCounts: Record<string, number> = {};
  for (const p of parents) linkCounts[p.uid] = p.linkedCount;

  const classes = [...classSet].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  return {
    ok: true as const,
    parents,
    linkCounts,
    classes,
    summary: {
      totalFamilies: branchScoped.length,
      activeFamilies,
      inactiveFamilies,
      linkedFamilies,
      unlinkedFamilies,
      multiChildFamilies,
      totalFamilyDue
    },
    pagination: {
      page,
      pageSize,
      totalFiltered,
      totalPages,
      hasPrev: page > 1,
      hasNext: page < totalPages
    },
    hasMore: page < totalPages,
    nextCursor: page < totalPages ? String(page + 1) : null
  };
}
