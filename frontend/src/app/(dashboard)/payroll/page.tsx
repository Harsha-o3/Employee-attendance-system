"use client";

import { useEffect, useState } from "react";
import { Download, RefreshCw, Save } from "lucide-react";
import { useAuth } from "../../../context/auth-context";
import { ApiError, apiDownload, apiGet, apiPatch, apiPost } from "../../../services/api";

type PayrollPolicy = {
  countHalfDayAsLop: boolean;
  countLateAsLop: boolean;
  lateDeductionDays: number;
  standardWorkdayHours: number;
};
type PayrollRow = {
  employeeId: string; employeeCode: string; fullName: string; department: string;
  monthlyBaseSalary: number | null; presentDays: number; absentDays: number; halfDays: number;
  lateRecords: number; lopDays: number; lopDeduction: number | null; overtimeMinutes: number;
  payableOvertimeHours: number; overtimePay: number | null; netPay: number | null; salaryConfigured: boolean;
};
type PayrollReport = {
  month: string; approvalStatus: string; approvedAt: string | null; daysInMonth: number;
  payrollReady: boolean; policy: PayrollPolicy;
  reconciliation: {
    status: "NOT_RECONCILED" | "RECONCILED" | "STALE";
    canReconcile: boolean;
    checks: Array<{ code: string; label: string; passed: boolean; details: string }>;
  };
  totals: {
    headcount: number; salaryMissing: number; absentDays: number; halfDays: number;
    lateRecords: number; lopDays: number; approvedOvertimeMinutes: number;
    payableOvertimeHours: number; monthlyBaseSalary: number; lopDeduction: number;
    overtimePay: number; netPay: number;
  };
  rows: PayrollRow[];
};

const currentMonth = () => new Date().toISOString().slice(0, 7);
const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

