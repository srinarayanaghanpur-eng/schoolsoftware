import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { authorizePortalRequest, getPortalLinkedStudents, verifyStudentLinked } from "@/lib/portalHelpers";
import { requirePortalFeature } from "@/lib/portalConfigServer";

export async function GET(req: Request) {
  const access = await authorizePortalRequest(req);
  if (!access.ok) {
    return NextResponse.json(
      { ok: false, error: access.status === 401 ? "Authentication required" : "Portal access denied" },
      { status: access.status }
    );
  }
  const disabled = await requirePortalFeature((c) => c.portals.parentPortal && c.parentTabs.notices);
  if (disabled) return disabled;
  const { token, role } = access;

  const db = adminDb();
  const { searchParams } = new URL(req.url);
  const requestedStudentId = searchParams.get("studentId");
  const category = searchParams.get("category");

  const linkedStudents = await getPortalLinkedStudents(token);
  if (linkedStudents.length === 0) {
    return NextResponse.json({ ok: false, error: "No student linked" }, { status: 404 });
  }
  if (requestedStudentId && !linkedStudents.some((s) => s.id === requestedStudentId)) {
    return NextResponse.json({ ok: false, error: "Access denied" }, { status: 403 });
  }

  const studentId = requestedStudentId || linkedStudents[0].id;

  const valid = await verifyStudentLinked(token, studentId);
  if (!valid) {
    return NextResponse.json({ ok: false, error: "Access denied" }, { status: 403 });
  }

  const studentSnap = await db.collection("students").doc(studentId).get();
  const studentClass = studentSnap.exists ? String((studentSnap.data() as Record<string, unknown>).class || "") : "";

  let query: FirebaseFirestore.Query = db.collection("notices").orderBy("createdAt", "desc").limit(50);

  const noticeSnap = await query.get();

  let notices = noticeSnap.docs
    .map((doc) => {
      const n = doc.data() as Record<string, unknown>;
      const created = n.createdAt;
      const dateStr = created
        ? typeof created === "object" && typeof (created as { toDate?: () => Date }).toDate === "function"
          ? (created as { toDate: () => Date }).toDate().toISOString()
          : String(created)
        : "";
      return {
        id: doc.id,
        title: n.title || "",
        body: n.body || "",
        category: (n.category as string) || (n.type as string) || "general",
        audienceRoles: (n.audienceRoles as string[]) || [],
        audienceClasses: (n.audienceClasses as string[]) || [],
        createdAt: dateStr.slice(0, 10),
      };
    })
    .filter((n) => {
      const roleOk = n.audienceRoles.length === 0 || n.audienceRoles.includes(role as string);
      const classOk = n.audienceClasses.length === 0 || n.audienceClasses.includes(studentClass);
      return roleOk && classOk;
    });

  if (category && category !== "all") {
    notices = notices.filter((n) => n.category === category);
  }

  return NextResponse.json({ ok: true, notices }, {
    headers: {
      "Cache-Control": "private, no-store",
    },
  });
}
