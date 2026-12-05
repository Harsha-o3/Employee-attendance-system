"use client";

import { useEffect, useState } from "react";
import { useAuth } from "../../../../context/auth-context";
import { ApiError, apiGet, apiPatch } from "../../../../services/api";

type Overtime = { id: string; employee: { employeeCode: string; fullName: string }; overtimeDate: string; startTime: string; endTime: string; requestedMinutes: number; reason: string };
export default function OvertimeApprovalsPage() {
  const { hasPermission } = useAuth();
  const [rows, setRows] = useState<Overtime[]>([]);
  const [minutes, setMinutes] = useState<Record<string, number>>({});
  const [multipliers, setMultipliers] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  async function load() { try { setRows(await apiGet<Overtime[]>("/api/overtime/requests?status=PENDING")); } catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not load overtime approvals."); } }
  useEffect(() => { if (hasPermission("overtime:manage")) void load(); }, [hasPermission]);
  async function review(row: Overtime, status: "APPROVED"|"REJECTED") { setError(null); setNotice(null); try { await apiPatch(`/api/overtime/requests/${row.id}/status`, { status, approvedMinutes: status === "APPROVED" ? (minutes[row.id] ?? row.requestedMinutes) : 0, multiplier: multipliers[row.id] ?? 1 }); setNotice(`Overtime request ${status.toLowerCase()}.`); await load(); } catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not review overtime."); } }
  if (!hasPermission("overtime:manage")) return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm">You do not have permission to approve overtime.</section>;
  return (
    <div className="space-y-6">
      <div><p className="text-sm font-medium text-blue-700">Overtime</p><h1 className="mt-1 text-3xl font-semibold text-slate-900">Overtime approvals</h1><p className="mt-2 text-sm text-slate-500">Approve requested minutes and configure the payable multiplier.</p></div>
      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}{notice && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
      <div className="grid gap-4 md:grid-cols-2">{rows.map((row) => <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" key={row.id}><p className="font-semibold">{row.employee.fullName}</p><p className="text-xs text-slate-500">{row.employee.employeeCode}</p><p className="mt-3 text-sm text-slate-600">{row.overtimeDate.slice(0,10)} · {row.startTime.slice(11,16)}–{row.endTime.slice(11,16)}</p><p className="mt-1 text-sm text-slate-500">{row.reason}</p><div className="mt-4 grid grid-cols-2 gap-3"><label className="text-sm font-medium">Approved minutes<input className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2" type="number" min={0} max={row.requestedMinutes} value={minutes[row.id] ?? row.requestedMinutes} onChange={(event) => setMinutes({ ...minutes, [row.id]: Number(event.target.value) })} /></label><label className="text-sm font-medium">Multiplier<input className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2" type="number" min={0.25} max={5} step={0.25} value={multipliers[row.id] ?? 1} onChange={(event) => setMultipliers({ ...multipliers, [row.id]: Number(event.target.value) })} /></label></div><div className="mt-5 flex gap-3"><button className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white" onClick={() => void review(row,"APPROVED")} type="button">Approve</button><button className="rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-700" onClick={() => void review(row,"REJECTED")} type="button">Reject</button></div></article>)}{!rows.length && <p className="md:col-span-2 rounded-2xl border border-slate-200 bg-white px-5 py-12 text-center text-sm text-slate-500">No pending overtime requests.</p>}</div>
    </div>
  );
}
