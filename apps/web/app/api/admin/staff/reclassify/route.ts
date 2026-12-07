import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { adminDb } from "@/lib/firebaseAdmin";
import { json, requireAdmin, resolveRole } from "@/lib/apiUtils";
import { writeAuditLog } from "@/lib/auditLog";
import { invalidateServerCache } from "@/lib/serverCache";

const reclassifySchema = z.object({
  staffId: z.string().trim().min(1),
  targetCategory: z.enum(["teacher", "support", "driver"]),
  subject: z.string().trim().max(120).optional()
});

const SUPPORT_WORD_REGEX =
  /\b(peon|watchman|guard|security|ayah|aaya|attender|cleaner|sweeper|helper|clerk|accountant|receptionist|office|admin|support|principal|librarian|lab\s*assistant)\b/gi;

export async function POST(req: Request) {
  const token = await requireAdmin(req);
  if (!token) {
    return json({ ok: false, error: "Admin access required" }, { status: 403 });
  }

  try {
    const parsed = reclassifySchema.parse(await req.json());
    const db = adminDb();
    const docRef = db.collection("teachers").doc(parsed.staffId);
    const snap = await docRef.get();
    if (!snap.exists) {
      return json({ ok: false, error: "Staff record not found in teachers collection" }, { status: 404 });
    }

    const existing = (snap.data() ?? {}) as Record<string, unknown>;
    const updates: Record<string, unknown> = {
      staffCategory: parsed.targetCategory,
      updatedAt: FieldValue.serverTimestamp()
    };

    if (parsed.targetCategory === "teacher") {
      // Clear support-only role/keywords so classifyStaffCategory reliably resolves as "teacher".
      const curRole = String(existing.role ?? "").toLowerCase();
      if (["support", "accountant", "admin", "super_admin", "principal", "settings_manager"].includes(curRole)) {
        updates.role = "teacher";
        updates.staffRole = "teacher";
      }
      if (parsed.subject && parsed.subject.trim()) {
        updates.subject = parsed.subject.trim();
      } else {
        const curSub = String(existing.subject ?? "").trim();
        if (!curSub || SUPPORT_WORD_REGEX.test(curSub)) {
          updates.subject = "General Teaching";
        }
      }
      const curDesig = String(existing.designation ?? "").trim();
      if (curDesig && SUPPORT_WORD_REGEX.test(curDesig)) {
        updates.designation = "Teacher";
      }
      const curDept = String(existing.department ?? "").trim();
      if (curDept && SUPPORT_WORD_REGEX.test(curDept)) {
        updates.department = "Academics";
      }
    } else if (parsed.targetCategory === "support") {
      updates.designation = String(existing.designation || "Support Staff");
    }

    await docRef.set(updates, { merge: true });
    invalidateServerCache("admin:staff-directory");
    invalidateServerCache("admin:teachers-directory");

    const actorRole = (await resolveRole(token)) ?? "admin";
    await writeAuditLog({
      action: "staff.reclassified",
      entityType: "teacher",
      entityId: parsed.staffId,
      actorId: token.uid,
      actorRole,
      oldValues: {
        staffCategory: existing.staffCategory ?? "",
        subject: existing.subject ?? "",
        designation: existing.designation ?? ""
      },
      newValues: {
        staffCategory: parsed.targetCategory,
        subject: updates.subject ?? existing.subject ?? ""
      }
    }).catch(() => undefined);

    return json({ ok: true, staffId: parsed.staffId, staffCategory: parsed.targetCategory });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to reclassify staff member";
    return json({ ok: false, error: message }, { status: 400 });
  }
}
