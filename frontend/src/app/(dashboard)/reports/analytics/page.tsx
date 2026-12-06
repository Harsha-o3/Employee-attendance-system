"use client";

import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ReportExportButtons } from "../../../../components/reports/report-export-buttons";
import { useAuth } from "../../../../context/auth-context";
import { ApiError, apiGet } from "../../../../services/api";

type Analytics = {
  month: string;
  totalEmployees: number;
  departmentDistribution: Array<{ department: string; total: number; onRole: number; offRole: number }>;
  genderDistribution: Array<{ gender: string; count: number }>;
  attendanceSummary: { present: number; absent: number; halfDay: number; late: number; leave: number; holiday: number; weekOff: number; workedMinutes: number; overtimeMinutes: number };
  shiftDistribution: Array<{ shift: string; records: number; late: number; overtimeMinutes: number }>;
};

const chartColors = [
  "var(--hrms-primary)",
  "var(--hrms-secondary)",
  "var(--hrms-green-400)",
  "var(--hrms-green-300)",
  "var(--hrms-green-200)",
  "var(--hrms-green-500)"
];
const genderName: Record<string, string> = { MALE: "Male", FEMALE: "Female", OTHER: "Other", PREFER_NOT_TO_DISCLOSE: "Prefer not to disclose" };
const currentMonth = () => new Date().toISOString().slice(0, 7);

export default function ReportsAnalyticsPage() {
  const { hasPermission } = useAuth();
  const [month, setMonth] = useState(currentMonth());
  const [data, setData] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!hasPermission("reports:read")) return;
    let active = true;
    setLoading(true);
    setError(null);
    apiGet<Analytics>(`/api/reports/analytics?month=${encodeURIComponent(month)}`)
      .then((report) => { if (active) setData(report); })
      .catch((cause) => { if (active) setError(cause instanceof ApiError ? cause.message : "Could not load workforce analytics."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [hasPermission, month]);

  if (!hasPermission("reports:read")) return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm">You do not have permission to view workforce reports.</section>;

  const statusData = data ? [
    { status: "Present", count: data.attendanceSummary.present, color: "var(--hrms-status-present)" },
    { status: "Late", count: data.attendanceSummary.late, color: "var(--hrms-status-late)" },
    { status: "Absent", count: data.attendanceSummary.absent, color: "var(--hrms-status-absent)" },
    { status: "Half day", count: data.attendanceSummary.halfDay, color: "var(--hrms-secondary)" },
    { status: "Leave", count: data.attendanceSummary.leave, color: "var(--hrms-status-leave)" },
    { status: "Holiday", count: data.attendanceSummary.holiday, color: "var(--hrms-status-holiday)" },
    { status: "Week off", count: data.attendanceSummary.weekOff, color: "var(--hrms-status-week-off)" }
  ] : [];
  const genderData = data?.genderDistribution.map((item) => ({ name: genderName[item.gender] ?? item.gender, value: item.count })) ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div><p className="text-sm font-medium text-blue-700">Reports &amp; workforce</p><h1 className="mt-1 text-3xl font-semibold text-slate-900">Workforce analytics</h1><p className="mt-2 text-sm text-slate-500">Department headcount, gender distribution, attendance and shift trends.</p></div>
        <div className="flex flex-wrap items-end gap-3"><label className="text-sm font-medium text-slate-700">Attendance month<input className="mt-1 block rounded-lg border border-slate-300 px-3 py-2" type="month" value={month} onChange={(event) => setMonth(event.target.value)} /></label><ReportExportButtons href={`/api/reports/analytics/export?month=${encodeURIComponent(month)}`} /></div>
      </div>
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {loading ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((item) => <div className="h-28 animate-pulse rounded-2xl bg-slate-200" key={item} />)}</div> : data && <>
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[["Active employees", data.totalEmployees], ["Present", data.attendanceSummary.present], ["Late", data.attendanceSummary.late], ["Overtime", `${Math.floor(data.attendanceSummary.overtimeMinutes / 60)}h ${data.attendanceSummary.overtimeMinutes % 60}m`]].map(([label, value]) => <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" key={label}><p className="text-sm text-slate-500">{label}</p><p className="mt-2 text-3xl font-semibold text-slate-900">{value}</p></article>)}
        </section>
        <section className="grid gap-5 xl:grid-cols-2">
          <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="font-semibold">Active employees by department</h2><div className="mt-4 h-72">{data.departmentDistribution.length ? <ResponsiveContainer width="100%" height="100%"><BarChart data={data.departmentDistribution}><CartesianGrid stroke="var(--hrms-border)" strokeDasharray="3 3" /><XAxis dataKey="department" tick={{ fill: "var(--hrms-muted)", fontSize: 11 }} /><YAxis allowDecimals={false} tick={{ fill: "var(--hrms-muted)" }} /><Tooltip /><Legend /><Bar dataKey="onRole" name="On-role" fill="var(--hrms-primary)" radius={[4, 4, 0, 0]} /><Bar dataKey="offRole" name="Off-role" fill="var(--hrms-secondary)" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer> : <p className="grid h-full place-items-center text-sm text-slate-500">No department data available.</p>}</div></article>
          <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="font-semibold">Gender distribution</h2><div className="mt-4 h-72">{genderData.some((item) => item.value > 0) ? <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={genderData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={95} label>{genderData.map((item, index) => <Cell fill={chartColors[index % chartColors.length]} key={item.name} />)}</Pie><Tooltip /><Legend /></PieChart></ResponsiveContainer> : <p className="grid h-full place-items-center text-sm text-slate-500">No employee data available.</p>}</div></article>
          <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="font-semibold">Monthly attendance status</h2><div className="mt-4 h-72"><ResponsiveContainer width="100%" height="100%"><BarChart data={statusData}><CartesianGrid stroke="var(--hrms-border)" strokeDasharray="3 3" /><XAxis dataKey="status" tick={{ fill: "var(--hrms-muted)", fontSize: 11 }} /><YAxis allowDecimals={false} tick={{ fill: "var(--hrms-muted)" }} /><Tooltip /><Bar dataKey="count" name="Records" radius={[4, 4, 0, 0]}>{statusData.map((item) => <Cell fill={item.color} key={item.status} />)}</Bar></BarChart></ResponsiveContainer></div></article>
          <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="font-semibold">Attendance records by shift</h2><div className="mt-4 h-72">{data.shiftDistribution.length ? <ResponsiveContainer width="100%" height="100%"><BarChart data={data.shiftDistribution}><CartesianGrid stroke="var(--hrms-border)" strokeDasharray="3 3" /><XAxis dataKey="shift" tick={{ fill: "var(--hrms-muted)", fontSize: 11 }} /><YAxis allowDecimals={false} tick={{ fill: "var(--hrms-muted)" }} /><Tooltip /><Legend /><Bar dataKey="records" name="Records" fill="var(--hrms-primary)" radius={[4, 4, 0, 0]} /><Bar dataKey="late" name="Late" fill="var(--hrms-status-late)" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer> : <p className="grid h-full place-items-center text-sm text-slate-500">No shift attendance for this month.</p>}</div></article>
        </section>
      </>}
    </div>
  );
}
