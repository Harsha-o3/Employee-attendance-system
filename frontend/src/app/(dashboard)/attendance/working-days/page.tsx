"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../../../../context/auth-context";
import { ApiError, apiGet, apiPost } from "../../../../services/api";

type WorkingDay = { date: string; dayType: "WORKING" | "HOLIDAY" | "WEEK_OFF"; name: string | null };
function currentMonth() { return new Date().toISOString().slice(0, 7); }

export default function WorkingDaysPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission("attendance:manage");
  const [month, setMonth] = useState(currentMonth());
  const [workingDays, setWorkingDays] = useState(0);
  const [days, setDays] = useState<WorkingDay[]>([]);
  const [calendarDate, setCalendarDate] = useState(currentMonth() + "-01");
  const [dayType, setDayType] = useState<WorkingDay["dayType"]>("HOLIDAY");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function load() {
    setError(null);
    try {
      const result = await apiGet<{ month: string; workingDays: number; days: WorkingDay[] }>(`/api/attendance/working-days?month=${month}`);
      setWorkingDays(result.workingDays); setDays(result.days);
    } catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not load the working-day calendar."); }
  }

  useEffect(() => { if (hasPermission("attendance:read")) void load(); }, [month, hasPermission]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setError(null); setNotice(null);
    try { await apiPost("/api/attendance/working-days", { calendarDate, dayType, name }); setNotice("Calendar override saved."); await load(); }
    catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not save the calendar override."); }
  }

  if (!hasPermission("attendance:read")) return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm">You do not have permission to view working days.</section>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div><p className="text-sm font-medium text-blue-700">Attendance</p><h1 className="mt-1 text-3xl font-semibold text-slate-900">Working days</h1><p className="mt-2 text-sm text-slate-500">Sundays are off by default; holidays and overrides are calculated by date.</p></div>
        <label className="text-sm font-medium text-slate-700">Month<input className="ml-2 rounded-lg border border-slate-300 px-3 py-2 text-sm" type="month" value={month} onChange={(event) => { setMonth(event.target.value); setCalendarDate(event.target.value + "-01"); }} /></label>
      </div>
      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {notice && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
      {canManage && (
        <form className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-4" onSubmit={save}>
          <label className="text-sm font-medium">Date<input className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5" type="date" value={calendarDate} onChange={(event) => setCalendarDate(event.target.value)} required /></label>
          <label className="text-sm font-medium">Day type<select className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5" value={dayType} onChange={(event) => setDayType(event.target.value as WorkingDay["dayType"])}><option value="WORKING">Working</option><option value="HOLIDAY">Holiday</option><option value="WEEK_OFF">Week off</option></select></label>
          <label className="text-sm font-medium">Name<input className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5" minLength={2} maxLength={120} value={name} onChange={(event) => setName(event.target.value)} required /></label>
          <div className="flex items-end"><button className="w-full rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white" type="submit">Save override</button></div>
        </form>
      )}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between"><h2 className="font-semibold">Calendar summary</h2><span className="rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold text-blue-700">{workingDays} working days</span></div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">{days.map((day) => <article className={`rounded-lg border p-3 ${day.dayType === "WORKING" ? "border-slate-200" : day.dayType === "HOLIDAY" ? "border-purple-200 bg-purple-50 text-purple-800" : "border-slate-200 bg-slate-50"}`} key={day.date}><p className="text-xs text-slate-400">{day.date.slice(8)}</p><p className="mt-1 text-xs font-semibold">{day.dayType.replace("_", " ")}</p>{day.name && <p className="mt-1 truncate text-[10px] text-slate-500">{day.name}</p>}</article>)}</div>
      </section>
    </div>
  );
}
