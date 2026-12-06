"use client";

import { useEffect, useState } from "react";
import { useAuth } from "../../../../context/auth-context";
import { ApiError, apiGet, apiPost } from "../../../../services/api";

type MonthRow = {
  employee: { id: string; employeeCode: string; fullName: string; department: { name: string } | null };
  workingDays: number;
  totals: { present: number; absent: number; halfDay: number; late: number; leave: number; holiday: number; weekOff: number; workedMinutes: number; overtimeMinutes: number };
};

function currentMonth() { return new Date().toISOString().slice(0, 7); }

export default function MonthlyAttendancePage() {
  const { hasPermission } = useAuth();
  const [month, setMonth] = useState(currentMonth());
  const [rows, setRows] = useState<MonthRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!hasPermission("attendance:read")) { setLoading(false); return; }
    let active = true;
    setLoading(true);
    apiGet<{ month: string; monthData: MonthRow[] }>(`/api/attendance/monthly?month=${month}`)
      .then((result) => { if (active) setRows(result.monthData); })
      .catch((cause) => { if (active) setError(cause instanceof ApiError ? cause.message : "Could not load monthly attendance."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [month, hasPermission]);

  if (!hasPermission("attendance:read")) return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm">You do not have permission to view attendance.</section>;

  async function closeMonth() {
    if (!hasPermission("attendance:manage")) return;
    setClosing(true);
    setError(null);
    setNotice(null);
    try {
      await apiPost<{ id: string }>("/api/attendance/close-month", { month });
      setNotice(`Attendance month ${month} was closed and its records were locked.`);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not close the attendance month.");
    } finally {
      setClosing(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div><p className="text-sm font-medium text-blue-700">Attendance</p><h1 className="mt-1 text-3xl font-semibold text-slate-900">Monthly attendance</h1><p className="mt-2 text-sm text-slate-500">Monthly totals, working days, leave and overtime.</p></div>
        <div className="flex items-center gap-2">
          <label className="text-sm font-medium text-slate-700">Month<input className="ml-2 rounded-lg border border-slate-300 px-3 py-2 text-sm" type="month" value={month} onChange={(event) => setMonth(event.target.value)} /></label>
          {hasPermission("attendance:manage") && <button className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60" disabled={closing} onClick={() => void closeMonth()} type="button">{closing ? "Closing..." : "Close month"}</button>}
        </div>
      </div>
      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {notice && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading ? <div className="h-56 animate-pulse bg-slate-50" /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3">Employee</th><th className="px-5 py-3">Working days</th><th className="px-5 py-3">Present</th><th className="px-5 py-3">Absent</th><th className="px-5 py-3">Half day</th><th className="px-5 py-3">Late</th><th className="px-5 py-3">Leave</th><th className="px-5 py-3">Worked</th><th className="px-5 py-3">Overtime</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <tr key={row.employee.id}>
                    <td className="px-5 py-4"><p className="font-medium">{row.employee.fullName}</p><p className="text-xs text-slate-500">{row.employee.employeeCode} · {row.employee.department?.name ?? "Unassigned"}</p></td>
                    <td className="px-5 py-4">{row.workingDays}</td><td className="px-5 py-4 attendance-value--present">{row.totals.present}</td><td className="px-5 py-4 attendance-value--absent">{row.totals.absent}</td><td className="px-5 py-4">{row.totals.halfDay}</td><td className="px-5 py-4 attendance-value--late">{row.totals.late}</td><td className="px-5 py-4 attendance-value--leave">{row.totals.leave}</td>
                    <td className="px-5 py-4">{Math.floor(row.totals.workedMinutes / 60)}h {row.totals.workedMinutes % 60}m</td><td className="px-5 py-4">{row.totals.overtimeMinutes}m</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows.length && <p className="px-5 py-12 text-center text-sm text-slate-500">No active employees found.</p>}
          </div>
        )}
      </section>
    </div>
  );
}
