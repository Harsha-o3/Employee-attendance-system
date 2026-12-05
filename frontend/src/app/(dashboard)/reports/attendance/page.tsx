"use client";

import { useEffect, useState } from "react";
import { ReportExportButtons } from "../../../../components/reports/report-export-buttons";
import { useAuth } from "../../../../context/auth-context";
import { ApiError, apiGet } from "../../../../services/api";

type AttendanceTotals = { present: number; absent: number; halfDay: number; late: number; leave: number; holiday: number; weekOff: number; workedMinutes: number; overtimeMinutes: number };
type AttendanceReport = {
  month: string;
  workingDays: number;
  summary: AttendanceTotals;
  employees: Array<{ id: string; employeeCode: string; fullName: string; department: string; employmentCategory: string; workingDays: number; totals: AttendanceTotals }>;
};
const currentMonth = () => new Date().toISOString().slice(0, 7);
const duration = (minutes: number) => `${Math.floor(minutes / 60)}h ${minutes % 60}m`;

export default function AttendanceReportPage() {
  const { hasPermission } = useAuth();
  const [month, setMonth] = useState(currentMonth());
  const [report, setReport] = useState<AttendanceReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!hasPermission("reports:read")) return;
    let active = true;
    setLoading(true); setError(null);
    apiGet<AttendanceReport>(`/api/reports/attendance?month=${encodeURIComponent(month)}`)
      .then((value) => { if (active) setReport(value); })
      .catch((cause) => { if (active) setError(cause instanceof ApiError ? cause.message : "Could not load attendance report."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [hasPermission, month]);
  if (!hasPermission("reports:read")) return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm">You do not have permission to view reports.</section>;
  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="text-sm font-medium text-blue-700">Reports</p><h1 className="mt-1 text-3xl font-semibold text-slate-900">Monthly attendance report</h1><p className="mt-2 text-sm text-slate-500">Attendance status, worked time and overtime totals by employee.</p></div><div className="flex flex-wrap items-end gap-3"><label className="text-sm font-medium">Month<input className="mt-1 block rounded-lg border border-slate-300 px-3 py-2" type="month" value={month} onChange={(event) => setMonth(event.target.value)} /></label><ReportExportButtons href={`/api/reports/attendance/export?month=${encodeURIComponent(month)}`} /></div></div>
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {report && <section className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6">{[["Employees", report.employees.length], ["Present", report.summary.present], ["Absent", report.summary.absent], ["Late", report.summary.late], ["Worked", duration(report.summary.workedMinutes)], ["Overtime", duration(report.summary.overtimeMinutes)]].map(([label, value]) => <article className="rounded-xl border border-slate-200 bg-white p-4" key={label}><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-xl font-semibold">{value}</p></article>)}</section>}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="overflow-x-auto"><table className="w-full min-w-[1150px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Employee</th><th className="px-4 py-3">Department</th><th className="px-4 py-3">Category</th><th className="px-4 py-3">Work days</th><th className="px-4 py-3">Present</th><th className="px-4 py-3">Absent</th><th className="px-4 py-3">Half day</th><th className="px-4 py-3">Late</th><th className="px-4 py-3">Leave</th><th className="px-4 py-3">Worked</th><th className="px-4 py-3">Overtime</th></tr></thead><tbody className="divide-y divide-slate-100">{loading ? <tr><td className="px-4 py-12 text-center text-slate-500" colSpan={11}>Loading report...</td></tr> : report?.employees.map((employee) => <tr key={employee.id}><td className="px-4 py-3"><p className="font-medium">{employee.fullName}</p><p className="text-xs text-slate-500">{employee.employeeCode}</p></td><td className="px-4 py-3">{employee.department}</td><td className="px-4 py-3">{employee.employmentCategory.replace("_", " ")}</td><td className="px-4 py-3">{employee.workingDays}</td><td className="px-4 py-3 text-emerald-700">{employee.totals.present}</td><td className="px-4 py-3 text-red-700">{employee.totals.absent}</td><td className="px-4 py-3">{employee.totals.halfDay}</td><td className="px-4 py-3">{employee.totals.late}</td><td className="px-4 py-3">{employee.totals.leave}</td><td className="px-4 py-3">{duration(employee.totals.workedMinutes)}</td><td className="px-4 py-3">{duration(employee.totals.overtimeMinutes)}</td></tr>)}</tbody></table></div>{!loading && !report?.employees.length && <p className="px-5 py-10 text-center text-sm text-slate-500">No employee records found for this report.</p>}</section>
    </div>
  );
}
