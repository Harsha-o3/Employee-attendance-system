"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../../../../context/auth-context";
import { ApiError, apiGet, apiPatch, apiPost } from "../../../../services/api";

type Shift = { id: string; name: string; code: string; startTime: string; endTime: string; breakMinutes: number; graceMinutes: number; color: string };

export default function ShiftConfigurationPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission("shifts:manage");
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [form, setForm] = useState({ name: "", code: "", startTime: "09:00", endTime: "17:00", breakMinutes: 60, graceMinutes: 15, color: "#2563eb" });
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function load() { try { setShifts(await apiGet<Shift[]>("/api/shifts")); } catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not load shifts."); } }
  useEffect(() => { if (hasPermission("shifts:read")) void load(); }, [hasPermission]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null); setNotice(null);
    try {
      if (editing) await apiPatch<Shift>(`/api/shifts/${editing}`, form); else await apiPost<Shift>("/api/shifts", form);
      setNotice(editing ? "Shift updated." : "Shift created.");
      setEditing(null); setForm({ name: "", code: "", startTime: "09:00", endTime: "17:00", breakMinutes: 60, graceMinutes: 15, color: "#2563eb" }); await load();
    } catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not save shift."); }
  }

  if (!hasPermission("shifts:read")) return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm">You do not have permission to view shifts.</section>;

  return (
    <div className="space-y-6">
      <div><p className="text-sm font-medium text-blue-700">Shifts</p><h1 className="mt-1 text-3xl font-semibold text-slate-900">Shift configuration</h1><p className="mt-2 text-sm text-slate-500">Define start times, breaks, grace periods and shift colors.</p></div>
      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {notice && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
      {canManage && <form className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-3" onSubmit={submit}>
        <label className="text-sm font-medium">Shift name<input className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5" maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
        <label className="text-sm font-medium">Shift code<input className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5" maxLength={20} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} required /></label>
        <label className="text-sm font-medium">Color<input className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 px-2" type="color" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} /></label>
        <label className="text-sm font-medium">Start time<input className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5" type="time" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} required /></label>
        <label className="text-sm font-medium">End time<input className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5" type="time" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} required /></label>
        <div className="grid grid-cols-2 gap-3"><label className="text-sm font-medium">Break mins<input className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5" type="number" min={0} max={480} value={form.breakMinutes} onChange={(e) => setForm({ ...form, breakMinutes: Number(e.target.value) })} /></label><label className="text-sm font-medium">Grace mins<input className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5" type="number" min={0} max={120} value={form.graceMinutes} onChange={(e) => setForm({ ...form, graceMinutes: Number(e.target.value) })} /></label></div>
        <div className="sm:col-span-3"><button className="rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white" type="submit">{editing ? "Save changes" : "Create shift"}</button></div>
      </form>}
      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{shifts.map((shift) => <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" key={shift.id}><div className="flex items-start justify-between"><div><p className="font-semibold" style={{ color: shift.color }}>{shift.code}</p><h2 className="mt-1 text-lg font-semibold">{shift.name}</h2></div>{canManage && <button className="text-xs font-semibold text-blue-700" onClick={() => { setEditing(shift.id); setForm({ name: shift.name, code: shift.code, startTime: shift.startTime, endTime: shift.endTime, breakMinutes: shift.breakMinutes, graceMinutes: shift.graceMinutes, color: shift.color }); }} type="button">Edit</button>}</div><p className="mt-3 text-sm text-slate-500">{shift.startTime}–{shift.endTime} · {shift.breakMinutes}m break · {shift.graceMinutes}m grace</p></article>)}</section>
    </div>
  );
}
