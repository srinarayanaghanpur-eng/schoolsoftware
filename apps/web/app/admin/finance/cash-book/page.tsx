"use client";

import { PageHeader } from "@/components/PageHeader";
import { DateRangeFilter } from "@/components/DateRangeFilter";
import { useAdminSession } from "@/components/AdminSessionContext";
import { AdminApiError, adminApiRequest } from "@/lib/adminApiClient";
import { formatLabel } from "@sri-narayana/shared";
import { useEffect, useState } from "react";

type Entry = { date: string; type: "income" | "expense"; category: string; description: string; amount: number; balance: number; source: string };

function inr(n: number) { return `₹${(n || 0).toLocaleString("en-IN")}`; }

export default function CashBookPage() {
  const { role, hasPermission: dynamicHasPermission } = useAdminSession();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [closing, setClosing] = useState(0);
  const [loading, setLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [error, setError] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  async function load(range = { from, to }) {
    setLoading(true);
    try {
      const q = new URLSearchParams(); if (range.from) q.set("from", range.from); if (range.to) q.set("to", range.to);
      const r = await adminApiRequest<{ entries: Entry[]; closingBalance: number }>(`/api/admin/finance/cash-book?${q}`);
      setEntries(r.entries); setClosing(r.closingBalance); setHasLoaded(true);
    } catch (e) { setError(e instanceof AdminApiError ? e.message : "Failed to load"); }
    finally { setLoading(false); }
  }

  if (!dynamicHasPermission( "fees.view")) return <section className="p-7"><div className="card p-5 font-semibold text-[#ed515d]">Access denied.</div></section>;

  const totalIn = entries.filter((e) => e.type === "income").reduce((s, e) => s + e.amount, 0);
  const totalOut = entries.filter((e) => e.type === "expense").reduce((s, e) => s + e.amount, 0);

  return (
    <>
      <PageHeader title="Cash Book" description="All cash transactions with running balance." />
      <section className="space-y-4 p-4 md:p-7">
        {error && <div className="card border-l-4 border-l-[#ed515d] p-4 text-sm font-semibold text-[#ed515d]">{error}</div>}

        <DateRangeFilter
          from={from}
          to={to}
          onChange={({ from, to }) => { setFrom(from); setTo(to); }}
          onApply={load}
          loading={loading}
          rightSlot={<span className="text-sm font-bold text-[#1f2136]">Closing balance: <span className={closing >= 0 ? "text-[#14a762]" : "text-[#ed515d]"}>{inr(closing)}</span></span>}
        />

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="card p-4"><p className="text-sm font-semibold text-[#7d86a8]">Total Cash In</p><p className="text-2xl font-extrabold text-[#14a762]">{inr(totalIn)}</p></div>
          <div className="card p-4"><p className="text-sm font-semibold text-[#7d86a8]">Total Cash Out</p><p className="text-2xl font-extrabold text-[#ed515d]">{inr(totalOut)}</p></div>
          <div className="card p-4"><p className="text-sm font-semibold text-[#7d86a8]">Net Cash Flow</p><p className={`text-2xl font-extrabold ${closing >= 0 ? "text-[#14a762]" : "text-[#ed515d]"}`}>{inr(totalIn - totalOut)}</p></div>
        </div>

        {/* Mobile: cash entry cards */}
        <div className="space-y-3 md:hidden">
          {loading ? (
            <div className="card p-8 text-center text-sm text-stone-400">Loading…</div>
          ) : !hasLoaded ? (
            <div className="card p-8 text-center text-sm text-stone-400">Select date range and click <b>Apply</b> to load Cash Book entries.</div>
          ) : entries.length === 0 ? (
            <div className="card p-8 text-center text-sm text-stone-400">No cash transactions</div>
          ) : entries.map((e, i) => (
            <div key={i} className="card p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[#303247]">{e.description || e.category}</p>
                  <p className="mt-0.5 text-xs font-medium text-stone-500">{e.date} · {formatLabel(e.source)}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${e.type === "income" ? "bg-[#e6f8ef] text-[#14a762]" : "bg-[#ffebed] text-[#ed515d]"}`}>{e.type}</span>
              </div>
              <div className="mt-3 flex items-end justify-between">
                <span className={`text-lg font-extrabold ${e.type === "income" ? "text-[#14a762]" : "text-[#ed515d]"}`}>{e.type === "income" ? "+" : "−"}{inr(e.amount)}</span>
                <span className="text-xs font-semibold text-stone-500">Bal: {inr(e.balance)}</span>
              </div>
            </div>
          ))}
        </div>

        {/* Desktop / tablet: table */}
        <div className="card hidden overflow-x-auto md:block">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="bg-stone-50 text-xs uppercase text-stone-500"><tr><th className="px-4 py-3">Date</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Description</th><th className="px-4 py-3">Source</th><th className="px-4 py-3 text-right">Amount</th><th className="px-4 py-3 text-right">Balance</th></tr></thead>
            <tbody>
              {loading ? <tr><td colSpan={6} className="px-4 py-8 text-center text-stone-400">Loading…</td></tr>
              : !hasLoaded ? <tr><td colSpan={6} className="px-4 py-8 text-center text-stone-400">Select date range and click Apply to load Cash Book entries.</td></tr>
              : entries.length === 0 ? <tr><td colSpan={6} className="px-4 py-8 text-center text-stone-400">No cash transactions</td></tr>
              : entries.map((e, i) => (
                <tr key={i} className="border-t border-stone-100">
                  <td className="px-4 py-3 text-stone-500">{e.date}</td>
                  <td className="px-4 py-3"><span className={`rounded-full px-2 py-0.5 text-xs font-bold ${e.type === "income" ? "bg-[#e6f8ef] text-[#14a762]" : "bg-[#ffebed] text-[#ed515d]"}`}>{e.type}</span></td>
                  <td className="px-4 py-3">{e.description || e.category}</td>
                  <td className="px-4 py-3 capitalize text-stone-500">{e.source}</td>
                  <td className={`px-4 py-3 text-right font-semibold ${e.type === "income" ? "text-[#14a762]" : "text-[#ed515d]"}`}>{e.type === "income" ? "+" : "−"}{inr(e.amount)}</td>
                  <td className="px-4 py-3 text-right text-stone-600">{inr(e.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
