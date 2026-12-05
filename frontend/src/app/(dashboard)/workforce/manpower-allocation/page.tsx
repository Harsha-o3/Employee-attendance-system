"use client";

import { Search, UsersRound } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "../../../../context/auth-context";
import { ApiError, apiGet, apiPatch } from "../../../../services/api";
import { ReportExportButtons } from "../../../../components/reports/report-export-buttons";

type ManpowerReport = {
  totalEmployees: number;
  departments: Array<{ departmentId: string | null; department: string; total: number; onRole: number; offRole: number }>;
  employees: Array<{ id: string; employeeCode: string; fullName: string; departmentId: string | null; department: string; employmentCategory: string; gender: string }>;
};

export default function ManpowerAllocationPage() {
  const { hasPermission } = useAuth();
  const canManageEmployees = hasPermission("employees:manage");
  const [report, setReport] = useState<ManpowerReport | null>(null);
  const [search, setSearch] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { setReport(await apiGet<ManpowerReport>("/api/reports/manpower")); }
    catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not load manpower allocation."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { if (hasPermission("reports:read")) void load(); }, [hasPermission, load]);
  const visibleEmployees = useMemo(() => report?.employees.filter((employee) =>
    `${employee.fullName} ${employee.employeeCode} ${employee.department}`.toLowerCase().includes(search.toLowerCase())
  ) ?? [], [report, search]);

  async function changeDepartment(employeeId: string, departmentId: string) {
    setSavingId(employeeId); setError(null); setNotice(null);
    try {
      await apiPatch(`/api/employees/${employeeId}`, { departmentId: departmentId || null });
      setNotice("Employee department allocation updated.");
      await load();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not update employee allocation.");
    } finally {
      setSavingId(null);
    }
  }

  if (!hasPermission("reports:read")) return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm">You do not have permission to view workforce reports.</section>;
  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="text-sm font-medium text-blue-700">Workforce</p><h1 className="mt-1 text-3xl font-semibold text-slate-900">Manpower allocation</h1><p className="mt-2 text-sm text-slate-500">Active headcount by department and employee category. Update an allocation to change the employee’s department assignment.</p></div><ReportExportButtons href="/api/reports/manpower/export" /></div>
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">Active workforce</p><p className="mt-2 text-3xl font-semibold">{loading ? "…" : report?.totalEmployees ?? 0}</p></article>
        {report?.departments.filter((department) => department.departmentId).slice(0, 3).map((department) => <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" key={department.departmentId}><p className="truncate text-sm text-slate-500">{department.department}</p><p className="mt-2 text-3xl font-semibold">{department.total}</p><p className="mt-1 text-xs text-slate-500">{department.onRole} On-role · {department.offRole} Off-role</p></article>)}
      </section>
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center"><div className="flex items-center gap-2"><UsersRound className="text-blue-700" size={18} /><h2 className="font-semibold">Employee allocation</h2></div><label className="relative block"><Search className="absolute left-3 top-2.5 text-slate-400" size={16} /><input className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm sm:w-72" placeholder="Search employee or department" value={search} onChange={(event) => setSearch(event.target.value)} /></label></div>
        <div className="overflow-x-auto"><table className="w-full min-w-[750px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-5 py-3">Employee</th><th className="px-5 py-3">Category</th><th className="px-5 py-3">Gender</th><th className="px-5 py-3">Department allocation</th></tr></thead><tbody className="divide-y divide-slate-100">{loading ? <tr><td className="px-5 py-12 text-center text-slate-500" colSpan={4}>Loading allocation...</td></tr> : visibleEmployees.map((employee) => <tr key={employee.id}><td className="px-5 py-4"><p className="font-medium">{employee.fullName}</p><p className="text-xs text-slate-500">{employee.employeeCode}</p></td><td className="px-5 py-4">{employee.employmentCategory.replace("_", " ")}</td><td className="px-5 py-4">{employee.gender.replaceAll("_", " ")}</td><td className="px-5 py-4">{canManageEmployees ? <select aria-label={`Department allocation for ${employee.fullName}`} className="w-full max-w-xs rounded-lg border border-slate-300 px-3 py-2" disabled={savingId === employee.id} value={employee.departmentId ?? ""} onChange={(event) => void changeDepartment(employee.id, event.target.value)}><option value="">Unassigned</option>{report?.departments.filter((department) => department.departmentId).map((department) => <option key={department.departmentId} value={department.departmentId!}>{department.department}</option>)}</select> : employee.department}</td></tr>)}</tbody></table></div>
        {!loading && !visibleEmployees.length && <p className="px-5 py-12 text-center text-sm text-slate-500">No active employees match this search.</p>}
      </section>
    </div>
  );
}
