"use client";

import { useEffect, useState } from "react";
import { useAuth } from "../../../../context/auth-context";
import { ApiError, apiGet } from "../../../../services/api";

type HistoryRow = { id: string; employee: { id: string; employeeCode: string; fullName: string }; previousShift: { name: string; code: string; color: string } | null; newShift: { name: string; code: string; color: string } | null; effectiveDate: string; reason: string; createdAt: string };

export default function ShiftChangeHistoryPage() {
  const { hasPermission } = useAuth();
  const [rows, setRows] = useState<HistoryRow[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setError(null);
    try { setRows(await apiGet<HistoryRow[]>(`/api/shifts/history${search ? `?search=${encodeURIComponent(search)}` : ""}`)); }
    catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not load shift history."); }
  }
  useEffect(() => { if (hasPermission("shifts:read")) void load(); }, [hasPermission]);
  if (!hasPermission("shifts:read")) return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm">You do not have permission to view shift history.</section>;

  return (
    <div className="space-y-6">
      <div><p className="text-sm font-medium text-blue-700">Shifts</p><h1 className="mt-1 text-3xl font-semibold text-slate-900">Shift change history</h1><p className="mt-2 text-sm text-slate-500">Review previous and new shift assignments over time.</p></div>
      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      <form className="flex gap-3" onSubmit={(event) => { event.preventDefault(); void load(); }}><input className="flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-sm" placeholder="Search employee name or ID" value={search} onChange={(event) => setSearch(event.target.value)} /><button className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold" type="submit">Search</button></form>
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-5 py-3">Employee</th><th className="px-5 py-3">Previous shift</th><th className="px-5 py-3">New shift</th><th className="px-5 py-3">Effective date</th><th className="px-5 py-3">Reason</th></tr></thead><tbody className="divide-y divide-slate-100">{rows.map((row) => <tr key={row.id}><td className="px-5 py-4"><p className="font-medium">{row.employee.fullName}</p><p className="text-xs text-slate-500">{row.employee.employeeCode}</p></td><td className="px-5 py-4">{row.previousShift ? <span className="rounded-full px-2.5 py-1 text-xs" style={{ backgroundColor: `${row.previousShift.color}18`, color: row.previousShift.color }}>{row.previousShift.code}</span> : "—"}</td><td className="px-5 py-4"><span className="rounded-full px-2.5 py-1 text-xs font-semibold text-white" style={{ backgroundColor: row.newShift?.color ?? "var(--hrms-muted)" }}>{row.newShift?.code ?? "Unknown"}</span></td><td className="px-5 py-4">{row.effectiveDate.slice(0, 10)}</td><td className="px-5 py-4 text-slate-600">{row.reason}</td></tr>)}</tbody></table></div>{!rows.length && <p className="px-5 py-12 text-center text-sm text-slate-500">No shift changes recorded.</p>}</section>
    </div>
  );
}
