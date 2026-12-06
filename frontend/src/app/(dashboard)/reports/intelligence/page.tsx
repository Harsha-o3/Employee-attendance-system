"use client";

import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useAuth } from "../../../../context/auth-context";
import { ApiError, apiGet } from "../../../../services/api";

type Intelligence = {
  generatedAt: string;
  methodology: { name: string; anomalyRule: string; absenceDefinition: string; limitation: string };
  dataCoverage: { months: string[]; employees: number; attendanceRecords: number; latestCompletedMonth: string | null; latestMonthRecordedShifts: number };
  attendanceAnomalies: Array<{
    employeeId: string; employeeCode: string; employeeName: string; department: string; month: string;
    scheduledShifts: number; absences: number; absenteeismRate: number;
    departmentBaselineRate: number; deviationPercentagePoints: number;
  }>;
  absenteeismTrends: Array<{ month: string; recordedShifts: number; absent: number; absenteeismRate: number | null }>;
  departmentAnalysis: Array<{
    department: string; headcount: number; recordedShifts: number; absences: number;
    absenteeismRate: number | null; lateArrivals: number; forecastAbsenteeismRate: number | null;
    predictedUnavailableEmployees: number | null; shortageRisk: string;
    monthlyTrend: Array<{ month: string; absenteeismRate: number | null }>;
  }>;
  monthlyForecast: {
    nextMonth: string; attendanceRate: number | null; absenteeismRate: number | null;
    confidence: string; historicalMonths: number; explanation: string;
  };
};

