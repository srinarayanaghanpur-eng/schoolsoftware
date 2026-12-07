import { FieldValue } from "firebase-admin/firestore";
import { incomeCreateSchema } from "@sri-narayana/shared";
import { adminDb } from "@/lib/firebaseAdmin";
import { requirePermission, serializeDoc, json } from "@/lib/apiUtils";
import { logFirestoreRead, readLimit } from "@/lib/firestoreReadLogger";
import { invalidateFinanceDashboardCache } from "@/lib/financeDashboardCache";
import { notifyManagementUpdate } from "@/lib/push/sendPush";

const COLLECTION = "incomes";

// GET /api/admin/finance/incomes — non-fee income entries (latest first, capped).
export async function GET(req: Request) {
  const token = await requirePermission(req, "fees.view");
  if (!token) return json({ ok: false, error: "Access denied" }, { status: 403 });
  const { searchParams } = new URL(req.url);
  const pageSize = readLimit(searchParams.get("limit") ?? searchParams.get("pageSize"), 50, 200);
  const dateFrom = searchParams.get("dateFrom") || "";
  const dateTo = searchParams.get("dateTo") || "";

  let query: FirebaseFirestore.Query = adminDb().collection(COLLECTION);
  if (dateFrom) query = query.where("createdAt", ">=", new Date(dateFrom));
  if (dateTo) query = query.where("createdAt", "<=", new Date(`${dateTo}T23:59:59.999`));
  const snap = await query.orderBy("createdAt", "desc").limit(pageSize).get();
  logFirestoreRead("FinanceIncomesAPI", COLLECTION, snap, { dateFrom, dateTo, pageSize });
  const incomes = snap.docs.map((d) => serializeDoc(d));
  return json({ ok: true, incomes, truncated: snap.size === pageSize });
}

// POST /api/admin/finance/incomes
export async function POST(req: Request) {
  const token = await requirePermission(req, "fees.create");
  if (!token) return json({ ok: false, error: "Access denied" }, { status: 403 });
  try {
    const parsed = incomeCreateSchema.parse(await req.json());
    const db = adminDb();
    const incomeId = await db.runTransaction(async (transaction) => {
      const now = FieldValue.serverTimestamp();
      const bankAccountId = String(parsed.bankAccountId || "").trim();
      const bankRef = bankAccountId ? db.collection("bank_accounts").doc(bankAccountId) : null;
      const bankSnap = bankRef ? await transaction.get(bankRef) : null;
      if (bankRef && !bankSnap?.exists) {
        throw new Error("Selected bank account was not found");
      }

      const incomeRef = db.collection(COLLECTION).doc();
      transaction.set(incomeRef, {
        ...parsed,
        transactionType: "income",
        voucherType: "receipt",
        createdBy: token.uid,
        createdAt: now,
        updatedAt: now
      });

      if (bankRef && bankSnap) {
        const currentBalance = Number(bankSnap.data()?.currentBalance ?? 0);
        transaction.update(bankRef, {
          currentBalance: currentBalance + parsed.amount,
          updatedAt: now
        });
        const bankTxnRef = db.collection("bank_transactions").doc();
        transaction.set(bankTxnRef, {
          accountId: bankAccountId,
          accountName: String(bankSnap.data()?.name || bankSnap.data()?.bankName || ""),
          type: "deposit",
          amount: parsed.amount,
          date: parsed.date,
          description: `Other Income · ${parsed.description}`,
          incomeId: incomeRef.id,
          source: "income",
          createdBy: token.uid,
          createdAt: now
        });
      }
      return incomeRef.id;
    });
    invalidateFinanceDashboardCache();
    await notifyManagementUpdate({
      title: "Income Recorded",
      body: `₹${Number(parsed.amount).toLocaleString("en-IN")} · ${parsed.description}`,
      category: "fees",
      soundType: "update",
      routeSuffix: "/finance"
    });
    return json({ ok: true, id: incomeId });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to record income";
    return json({ ok: false, error: message }, { status: 400 });
  }
}

