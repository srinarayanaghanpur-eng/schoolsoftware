"use client";

import { DatePicker } from "@/components/DatePicker";
import { PageHeader } from "@/components/PageHeader";
import OverlayPortal from "@/components/OverlayPortal";
import { usePopup } from "@/components/CenterPopup";
import { useAdminSession } from "@/components/AdminSessionContext";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";
import { formatLabel } from "@sri-narayana/shared";
import { Plus, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

type Vendor = { id: string; name: string; phone?: string; contact?: string };
type Purchase = { id: string; vendorName?: string; date: string; amount: number; amountPaid: number; status: "unpaid" | "partial" | "paid"; category?: string };
function inr(n: number) { return `₹${(n || 0).toLocaleString("en-IN")}`; }
const statusTone: Record<string, string> = { unpaid: "bg-[#ffebed] text-[#ed515d]", partial: "bg-[#fff4df] text-[#b8791a]", paid: "bg-[#e6f8ef] text-[#14a762]" };

export default function VendorsPage() {
  const { role, hasPermission: dynamicHasPermission } = useAdminSession();
  const canPay = dynamicHasPermission( "fees.approve");
  const popup = usePopup();
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [error, setError] = useState("");
  const [vForm, setVForm] = useState({ name: "", phone: "" });
  const [pForm, setPForm] = useState({ vendorId: "", date: new Date().toISOString().slice(0, 10), amount: "", category: "supplies" });
  const [showV, setShowV] = useState(false);
  const [showP, setShowP] = useState(false);
  const [savingV, setSavingV] = useState(false);
  const [savingP, setSavingP] = useState(false);
  const [payTarget, setPayTarget] = useState<Purchase | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState<"bank" | "cash" | "upi">("bank");
  const [paying, setPaying] = useState(false);

  async function load() {
    try {
      const [v, p] = await Promise.all([
        adminApiRequest<{ vendors: Vendor[] }>("/api/admin/finance/vendors"),
        adminApiRequest<{ purchases: Purchase[] }>("/api/admin/finance/purchases")
      ]);
      setVendors(v.vendors); setPurchases(p.purchases);
    } catch (e) { setError(e instanceof AdminApiError ? e.message : "Failed to load"); }
  }
  useEffect(() => { void load(); }, []);

  async function addVendor(e: FormEvent) {
    e.preventDefault();
    if (savingV) return;
    setSavingV(true);
    try {
      await adminApiRequest("/api/admin/finance/vendors", { method: "POST", body: JSON.stringify(vForm) });
      setVForm({ name: "", phone: "" });
      setShowV(false);
      popup.success("Vendor added");
      await load();
    } catch (e) { setError(e instanceof AdminApiError ? e.message : "Failed"); }
    finally { setSavingV(false); }
  }
  async function addPurchase(e: FormEvent) {
    e.preventDefault();
    if (savingP) return;
    setSavingP(true);
    try {
      await adminApiRequest("/api/admin/finance/purchases", { method: "POST", body: JSON.stringify({ ...pForm, amount: Number(pForm.amount) }) });
      setPForm({ ...pForm, amount: "" });
      setShowP(false);
      popup.success("Purchase bill recorded");
      await load();
    } catch (e) { setError(e instanceof AdminApiError ? e.message : "Failed"); }
    finally { setSavingP(false); }
  }
  async function submitPay(e: FormEvent) {
    e.preventDefault();
    if (!payTarget || paying) return;
    const amt = Number(payAmount);
    const maxPayable = Math.max(0, payTarget.amount - payTarget.amountPaid);
    if (!Number.isFinite(amt) || amt <= 0 || amt > maxPayable) {
      popup.error("Invalid amount", `Enter a positive amount up to ${inr(maxPayable)}.`);
      return;
    }
    setPaying(true);
    try {
      await adminApiRequest(`/api/admin/finance/purchases/${payTarget.id}/pay`, { method: "POST", body: JSON.stringify({ amount: amt, method: payMethod }) });
      popup.success("Vendor payout recorded", `${inr(amt)} paid via ${payMethod.toUpperCase()}.`);
      setPayTarget(null);
      setPayAmount("");
      await load();
    } catch (e) { setError(e instanceof AdminApiError ? e.message : "Failed"); }
    finally { setPaying(false); }
  }

  if (!dynamicHasPermission( "fees.view")) return <section className="p-7"><div className="card p-5 font-semibold text-[#ed515d]">Access denied.</div></section>;

  return (
    <>
      <PageHeader title="Vendors & Purchases" description="Manage vendors and pay purchase bills (payables)." />
      <section className="space-y-5 p-4 md:p-7">
        {error && <div className="card border-l-4 border-l-[#ed515d] p-4 text-sm font-semibold text-[#ed515d]">{error}</div>}

        <div className="grid gap-5 xl:grid-cols-[1fr_1.6fr]">
          <article className="card">
            <div className="flex items-center justify-between px-4 py-3"><h2 className="font-bold text-[#1f2136]">Vendors</h2><button className="btn-primary !px-2.5 !py-1.5 text-xs" onClick={() => setShowV((v) => !v)}>{showV ? <X size={14} /> : <Plus size={14} />}</button></div>
            {showV && (
              <form onSubmit={addVendor} className="space-y-2 border-t border-stone-100 p-4">
                <label className="block text-xs font-semibold text-[#5f6888]">Vendor Name *
                  <input className="field mt-1" placeholder="Vendor name" required value={vForm.name} onChange={(e) => setVForm({ ...vForm, name: e.target.value })} />
                </label>
                <label className="block text-xs font-semibold text-[#5f6888]">Phone
                  <input className="field mt-1" placeholder="Phone" value={vForm.phone} onChange={(e) => setVForm({ ...vForm, phone: e.target.value })} />
                </label>
                <button className="btn-primary w-full" disabled={savingV}>{savingV ? "Adding…" : "Add vendor"}</button>
              </form>
            )}
            <div className="divide-y divide-stone-100">
              {vendors.length === 0 ? <p className="px-4 py-6 text-center text-sm text-stone-400">No vendors</p> : vendors.map((v) => (<div key={v.id} className="px-4 py-3"><p className="font-semibold text-[#303247]">{v.name}</p>{v.phone && <p className="text-xs text-stone-400">{v.phone}</p>}</div>))}
            </div>
          </article>

          <article className="card overflow-x-auto">
            <div className="flex items-center justify-between px-4 py-3"><h2 className="font-bold text-[#1f2136]">Purchase bills</h2><button className="btn-primary !px-2.5 !py-1.5 text-xs" aria-label="Toggle purchase form" onClick={() => setShowP((v) => !v)} disabled={vendors.length === 0}>{showP ? <X size={14} /> : <Plus size={14} />}</button></div>
            {showP && (
              <form onSubmit={addPurchase} className="grid gap-3 border-t border-stone-100 p-4 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-[#5f6888]">Vendor *
                  <select className="field mt-1" required value={pForm.vendorId} onChange={(e) => setPForm({ ...pForm, vendorId: e.target.value })}><option value="">Select vendor</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
                </label>
                <label className="block text-xs font-semibold text-[#5f6888]">Amount (₹) *
                  <input className="field mt-1" type="number" min="1" placeholder="Amount ₹" required value={pForm.amount} onChange={(e) => setPForm({ ...pForm, amount: e.target.value })} />
                </label>
                <label className="block text-xs font-semibold text-[#5f6888]">Date
                  <div className="mt-1"><DatePicker value={pForm.date} onChange={(e) => setPForm({ ...pForm, date: e.target.value })} /></div>
                </label>
                <label className="block text-xs font-semibold text-[#5f6888]">Category
                  <input className="field mt-1" placeholder="Category" value={pForm.category} onChange={(e) => setPForm({ ...pForm, category: e.target.value })} />
                </label>
                <button className="btn-primary sm:col-span-2" disabled={savingP}>{savingP ? "Saving…" : "Add bill"}</button>
              </form>
            )}
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="bg-stone-50 text-xs uppercase text-stone-500"><tr><th className="px-4 py-3">Vendor</th><th className="px-4 py-3">Date</th><th className="px-4 py-3 text-right">Amount</th><th className="px-4 py-3 text-right">Paid</th><th className="px-4 py-3">Status</th><th className="px-4 py-3"></th></tr></thead>
              <tbody>
                {purchases.length === 0 ? <tr><td colSpan={6} className="px-4 py-8 text-center text-stone-400">No bills</td></tr> : purchases.map((p) => (
                  <tr key={p.id} className="border-t border-stone-100">
                    <td className="px-4 py-3">{p.vendorName}</td><td className="px-4 py-3 text-stone-500">{p.date}</td>
                    <td className="px-4 py-3 text-right font-semibold">{inr(p.amount)}</td><td className="px-4 py-3 text-right text-stone-600">{inr(p.amountPaid)}</td>
                    <td className="px-4 py-3"><span className={`rounded-full px-2 py-0.5 text-xs font-bold ${statusTone[p.status]}`}>{formatLabel(p.status)}</span></td>
                    <td className="px-4 py-3">{p.status !== "paid" && canPay && <button type="button" onClick={() => { setPayTarget(p); setPayAmount(String(Math.max(0, p.amount - p.amountPaid))); setPayMethod("bank"); }} className="rounded-lg bg-[#eef0ff] px-2.5 py-1 text-xs font-bold text-[#3033a1] hover:bg-[#e0e3ff]">Pay {inr(p.amount - p.amountPaid)}</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </article>
        </div>
      </section>

      {payTarget && (
        <OverlayPortal>
          <div className="fixed inset-0 z-[120] grid place-items-center bg-black/45 p-4 backdrop-blur-xs" onClick={() => !paying && setPayTarget(null)}>
            <form onSubmit={submitPay} className="card max-h-[90vh] w-full max-w-md overflow-y-auto space-y-4 p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
              <h3 className="text-lg font-extrabold text-foreground">Confirm Vendor Payout</h3>
              <p className="text-xs font-medium text-muted-foreground">
                {payTarget.vendorName || "Vendor"} · Bill Date {payTarget.date} · Balance {inr(payTarget.amount - payTarget.amountPaid)}
              </p>
              <label className="block text-xs font-bold text-foreground">
                Payout Amount (₹) *
                <input className="field mt-1" type="number" min="1" max={Math.max(1, payTarget.amount - payTarget.amountPaid)} required value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
              </label>
              <label className="block text-xs font-bold text-foreground">
                Payment Mode
                <select className="field mt-1" value={payMethod} onChange={(e) => setPayMethod(e.target.value as "bank" | "cash" | "upi")}>
                  <option value="bank">Bank Transfer</option>
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                </select>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" className="btn-secondary" onClick={() => setPayTarget(null)} disabled={paying}>Cancel</button>
                <button type="submit" className="btn-primary" disabled={paying}>{paying ? "Recording…" : "Confirm Payout"}</button>
              </div>
            </form>
          </div>
        </OverlayPortal>
      )}
    </>
  );
}