export default function PayrollPage() {
  const { hasPermission } = useAuth();
  const canRead = hasPermission("payroll:read");
  const canManage = hasPermission("payroll:manage");
  const canReconcile = hasPermission("payroll:reconcile");
  const [month, setMonth] = useState(currentMonth());
  const [report, setReport] = useState<PayrollReport | null>(null);
  const [policy, setPolicy] = useState<PayrollPolicy | null>(null);
  const [salaryDrafts, setSalaryDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [savingSalary, setSavingSalary] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!canRead) return;
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all([
      apiGet<PayrollReport>(`/api/payroll/monthly?month=${encodeURIComponent(month)}`),
      apiGet<PayrollPolicy>("/api/payroll/policy")
    ]).then(([nextReport, nextPolicy]) => {
      if (!active) return;
      setReport(nextReport);
      setPolicy(nextPolicy);
      setSalaryDrafts(Object.fromEntries(nextReport.rows.map((row) => [row.employeeId, row.monthlyBaseSalary?.toString() ?? ""])));
    }).catch((cause) => {
      if (active) setError(cause instanceof ApiError ? cause.message : "Could not load payroll data.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [canRead, month]);

  async function savePolicy() {
    if (!policy) return;
    setSavingPolicy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await apiPatch<PayrollPolicy>("/api/payroll/policy", policy);
      setPolicy(updated);
      const refreshed = await apiGet<PayrollReport>(`/api/payroll/monthly?month=${encodeURIComponent(month)}`);
      setReport(refreshed);
      setNotice("Payroll policy saved.");
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not save payroll policy.");
    } finally {
      setSavingPolicy(false);
    }
  }

  async function saveSalary(employeeId: string) {
    const salary = Number(salaryDrafts[employeeId]);
    if (!Number.isFinite(salary) || salary < 0) {
      setError("Enter a valid non-negative monthly salary.");
      return;
    }
    setSavingSalary(employeeId);
    setError(null);
    setNotice(null);
    try {
      await apiPatch(`/api/payroll/employees/${employeeId}/salary`, { monthlyBaseSalary: salary });
      const refreshed = await apiGet<PayrollReport>(`/api/payroll/monthly?month=${encodeURIComponent(month)}`);
      setReport(refreshed);
      setNotice("Monthly base salary saved.");
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not save salary.");
    } finally {
      setSavingSalary(null);
    }
  }

  async function reconcileMonth() {
    setError(null);
    setNotice(null);
    try {
      await apiPost("/api/payroll/reconciliation", { month });
      const refreshed = await apiGet<PayrollReport>(`/api/payroll/monthly?month=${encodeURIComponent(month)}`);
      setReport(refreshed);
      setNotice("Payroll inputs reconciled. The export is enabled while the source data remains unchanged.");
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not reconcile this payroll month.");
    }
  }

  async function download(path: string) {
    setError(null);
    try {
      await apiDownload(path);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not download the payroll report.");
    }
  }

  if (!canRead) return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm">You do not have permission to view payroll data.</section>;

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div><p className="text-sm font-medium text-blue-700">Payroll</p><h1 className="mt-1 text-3xl font-semibold text-slate-900">Monthly payroll summary</h1><p className="mt-2 text-sm text-slate-500">Payroll-ready attendance, approved overtime, and policy-based loss-of-pay estimates.</p></div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-sm font-medium text-slate-700">Payroll month<input className="mt-1 block rounded-lg border border-slate-300 px-3 py-2" type="month" value={month} onChange={(event) => setMonth(event.target.value)} /></label>
          <button className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-50" disabled={!report || report.approvalStatus !== "APPROVED" || loading} onClick={() => void download(`/api/payroll/attendance/export?month=${encodeURIComponent(month)}`)} type="button"><Download size={15} />Approved attendance</button>
          <button className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={!report?.payrollReady || report.reconciliation.status !== "RECONCILED" || loading} onClick={() => void download(`/api/payroll/monthly/export?month=${encodeURIComponent(month)}`)} type="button"><Download size={15} />Payroll XLSX</button>
        </div>
      </header>

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
      {loading ? <div className="h-56 animate-pulse rounded-2xl bg-slate-200" /> : report && <>
        <section className={`rounded-xl border px-4 py-3 text-sm ${report.approvalStatus === "APPROVED" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
          Attendance status: <strong>{report.approvalStatus.replaceAll("_", " ")}</strong>
          {report.approvedAt && ` · approved/closed ${new Date(report.approvedAt).toLocaleString()}`}
          {!report.payrollReady && ` · ${report.totals.salaryMissing} active employee(s) need salary data`}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
            <div>
              <h2 className="font-semibold text-slate-900">Payroll reconciliation</h2>
              <p className="mt-1 text-sm text-slate-500">
                Status: <strong>{report.reconciliation.status.replaceAll("_", " ")}</strong>
                {report.reconciliation.status === "STALE" && " · inputs changed since the last reconciliation"}
              </p>
            </div>
            {canReconcile && (
              <button
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                disabled={!report.reconciliation.canReconcile || loading}
                onClick={() => void reconcileMonth()}
                type="button"
              >
                <RefreshCw size={15} />{report.reconciliation.status === "RECONCILED" ? "Reconcile again" : "Reconcile month"}
              </button>
            )}
          </div>
          <ul className="mt-4 grid gap-2 md:grid-cols-2">
            {report.reconciliation.checks.map((check) => (
              <li className={`rounded-lg px-3 py-2 text-xs ${check.passed ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`} key={check.code}>
                <strong>{check.passed ? "Passed" : "Needs attention"} · {check.label}</strong>
                <p className="mt-1">{check.details}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {[
            ["Base payroll", currency.format(report.totals.monthlyBaseSalary)],
            ["LOP deduction", currency.format(report.totals.lopDeduction)],
            ["Approved overtime", `${report.totals.payableOvertimeHours} hrs`],
            ["Overtime pay", currency.format(report.totals.overtimePay)],
            ["Estimated net pay", currency.format(report.totals.netPay)]
          ].map(([label, value]) => <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" key={label}><p className="text-sm text-slate-500">{label}</p><p className="mt-2 text-2xl font-semibold text-slate-900">{value}</p></article>)}
        </section>

        {canManage && policy && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start"><div><h2 className="font-semibold">Payroll policy</h2><p className="mt-1 text-xs text-slate-500">Daily salary divisor: actual calendar days in the selected month ({report.daysInMonth} days).</p></div><button className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60" disabled={savingPolicy} onClick={() => void savePolicy()} type="button"><Save size={14} />{savingPolicy ? "Saving..." : "Save policy"}</button></div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <label className="flex items-center gap-2 text-sm"><input checked={policy.countHalfDayAsLop} onChange={(event) => setPolicy({ ...policy, countHalfDayAsLop: event.target.checked })} type="checkbox" />Half day = 0.5 LOP day</label>
            <label className="flex items-center gap-2 text-sm"><input checked={policy.countLateAsLop} onChange={(event) => setPolicy({ ...policy, countLateAsLop: event.target.checked })} type="checkbox" />Apply late deductions</label>
            <label className="text-sm">LOP days per late record<input className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2" max="5" min="0" onChange={(event) => setPolicy({ ...policy, lateDeductionDays: Number(event.target.value) })} step="0.05" type="number" value={policy.lateDeductionDays} /></label>
            <label className="text-sm">Standard workday hours<input className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2" max="24" min="1" onChange={(event) => setPolicy({ ...policy, standardWorkdayHours: Number(event.target.value) })} step="0.5" type="number" value={policy.standardWorkdayHours} /></label>
          </div>
        </section>}

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 p-5"><h2 className="font-semibold">Employee payroll details</h2><p className="mt-1 text-xs text-slate-500">Overtime pay uses approved overtime only. Net pay excludes taxes, benefits, allowances, and other deductions.</p></div>
          <div className="overflow-x-auto"><table className="w-full min-w-[1250px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Employee</th><th className="px-4 py-3">Base salary</th><th className="px-4 py-3">Absent</th><th className="px-4 py-3">Half-day</th><th className="px-4 py-3">Late</th><th className="px-4 py-3">LOP days</th><th className="px-4 py-3">LOP amount</th><th className="px-4 py-3">Approved OT</th><th className="px-4 py-3">OT pay</th><th className="px-4 py-3">Estimated net</th>{canManage && <th className="px-4 py-3">Update salary</th>}</tr></thead>
            <tbody className="divide-y divide-slate-100">{report.rows.map((row) => <tr key={row.employeeId}>
              <td className="px-4 py-3"><p className="font-medium">{row.fullName}</p><p className="text-xs text-slate-500">{row.employeeCode} · {row.department}</p></td>
              <td className="px-4 py-3">{row.monthlyBaseSalary === null ? "Not set" : currency.format(row.monthlyBaseSalary)}</td><td className="px-4 py-3">{row.absentDays}</td><td className="px-4 py-3">{row.halfDays}</td><td className="px-4 py-3">{row.lateRecords}</td><td className="px-4 py-3">{row.lopDays}</td>
              <td className="px-4 py-3">{row.lopDeduction === null ? "—" : currency.format(row.lopDeduction)}</td><td className="px-4 py-3">{row.payableOvertimeHours} h</td><td className="px-4 py-3">{row.overtimePay === null ? "—" : currency.format(row.overtimePay)}</td><td className="px-4 py-3 font-semibold">{row.netPay === null ? "—" : currency.format(row.netPay)}</td>
              {canManage && <td className="px-4 py-3"><div className="flex gap-2"><input aria-label={`Monthly base salary for ${row.fullName}`} className="w-32 rounded border border-slate-300 px-2 py-1.5" min="0" onChange={(event) => setSalaryDrafts({ ...salaryDrafts, [row.employeeId]: event.target.value })} step="0.01" type="number" value={salaryDrafts[row.employeeId] ?? ""} /><button aria-label={`Save salary for ${row.fullName}`} className="rounded bg-blue-700 px-2 text-white disabled:opacity-60" disabled={savingSalary === row.employeeId} onClick={() => void saveSalary(row.employeeId)} type="button"><Save size={15} /></button></div></td>}
            </tr>)}</tbody>
          </table></div>
          {!report.rows.length && <p className="p-8 text-center text-sm text-slate-500">No active employee records for this month.</p>}
        </section>
      </>}
    </div>
  );
}
