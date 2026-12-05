"use client";

import { useEffect, useState } from "react";
import { useAuth } from "../../../../context/auth-context";
import { ApiError, apiGet } from "../../../../services/api";

type Overtime = { id: string; employee: { employeeCode: string; fullName: string }; overtimeDate: string; requestedMinutes: number; approvedMinutes: number; multiplier: number; status: string };
function currentMonth() { return new Date().toISOString().slice(0,7); }
export default function OvertimeDashboardPage() {
  const { hasPermission } = useAuth();
  const [month, setMonth] = useState(currentMonth());
  const [summary, setSummary] = useState<{ totals: { requestedMinutes: number; approvedMinutes: number; payableMinutes: number }; requests: Overtime[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (!hasPermission("overtime:read")) return; apiGet<{ month: string; totals: { requestedMinutes: number; approvedMinutes: number; payableMinutes: number }; requests: Overtime[] }>(`/api/overtime/summary?month=${month}`).then((result) => setSummary({ totals: result.totals, requests: result.requests })).catch((cause) => setError(cause instanceof ApiError ? cause.message : "Could not load overtime summary")); }, [month, hasPermission]);
  if (!hasPermission("overtime:read")) return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm">You do not have permission to view overtime.</section>;
  const totals = summary?.totals;
  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="text-sm font-medium text-blue-700">Overtime</p><h1 className="mt-1 text-3xl font-semibold text-slate-900">Overtime dashboard</h1><p className="mt-2 text-sm text-slate-500">Monthly requested, approved and payable overtime minutes.</p></div><label className="text-sm font-medium">Month<input className="ml-2 rounded-lg border border-slate-300 px-3 py-2" type="month" value={month} onChange={(event) => setMonth(event.target.value)} /></label></div>
      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      <section className="grid gap-4 sm:grid-cols-3"><article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">Requested</p><p className="mt-2 text-3xl font-semibold">{totals?.requestedMinutes ?? 0}m</p></article><article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">Approved</p><p className="mt-2 text-3xl font-semibold">{totals?.approvedMinutes ?? 0}m</p></article><article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">Payable with multipliers</p><p className="mt-2 text-3xl font-semibold text-blue-700">{totals?.payableMinutes ?? 0}m</p></article></section>
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-5 py-3">Employee</th><th className="px-5 py-3">Date</th><th className="px-5 py-3">Requested</th><th className="px-5 py-3">Approved</th><th className="px-5 py-3">Multiplier</th><th className="px-5 py-3">Status</th></tr></thead><tbody className="divide-y divide-slate-100">{summary?.requests.map((row) => <tr key={row.id}><td className="px-5 py-4"><p className="font-medium">{row.employee.fullName}</p><p className="text-xs text-slate-500">{row.employee.employeeCode}</p></td><td className="px-5 py-4">{row.overtimeDate.slice(0,10)}</td><td className="px-5 py-4">{row.requestedMinutes}m</td><td className="px-5 py-4">{row.approvedMinutes}m</td><td className="px-5 py-4">{row.status === "APPROVED" ? `${row.multiplier}x` : "—"}</td><td className="px-5 py-4">{row.status}</td></tr>)}</tbody></table></div>{!summary?.requests.length && <p className="px-5 py-12 text-center text-sm text-slate-500">No overtime records for this month.</p>}</section>
    </div>
  );
}
