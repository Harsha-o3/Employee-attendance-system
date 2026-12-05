"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../../../../context/auth-context";
import { ApiError, apiGet, apiPost } from "../../../../services/api";

type Employee = { id: string; employeeCode: string; fullName: string };
type Overtime = { id: string; employee: Employee; overtimeDate: string; startTime: string; endTime: string; requestedMinutes: number; approvedMinutes: number; status: string; reason: string };
export default function OvertimeRequestsPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission("overtime:manage");
  const [rows, setRows] = useState<Overtime[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [form, setForm] = useState({ employeeId: "", overtimeDate: "", startTime: "", endTime: "", reason: "", breakMinutes: 0 });
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  async function load() { try { const [requests, employeePage] = await Promise.all([apiGet<Overtime[]>("/api/overtime/requests"), apiGet<{ items: Employee[] }>("/api/employees?pageSize=100&status=ACTIVE")]); setRows(requests); setEmployees(employeePage.items); } catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not load overtime requests."); } }
  useEffect(() => { if (hasPermission("overtime:read")) void load(); }, [hasPermission]);
  async function submit(event: FormEvent) { event.preventDefault(); setError(null); setNotice(null); try { await apiPost("/api/overtime/requests", { ...form, startTime: new Date(`${form.overtimeDate}T${form.startTime}:00Z`).toISOString(), endTime: new Date(`${form.overtimeDate}T${form.endTime}:00Z`).toISOString() }); setNotice("Overtime request submitted."); setForm({ employeeId: "", overtimeDate: "", startTime: "", endTime: "", reason: "", breakMinutes: 0 }); await load(); } catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not submit overtime."); } }
  if (!hasPermission("overtime:read")) return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm">You do not have permission to view overtime.</section>;
  const field = "mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm";
  return (
    <div className="space-y-6">
      <div><p className="text-sm font-medium text-blue-700">Overtime</p><h1 className="mt-1 text-3xl font-semibold text-slate-900">Overtime requests</h1><p className="mt-2 text-sm text-slate-500">Submit work outside the normal shift and track approval.</p></div>
      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}{notice && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
      {canManage && <form className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2" onSubmit={submit}>
        <label className="text-sm font-medium">Employee<select className={field} value={form.employeeId} onChange={(event) => setForm({ ...form, employeeId: event.target.value })} required><option value="">Select employee</option>{employees.map((employee) => <option value={employee.id} key={employee.id}>{employee.fullName} · {employee.employeeCode}</option>)}</select></label>
        <label className="text-sm font-medium">Date<input className={field} type="date" value={form.overtimeDate} onChange={(event) => setForm({ ...form, overtimeDate: event.target.value })} required /></label>
        <label className="text-sm font-medium">Start time<input className={field} type="time" value={form.startTime} onChange={(event) => setForm({ ...form, startTime: event.target.value })} required /></label>
        <label className="text-sm font-medium">End time<input className={field} type="time" value={form.endTime} onChange={(event) => setForm({ ...form, endTime: event.target.value })} required /></label>
        <label className="text-sm font-medium">Break minutes<input className={field} type="number" min={0} max={480} value={form.breakMinutes} onChange={(event) => setForm({ ...form, breakMinutes: Number(event.target.value) })} /></label>
        <label className="text-sm font-medium">Reason<input className={field} maxLength={1000} value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} required /></label>
        <div className="sm:col-span-2"><button className="rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white" type="submit">Submit overtime</button></div>
      </form>}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="overflow-x-auto"><table className="w-full min-w-[800px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-5 py-3">Employee</th><th className="px-5 py-3">Date</th><th className="px-5 py-3">Time</th><th className="px-5 py-3">Requested</th><th className="px-5 py-3">Approved</th><th className="px-5 py-3">Status</th></tr></thead><tbody className="divide-y divide-slate-100">{rows.map((row) => <tr key={row.id}><td className="px-5 py-4"><p className="font-medium">{row.employee.fullName}</p><p className="text-xs text-slate-500">{row.employee.employeeCode}</p></td><td className="px-5 py-4">{row.overtimeDate.slice(0,10)}</td><td className="px-5 py-4">{row.startTime.slice(11,16)}–{row.endTime.slice(11,16)}</td><td className="px-5 py-4">{row.requestedMinutes}m</td><td className="px-5 py-4">{row.approvedMinutes}m</td><td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${row.status === "APPROVED" ? "bg-emerald-50 text-emerald-700" : row.status === "REJECTED" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700"}`}>{row.status}</span></td></tr>)}</tbody></table></div>{!rows.length && <p className="px-5 py-12 text-center text-sm text-slate-500">No overtime requests found.</p>}</section>
    </div>
  );
}
