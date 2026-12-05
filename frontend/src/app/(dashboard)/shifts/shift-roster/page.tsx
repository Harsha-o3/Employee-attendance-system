"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../../../../context/auth-context";
import { ApiError, apiGet, apiPost } from "../../../../services/api";

type Shift = { id: string; name: string; code: string; startTime: string; endTime: string; color: string };
type Employee = { id: string; employeeCode: string; fullName: string; department: { id: string; name: string } | null };
type Assignment = { id: string; employee: Employee; shift: Shift; effectiveFrom: string; effectiveTo: string | null };
function today() { return new Date().toISOString().slice(0, 10); }

export default function ShiftRosterPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission("shifts:manage");
  const [date, setDate] = useState(today());
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [employeeId, setEmployeeId] = useState("");
  const [shiftId, setShiftId] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState(today());
  const [effectiveTo, setEffectiveTo] = useState("");
  const [reason, setReason] = useState("Scheduled shift assignment");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function load() {
    setError(null);
    try {
      const [rows, shiftRows, employeePage] = await Promise.all([
        apiGet<Assignment[]>(`/api/shifts/assignments?date=${date}`),
        apiGet<Shift[]>("/api/shifts"),
        apiGet<{ items: Employee[]; meta: unknown }>("/api/employees?pageSize=100")
      ]);
      setAssignments(rows); setShifts(shiftRows); setEmployees(employeePage.items);
    } catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not load shift roster."); }
  }
  useEffect(() => { if (hasPermission("shifts:read")) void load(); }, [date, hasPermission]);

  async function assign(event: FormEvent) {
    event.preventDefault(); setError(null); setNotice(null);
    try {
      await apiPost("/api/shifts/assignments", { employeeId, shiftId, effectiveFrom, effectiveTo: effectiveTo || null, reason });
      setNotice("Shift assignment saved."); await load();
    } catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not assign shift."); }
  }

  if (!hasPermission("shifts:read")) return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm">You do not have permission to view shifts.</section>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div><p className="text-sm font-medium text-blue-700">Shifts</p><h1 className="mt-1 text-3xl font-semibold text-slate-900">Shift roster</h1><p className="mt-2 text-sm text-slate-500">View active assignments and schedule future shift changes.</p></div>
        <label className="text-sm font-medium text-slate-700">Roster date<input className="ml-2 rounded-lg border border-slate-300 px-3 py-2 text-sm" type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
      </div>
      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {notice && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
      {canManage && <form className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-3" onSubmit={assign}>
        <label className="text-sm font-medium">Employee<select className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5" value={employeeId} onChange={(event) => setEmployeeId(event.target.value)} required><option value="">Select employee</option>{employees.map((employee) => <option value={employee.id} key={employee.id}>{employee.fullName} · {employee.employeeCode}</option>)}</select></label>
        <label className="text-sm font-medium">Shift<select className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5" value={shiftId} onChange={(event) => setShiftId(event.target.value)} required><option value="">Select shift</option>{shifts.map((shift) => <option value={shift.id} key={shift.id}>{shift.name} ({shift.startTime}-{shift.endTime})</option>)}</select></label>
        <label className="text-sm font-medium">Effective from<input className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5" type="date" value={effectiveFrom} onChange={(event) => setEffectiveFrom(event.target.value)} required /></label>
        <label className="text-sm font-medium">Effective to (optional)<input className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5" type="date" value={effectiveTo} onChange={(event) => setEffectiveTo(event.target.value)} /></label>
        <label className="text-sm font-medium sm:col-span-2">Reason<input className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5" maxLength={255} value={reason} onChange={(event) => setReason(event.target.value)} required /></label>
        <div className="sm:col-span-3"><button className="rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white" type="submit">Assign shift</button></div>
      </form>}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-5 py-3">Employee</th><th className="px-5 py-3">Department</th><th className="px-5 py-3">Shift</th><th className="px-5 py-3">Effective</th></tr></thead><tbody className="divide-y divide-slate-100">{assignments.map((assignment) => <tr key={assignment.id}><td className="px-5 py-4"><p className="font-medium">{assignment.employee.fullName}</p><p className="text-xs text-slate-500">{assignment.employee.employeeCode}</p></td><td className="px-5 py-4">{assignment.employee.department?.name ?? "Unassigned"}</td><td className="px-5 py-4"><span className="rounded-full px-2.5 py-1 text-xs font-semibold text-white" style={{ backgroundColor: assignment.shift.color }}>{assignment.shift.code} · {assignment.shift.startTime}-{assignment.shift.endTime}</span></td><td className="px-5 py-4 text-slate-500">{assignment.effectiveFrom.slice(0, 10)} – {assignment.effectiveTo?.slice(0, 10) ?? "Open"}</td></tr>)}</tbody></table></div>
        {!assignments.length && <p className="px-5 py-12 text-center text-sm text-slate-500">No shifts assigned for this date.</p>}
      </section>
    </div>
  );
}
