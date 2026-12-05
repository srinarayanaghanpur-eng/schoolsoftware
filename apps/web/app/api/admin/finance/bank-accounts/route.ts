import { FieldValue } from "firebase-admin/firestore";
import { bankAccountCreateSchema } from "@sri-narayana/shared";
import { adminDb } from "@/lib/firebaseAdmin";
import { requirePermission, serializeDoc, json } from "@/lib/apiUtils";
import { decryptField, encryptFieldIfConfigured } from "@/lib/crypto/fieldCipher";
import { invalidateFinanceDashboardCache } from "@/lib/financeDashboardCache";

const COLLECTION = "bank_accounts";

export async function GET(req: Request) {
  const token = await requirePermission(req, "fees.view");
  if (!token) return json({ ok: false, error: "Access denied" }, { status: 403 });
  const snap = await adminDb().collection(COLLECTION).limit(200).get();
  const accounts = snap.docs.map((d) => {
    const row = serializeDoc(d) as Record<string, unknown>;
    if (typeof row.accountNumber === "string") {
      row.accountNumber = decryptField(row.accountNumber, "finance-accounts");
    }
    return row;
  });
  return json({ ok: true, accounts });
}

export async function POST(req: Request) {
  const token = await requirePermission(req, "fees.create");
  if (!token) return json({ ok: false, error: "Access denied" }, { status: 403 });
  try {
    const parsed = bankAccountCreateSchema.parse(await req.json());
    const now = FieldValue.serverTimestamp();
    const ref = await adminDb().collection(COLLECTION).add({
      ...parsed,
      accountNumber: encryptFieldIfConfigured(parsed.accountNumber ?? "", "finance-accounts"),
      currentBalance: parsed.openingBalance,
      createdAt: now,
      updatedAt: now
    });
    invalidateFinanceDashboardCache();
    return json({ ok: true, id: ref.id });
  } catch (error) {
    return json({ ok: false, error: error instanceof Error ? error.message : "Unable to create account" }, { status: 400 });
  }
}

