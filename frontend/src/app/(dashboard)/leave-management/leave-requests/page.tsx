"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../../../../context/auth-context";
import { ApiError, apiGet, apiPost } from "../../../../services/api";

type Employee = { id: string; employeeCode: string; fullName: string; department: { name: string } | null };
type LeaveType = { id: string; name: string; code: string; annualAllowance: number };
type LeaveRequest = { id: string; employee: Employee; leaveType: LeaveType; startDate: string; endDate: string; totalDays: number; reason: string; status: string };

export default function LeaveRequestsPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission("leave:manage");
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [types, setTypes] = useState<LeaveType[]>([]);
  const [form, setForm] = useState({ employeeId: "", leaveTypeId: "", startDate: "", endDate: "", reason: "" });
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function load() {
    setError(null);
    try {
      const [rows, employeePage, typeRows] = await Promise.all([
        apiGet<LeaveRequest[]>("/api/leave/requests"),
        apiGet<{ items: Employee[] }>("/api/employees?pageSize=100&status=ACTIVE"),
        apiGet<LeaveType[]>("/api/leave/types")
      ]);
      setRequests(rows); setEmployees(employeePage.items); setTypes(typeRows);
    } catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not load leave requests."); }
  }
  useEffect(() => { if (hasPermission("leave:read")) void load(); }, [hasPermission]);

  async function submit(event: FormEvent) {
    event.preventDefault(); setError(null); setNotice(null);
    try { await apiPost("/api/leave/requests", form); setNotice("Leave request submitted."); setForm({ employeeId: "", leaveTypeId: "", startDate: "", endDate: "", reason: "" }); await load(); }
    catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not submit leave request."); }
  }
  if (!hasPermission("leave:read")) return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm">You do not have permission to view leave requests.</section>;

  const field = "mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm";
  return (
    <div className="space-y-6">
      <div><p className="text-sm font-medium text-blue-700">Leave management</p><h1 className="mt-1 text-3xl font-semibold text-slate-900">Leave requests</h1><p className="mt-2 text-sm text-slate-500">Submit employee leave and track its approval status.</p></div>
      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {notice && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
      {canManage && <form className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2" onSubmit={submit}>
        <label className="text-sm font-medium">Employee<select className={field} value={form.employeeId} onChange={(event) => setForm({ ...form, employeeId: event.target.value })} required><option value="">Select employee</option>{employees.map((employee) => <option value={employee.id} key={employee.id}>{employee.fullName} · {employee.employeeCode}</option>)}</select></label>
        <label className="text-sm font-medium">Leave type<select className={field} value={form.leaveTypeId} onChange={(event) => setForm({ ...form, leaveTypeId: event.target.value })} required><option value="">Select leave type</option>{types.map((type) => <option value={type.id} key={type.id}>{type.name} ({type.code})</option>)}</select></label>
        <label className="text-sm font-medium">Start date<input className={field} type="date" value={form.startDate} onChange={(event) => setForm({ ...form, startDate: event.target.value })} required /></label>
        <label className="text-sm font-medium">End date<input className={field} type="date" value={form.endDate} onChange={(event) => setForm({ ...form, endDate: event.target.value })} required /></label>
        <label className="text-sm font-medium sm:col-span-2">Reason<textarea className={field} rows={3} maxLength={1000} value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} required /></label>
        <div className="sm:col-span-2"><button className="rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white" type="submit">Submit request</button></div>
      </form>}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="overflow-x-auto"><table className="w-full min-w-[800px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-5 py-3">Employee</th><th className="px-5 py-3">Leave type</th><th className="px-5 py-3">Dates</th><th className="px-5 py-3">Days</th><th className="px-5 py-3">Status</th></tr></thead><tbody className="divide-y divide-slate-100">{requests.map((row) => <tr key={row.id}><td className="px-5 py-4"><p className="font-medium">{row.employee.fullName}</p><p className="text-xs text-slate-500">{row.employee.employeeCode}</p></td><td className="px-5 py-4">{row.leaveType.name}</td><td className="px-5 py-4">{row.startDate.slice(0,10)} – {row.endDate.slice(0,10)}</td><td className="px-5 py-4">{row.totalDays}</td><td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${row.status === "APPROVED" ? "bg-emerald-50 text-emerald-700" : row.status === "REJECTED" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700"}`}>{row.status}</span></td></tr>)}</tbody></table></div>{!requests.length && <p className="px-5 py-12 text-center text-sm text-slate-500">No leave requests found.</p>}</section>
    </div>
  );
}
