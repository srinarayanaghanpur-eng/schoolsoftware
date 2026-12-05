import { FieldValue } from "firebase-admin/firestore";
import { bankTxnSchema } from "@sri-narayana/shared";
import { adminDb } from "@/lib/firebaseAdmin";
import { requirePermission, serializeDoc, json } from "@/lib/apiUtils";
import { invalidateFinanceDashboardCache } from "@/lib/financeDashboardCache";

// GET — transactions for an account.
export async function GET(req: Request, { params }: { params: { id: string } }) {
  const token = await requirePermission(req, "fees.view");
  if (!token) return json({ ok: false, error: "Access denied" }, { status: 403 });
  const snap = await adminDb().collection("bank_transactions").where("accountId", "==", params.id).limit(500).get();
  const transactions = snap.docs.map((d) => serializeDoc(d)).sort((a, b) => String(b.date ?? "").localeCompare(String(a.date ?? "")));
  return json({ ok: true, transactions });
}

// POST — deposit / withdrawal / transfer. Atomically updates account balance(s).
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const token = await requirePermission(req, "fees.create");
  if (!token) return json({ ok: false, error: "Access denied" }, { status: 403 });

  try {
    const txn = bankTxnSchema.parse(await req.json());
    const db = adminDb();
    const accRef = db.collection("bank_accounts").doc(params.id);

    const txnId = await db.runTransaction(async (transaction) => {
      const accSnap = await transaction.get(accRef);
      if (!accSnap.exists) throw new Error("Account not found");

      let toRef: FirebaseFirestore.DocumentReference | null = null;
      let toSnap: FirebaseFirestore.DocumentSnapshot | null = null;
      if (txn.type === "transfer") {
        if (!txn.toAccountId) throw new Error("toAccountId required for transfer");
        toRef = db.collection("bank_accounts").doc(txn.toAccountId);
        toSnap = await transaction.get(toRef);
        if (!toSnap.exists) throw new Error("Destination account not found");
      }

      const now = FieldValue.serverTimestamp();
      const bal = Number(accSnap.data()?.currentBalance ?? 0);

      if (txn.type === "deposit") {
        transaction.update(accRef, { currentBalance: bal + txn.amount, updatedAt: now });
      } else if (txn.type === "withdrawal") {
        transaction.update(accRef, { currentBalance: bal - txn.amount, updatedAt: now });
      } else if (toRef && toSnap) {
        transaction.update(accRef, { currentBalance: bal - txn.amount, updatedAt: now });
        const toBal = Number(toSnap.data()?.currentBalance ?? 0);
        transaction.update(toRef, { currentBalance: toBal + txn.amount, updatedAt: now });
      }

      const txnRef = db.collection("bank_transactions").doc();
      transaction.set(txnRef, {
        ...txn,
        accountId: params.id,
        accountName: String(accSnap.data()?.name || accSnap.data()?.bankName || ""),
        source: "banking",
        createdBy: token.uid,
        createdAt: now
      });
      return txnRef.id;
    });

    invalidateFinanceDashboardCache();
    return json({ ok: true, id: txnId });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to record transaction";
    const status = message.includes("not found") ? 404 : 400;
    return json({ ok: false, error: message }, { status });
  }
}

