"use client";

import { useEffect, useState } from "react";
import { useAuth } from "../../../../context/auth-context";
import { ApiError, apiGet } from "../../../../services/api";

type BalanceRow = { employee: { id: string; employeeCode: string; fullName: string; department: { name: string } | null }; year: number; balances: Array<{ leaveType: { id: string; name: string; code: string }; opening: number; credited: number; used: number; adjustment: number; available: number }> };
function currentYear() { return String(new Date().getUTCFullYear()); }
export default function LeaveBalancePage() {
  const { hasPermission } = useAuth();
  const [year, setYear] = useState(currentYear());
  const [rows, setRows] = useState<BalanceRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (!hasPermission("leave:read")) return; apiGet<BalanceRow[]>(`/api/leave/balances?year=${year}`).then(setRows).catch((cause) => setError(cause instanceof ApiError ? cause.message : "Could not load leave balances")); }, [year, hasPermission]);
  if (!hasPermission("leave:read")) return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm">You do not have permission to view leave balances.</section>;
  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="text-sm font-medium text-blue-700">Leave management</p><h1 className="mt-1 text-3xl font-semibold text-slate-900">Leave balance</h1><p className="mt-2 text-sm text-slate-500">Opening, credited, used and available leave by employee.</p></div><label className="text-sm font-medium">Year<input className="ml-2 rounded-lg border border-slate-300 px-3 py-2" type="number" min={2000} max={2100} value={year} onChange={(event) => setYear(event.target.value)} /></label></div>
      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      <section className="space-y-4">{rows.map((row) => <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" key={row.employee.id}><div className="flex items-start justify-between"><div><p className="font-semibold">{row.employee.fullName}</p><p className="text-xs text-slate-500">{row.employee.employeeCode} · {row.employee.department?.name ?? "Unassigned"}</p></div><span className="text-sm text-slate-400">{row.year}</span></div><div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{row.balances.map((balance) => <div className="rounded-xl border border-slate-200 p-4" key={balance.leaveType.id}><p className="text-sm font-semibold">{balance.leaveType.name} <span className="text-xs text-slate-400">{balance.leaveType.code}</span></p><div className="mt-3 grid grid-cols-2 gap-2 text-xs text-slate-500"><span>Opening {balance.opening}</span><span>Credited {balance.credited}</span><span>Used {balance.used}</span><span>Adjustment {balance.adjustment}</span></div><p className="mt-3 text-lg font-semibold text-blue-700">{balance.available} available</p></div>)}</div></article>)}</section>
    </div>
  );
}
