"use client";

import { useEffect, useState } from "react";
import { ReportExportButtons } from "../../../../components/reports/report-export-buttons";
import { useAuth } from "../../../../context/auth-context";
import { ApiError, apiGet } from "../../../../services/api";

type ExitReport = { from: string; to: string; total: number; exits: Array<{ id: string; exitDate: string; reason: string; notes: string | null; employee: { employeeCode: string; fullName: string; gender: string; employmentCategory: string; department: string } }> };
const today = new Date().toISOString().slice(0, 10);
const beginningOfYear = `${today.slice(0, 4)}-01-01`;

export default function ExitReportsPage() {
  const { hasPermission } = useAuth();
  const [from, setFrom] = useState(beginningOfYear);
  const [to, setTo] = useState(today);
  const [report, setReport] = useState<ExitReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!hasPermission("reports:read")) return;
    let active = true;
    setLoading(true); setError(null);
    apiGet<ExitReport>(`/api/reports/exits?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`)
      .then((value) => { if (active) setReport(value); })
      .catch((cause) => { if (active) setError(cause instanceof ApiError ? cause.message : "Could not load employee exit report."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [from, hasPermission, to]);
  if (!hasPermission("reports:read")) return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm">You do not have permission to view reports.</section>;
  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 xl:flex-row xl:items-end"><div><p className="text-sm font-medium text-blue-700">Reports</p><h1 className="mt-1 text-3xl font-semibold text-slate-900">Employee exit report</h1><p className="mt-2 text-sm text-slate-500">Exit history grouped by date range, department and employee category.</p></div><div className="flex flex-wrap items-end gap-3"><label className="text-sm font-medium">From<input className="mt-1 block rounded-lg border border-slate-300 px-3 py-2" type="date" value={from} max={to} onChange={(event) => setFrom(event.target.value)} /></label><label className="text-sm font-medium">To<input className="mt-1 block rounded-lg border border-slate-300 px-3 py-2" type="date" value={to} min={from} onChange={(event) => setTo(event.target.value)} /></label><ReportExportButtons href={`/api/reports/exits/export?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`} /></div></div>
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      <article className="w-fit rounded-xl border border-slate-200 bg-white px-5 py-4"><p className="text-sm text-slate-500">Exits in selected period</p><p className="mt-1 text-2xl font-semibold">{report?.total ?? (loading ? "…" : 0)}</p></article>
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-5 py-3">Exit date</th><th className="px-5 py-3">Employee</th><th className="px-5 py-3">Department</th><th className="px-5 py-3">Category</th><th className="px-5 py-3">Reason</th><th className="px-5 py-3">Notes</th></tr></thead><tbody className="divide-y divide-slate-100">{loading ? <tr><td className="px-5 py-12 text-center text-slate-500" colSpan={6}>Loading report...</td></tr> : report?.exits.map((exit) => <tr key={exit.id}><td className="whitespace-nowrap px-5 py-4">{exit.exitDate}</td><td className="px-5 py-4"><p className="font-medium">{exit.employee.fullName}</p><p className="text-xs text-slate-500">{exit.employee.employeeCode}</p></td><td className="px-5 py-4">{exit.employee.department}</td><td className="px-5 py-4">{exit.employee.employmentCategory.replace("_", " ")}</td><td className="px-5 py-4">{exit.reason}</td><td className="max-w-xs px-5 py-4 text-slate-500">{exit.notes || "—"}</td></tr>)}</tbody></table></div>{!loading && !report?.exits.length && <p className="px-5 py-10 text-center text-sm text-slate-500">No exits found in this date range.</p>}</section>
    </div>
  );
}
