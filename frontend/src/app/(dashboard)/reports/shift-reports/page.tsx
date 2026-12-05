"use client";

import { useEffect, useState } from "react";
import { ReportExportButtons } from "../../../../components/reports/report-export-buttons";
import { useAuth } from "../../../../context/auth-context";
import { ApiError, apiGet } from "../../../../services/api";

type ShiftReport = { month: string; summary: { records: number; late: number; absent: number; workedMinutes: number; overtimeMinutes: number }; shifts: Array<{ shiftId: string | null; shift: string; code: string; employeeCount: number; records: number; late: number; absent: number; workedMinutes: number; overtimeMinutes: number }> };
const currentMonth = () => new Date().toISOString().slice(0, 7);
const hours = (minutes: number) => `${Math.floor(minutes / 60)}h ${minutes % 60}m`;

export default function ShiftReportsPage() {
  const { hasPermission } = useAuth();
  const [month, setMonth] = useState(currentMonth());
  const [report, setReport] = useState<ShiftReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!hasPermission("reports:read")) return;
    let active = true;
    setLoading(true); setError(null);
    apiGet<ShiftReport>(`/api/reports/shifts?month=${encodeURIComponent(month)}`)
      .then((value) => { if (active) setReport(value); })
      .catch((cause) => { if (active) setError(cause instanceof ApiError ? cause.message : "Could not load shift report."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [hasPermission, month]);
  if (!hasPermission("reports:read")) return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm">You do not have permission to view reports.</section>;
  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="text-sm font-medium text-blue-700">Reports</p><h1 className="mt-1 text-3xl font-semibold text-slate-900">Shift report</h1><p className="mt-2 text-sm text-slate-500">Shift-level headcount, attendance, lateness and overtime totals.</p></div><div className="flex flex-wrap items-end gap-3"><label className="text-sm font-medium">Month<input className="mt-1 block rounded-lg border border-slate-300 px-3 py-2" type="month" value={month} onChange={(event) => setMonth(event.target.value)} /></label><ReportExportButtons href={`/api/reports/shifts/export?month=${encodeURIComponent(month)}`} /></div></div>
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">{[["Employees", report?.shifts.reduce((sum, shift) => sum + shift.employeeCount, 0) ?? 0], ["Records", report?.summary.records ?? 0], ["Late", report?.summary.late ?? 0], ["Worked", hours(report?.summary.workedMinutes ?? 0)], ["Overtime", hours(report?.summary.overtimeMinutes ?? 0)]].map(([label, value]) => <article className="rounded-xl border border-slate-200 bg-white p-4" key={label}><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-xl font-semibold">{value}</p></article>)}</section>
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-5 py-3">Shift</th><th className="px-5 py-3">Employees</th><th className="px-5 py-3">Records</th><th className="px-5 py-3">Late</th><th className="px-5 py-3">Absent</th><th className="px-5 py-3">Worked</th><th className="px-5 py-3">Overtime</th></tr></thead><tbody className="divide-y divide-slate-100">{loading ? <tr><td className="px-5 py-12 text-center text-slate-500" colSpan={7}>Loading report...</td></tr> : report?.shifts.map((shift) => <tr key={shift.shiftId ?? "unassigned"}><td className="px-5 py-4"><p className="font-medium">{shift.shift}</p><p className="text-xs text-slate-500">{shift.code || "No shift assigned"}</p></td><td className="px-5 py-4">{shift.employeeCount}</td><td className="px-5 py-4">{shift.records}</td><td className="px-5 py-4">{shift.late}</td><td className="px-5 py-4">{shift.absent}</td><td className="px-5 py-4">{hours(shift.workedMinutes)}</td><td className="px-5 py-4">{hours(shift.overtimeMinutes)}</td></tr>)}</tbody></table></div>{!loading && !report?.shifts.length && <p className="px-5 py-10 text-center text-sm text-slate-500">No shifts are configured.</p>}</section>
    </div>
  );
}