export default function WorkforceIntelligencePage() {
  const { hasPermission } = useAuth();
  const [data, setData] = useState<Intelligence | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!hasPermission("reports:read")) return;
    let active = true;
    apiGet<Intelligence>("/api/reports/workforce-intelligence")
      .then((result) => { if (active) setData(result); })
      .catch((cause) => { if (active) setError(cause instanceof ApiError ? cause.message : "Could not load workforce intelligence."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [hasPermission]);

  if (!hasPermission("reports:read")) {
    return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm">You do not have permission to view workforce intelligence.</section>;
  }
  if (loading) return <div className="h-96 animate-pulse rounded-2xl bg-white" />;

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-medium text-blue-700">Reports &amp; workforce</p>
        <h1 className="mt-1 text-3xl font-semibold text-slate-900">Workforce intelligence</h1>
        <p className="mt-2 text-sm text-slate-500">Explainable attendance anomaly signals, absenteeism patterns, and trend-based workforce forecasts.</p>
      </header>
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {data && <>
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">Next month forecast</p><p className="mt-2 text-3xl font-semibold">{data.monthlyForecast.attendanceRate === null ? "N/A" : `${data.monthlyForecast.attendanceRate}%`}</p><p className="mt-1 text-xs text-slate-500">{data.monthlyForecast.nextMonth} · {data.monthlyForecast.confidence.toLowerCase()} confidence</p></article>
          <article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">Attendance anomalies</p><p className="mt-2 text-3xl font-semibold">{data.attendanceAnomalies.length}</p><p className="mt-1 text-xs text-slate-500">Above department absenteeism baseline</p></article>
          <article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">Departments analyzed</p><p className="mt-2 text-3xl font-semibold">{data.departmentAnalysis.length}</p><p className="mt-1 text-xs text-slate-500">{data.dataCoverage.employees} active employees</p></article>
          <article className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-500">Historical coverage</p><p className="mt-2 text-3xl font-semibold">{data.dataCoverage.attendanceRecords}</p><p className="mt-1 text-xs text-slate-500">Records across up to 6 complete months</p></article>
        </section>

        <section className="grid gap-5 xl:grid-cols-2">
          <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold">Absenteeism trend and forecast</h2>
            <div className="mt-4 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={[...data.absenteeismTrends, { month: data.monthlyForecast.nextMonth, recordedShifts: 0, absent: 0, absenteeismRate: data.monthlyForecast.absenteeismRate }]}>
                  <CartesianGrid stroke="var(--hrms-border)" strokeDasharray="3 3" /><XAxis dataKey="month" tick={{ fill: "var(--hrms-muted)", fontSize: 11 }} /><YAxis unit="%" tick={{ fill: "var(--hrms-muted)" }} /><Tooltip />
                  <Line dataKey="absenteeismRate" name="Absenteeism %" stroke="var(--hrms-primary)" strokeWidth={2} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <p className="text-xs text-slate-500">{data.monthlyForecast.explanation}</p>
          </article>
          <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold">Department absenteeism forecast</h2>
            <div className="mt-4 h-72">
              {data.departmentAnalysis.length ? <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.departmentAnalysis}><CartesianGrid stroke="var(--hrms-border)" strokeDasharray="3 3" /><XAxis dataKey="department" tick={{ fill: "var(--hrms-muted)", fontSize: 11 }} /><YAxis unit="%" tick={{ fill: "var(--hrms-muted)" }} /><Tooltip />
                  <Bar dataKey="forecastAbsenteeismRate" name="Forecast absenteeism %" fill="var(--hrms-secondary)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer> : <p className="grid h-full place-items-center text-sm text-slate-500">No department data available.</p>}
            </div>
          </article>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 p-5"><h2 className="font-semibold">Department workforce outlook</h2><p className="mt-1 text-xs text-slate-500">Unavailable staff is estimated from recent recorded absenteeism, not an approved staffing target.</p></div>
          <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-5 py-3">Department</th><th className="px-5 py-3">Headcount</th><th className="px-5 py-3">Absenteeism</th><th className="px-5 py-3">Late arrivals</th><th className="px-5 py-3">Expected unavailable</th><th className="px-5 py-3">Risk signal</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{data.departmentAnalysis.map((department) => <tr key={department.department}>
              <td className="px-5 py-4 font-medium">{department.department}</td><td className="px-5 py-4">{department.headcount}</td>
              <td className="px-5 py-4">{department.absenteeismRate === null ? "Insufficient data" : `${department.absenteeismRate}%`}</td>
              <td className="px-5 py-4">{department.lateArrivals}</td><td className="px-5 py-4">{department.predictedUnavailableEmployees ?? "N/A"}</td>
              <td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${department.shortageRisk === "ELEVATED" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"}`}>{department.shortageRisk.replace("_", " ")}</span></td>
            </tr>)}</tbody>
          </table></div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 p-5"><h2 className="font-semibold">Attendance anomaly signals</h2><p className="mt-1 text-xs text-slate-500">{data.methodology.anomalyRule}</p></div>
          {data.attendanceAnomalies.length ? <div className="overflow-x-auto"><table className="w-full min-w-[750px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-5 py-3">Employee</th><th className="px-5 py-3">Department</th><th className="px-5 py-3">Absences</th><th className="px-5 py-3">Employee rate</th><th className="px-5 py-3">Department rate</th><th className="px-5 py-3">Difference</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{data.attendanceAnomalies.map((anomaly) => <tr key={anomaly.employeeId}><td className="px-5 py-4"><p className="font-medium">{anomaly.employeeName}</p><p className="text-xs text-slate-500">{anomaly.employeeCode}</p></td><td className="px-5 py-4">{anomaly.department}</td><td className="px-5 py-4">{anomaly.absences}/{anomaly.scheduledShifts}</td><td className="px-5 py-4">{anomaly.absenteeismRate}%</td><td className="px-5 py-4">{anomaly.departmentBaselineRate}%</td><td className="px-5 py-4 text-amber-800">+{anomaly.deviationPercentagePoints} pp</td></tr>)}</tbody>
          </table></div> : <p className="p-8 text-center text-sm text-slate-500">No employees currently meet the anomaly threshold. This is a statistical signal, not a finding of misconduct.</p>}
        </section>

        <p className="text-xs leading-5 text-slate-500">{data.methodology.absenceDefinition}. {data.methodology.limitation}</p>
      </>}
    </div>
  );
}
