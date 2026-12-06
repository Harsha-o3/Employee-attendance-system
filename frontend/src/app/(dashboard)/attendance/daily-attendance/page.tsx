"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../../../../context/auth-context";
import { ApiError, apiGet, apiPost } from "../../../../services/api";

type DailyRow = {
  employee: { id: string; employeeCode: string; fullName: string; department: { name: string } | null };
  shift: { id: string; name: string; code: string; startTime: string; endTime: string; color: string } | null;
  attendance: { status: string; checkIn: string | null; checkOut: string | null; workedMinutes: number; lateMinutes: number; overtimeMinutes: number } | null;
  calendarType: "WORKING" | "HOLIDAY" | "WEEK_OFF";
};

const statuses = ["PRESENT", "ABSENT", "HALF_DAY", "LATE", "ON_LEAVE", "HOLIDAY", "WEEK_OFF"];
const today = () => new Date().toISOString().slice(0, 10);

function statusColorClass(status: string): string {
  switch (status) {
    case "PRESENT": return "attendance-status--present";
    case "ABSENT": return "attendance-status--absent";
    case "LATE": return "attendance-status--late";
    case "ON_LEAVE": return "attendance-status--leave";
    case "HOLIDAY": return "attendance-status--holiday";
    default: return "attendance-status--neutral";
  }
}

export default function DailyAttendancePage() {
  const { hasPermission } = useAuth();
  const [date, setDate] = useState(today());
  const [rows, setRows] = useState<DailyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try { setRows(await apiGet<DailyRow[]>(`/api/attendance/daily?date=${date}`)); }
    catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not load daily attendance."); }
    finally { setLoading(false); }
  }

  useEffect(() => { if (hasPermission("attendance:read")) void load(); }, [date, hasPermission]);

  async function save(employeeId: string, status: string, checkIn: string, checkOut: string) {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiPost("/api/attendance/records", {
        employeeId,
        attendanceDate: date,
        status,
        checkIn: checkIn ? new Date(`${date}T${checkIn}:00Z`).toISOString() : undefined,
        checkOut: checkOut ? new Date(`${date}T${checkOut}:00Z`).toISOString() : undefined
      });
      setNotice("Attendance record saved.");
      await load();
    } catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not save attendance."); }
    finally { setSaving(false); }
  }

  if (!hasPermission("attendance:read")) return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm">You do not have permission to view attendance.</section>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div><p className="text-sm font-medium text-blue-700">Attendance</p><h1 className="mt-1 text-3xl font-semibold text-slate-900">Daily attendance</h1><p className="mt-2 text-sm text-slate-500">Record and correct employee attendance for one date.</p></div>
        <label className="text-sm font-medium text-slate-700">Date<input className="ml-2 rounded-lg border border-slate-300 px-3 py-2 text-sm" type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
      </div>
      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {notice && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading ? <div className="h-56 animate-pulse bg-slate-50" /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3">Employee</th><th className="px-5 py-3">Shift</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Check in</th><th className="px-5 py-3">Check out</th><th className="px-5 py-3">Worked</th><th className="px-5 py-3">Action</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => <DailyRowForm key={row.employee.id} row={row} date={date} saving={saving} onSave={save} />)}
              </tbody>
            </table>
            {!rows.length && <p className="px-5 py-12 text-center text-sm text-slate-500">No active employees found.</p>}
          </div>
        )}
      </section>
    </div>
  );
}

function DailyRowForm({ row, date, saving, onSave }: { row: DailyRow; date: string; saving: boolean; onSave: (employeeId: string, status: string, checkIn: string, checkOut: string) => Promise<void> }) {
  const [status, setStatus] = useState(row.attendance?.status ?? (row.calendarType === "WORKING" ? "ABSENT" : row.calendarType));
  const [checkIn, setCheckIn] = useState(row.attendance?.checkIn ? row.attendance.checkIn.slice(11, 16) : "");
  const [checkOut, setCheckOut] = useState(row.attendance?.checkOut ? row.attendance.checkOut.slice(11, 16) : "");
  async function submit(event: FormEvent) { event.preventDefault(); await onSave(row.employee.id, status, checkIn, checkOut); }
  return (
    <tr>
      <td className="px-5 py-4"><p className="font-medium">{row.employee.fullName}</p><p className="text-xs text-slate-500">{row.employee.employeeCode}</p></td>
      <td className="px-5 py-4">{row.shift ? <span className="rounded-full px-2.5 py-1 text-xs text-white" style={{ backgroundColor: row.shift.color }}>{row.shift.code} · {row.shift.startTime}-{row.shift.endTime}</span> : <span className="text-xs text-slate-400">Unassigned</span>}</td>
      <td className="px-5 py-4"><select className={`rounded-lg border border-slate-300 px-2 py-2 text-xs ${statusColorClass(status)}`} value={status} onChange={(event) => setStatus(event.target.value)}>{statuses.map((item) => <option key={item} value={item}>{item.replace("_", " ")}</option>)}</select></td>
      <td className="px-5 py-4"><input aria-label={`Check in ${row.employee.fullName}`} className="rounded-lg border border-slate-300 px-2 py-2 text-xs" type="time" value={checkIn} onChange={(event) => setCheckIn(event.target.value)} /></td>
      <td className="px-5 py-4"><input aria-label={`Check out ${row.employee.fullName}`} className="rounded-lg border border-slate-300 px-2 py-2 text-xs" type="time" value={checkOut} onChange={(event) => setCheckOut(event.target.value)} /></td>
      <td className="px-5 py-4 text-xs text-slate-500">{row.attendance ? `${Math.floor(row.attendance.workedMinutes / 60)}h ${row.attendance.workedMinutes % 60}m` : "—"}{row.attendance?.lateMinutes ? ` · ${row.attendance.lateMinutes}m late` : ""}</td>
      <td className="px-5 py-4"><button className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50" disabled={saving} onClick={submit} type="button">Save</button></td>
    </tr>
  );
}
