"use client";

import { useEffect, useState } from "react";
import { useAuth } from "../../../../context/auth-context";
import { ApiError, apiGet, apiPatch } from "../../../../services/api";

type LeaveRequest = { id: string; employee: { employeeCode: string; fullName: string }; leaveType: { name: string }; startDate: string; endDate: string; totalDays: number; reason: string; status: string };

export default function LeaveApprovalsPage() {
  const { hasPermission } = useAuth();
  const [rows, setRows] = useState<LeaveRequest[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  async function load() { try { setRows(await apiGet<LeaveRequest[]>("/api/leave/requests?status=PENDING")); } catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not load approvals."); } }
  useEffect(() => { if (hasPermission("leave:manage")) void load(); }, [hasPermission]);
  async function review(id: string, status: "APPROVED"|"REJECTED") {
    setError(null); setNotice(null);
    try { await apiPatch(`/api/leave/requests/${id}/status`, { status }); setNotice(`Leave request ${status.toLowerCase()}.`); await load(); }
    catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not review leave request."); }
  }
  if (!hasPermission("leave:manage")) return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm">You do not have permission to approve leave requests.</section>;
  return (
    <div className="space-y-6">
      <div><p className="text-sm font-medium text-blue-700">Leave management</p><h1 className="mt-1 text-3xl font-semibold text-slate-900">Leave approvals</h1><p className="mt-2 text-sm text-slate-500">Approve or reject pending employee leave requests.</p></div>
      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {notice && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
      <div className="grid gap-4 md:grid-cols-2">
        {rows.map((row) => <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" key={row.id}><div className="flex justify-between gap-3"><div><p className="font-semibold">{row.employee.fullName}</p><p className="text-xs text-slate-500">{row.employee.employeeCode}</p></div><span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700">Pending</span></div><p className="mt-4 text-sm font-medium text-slate-800">{row.leaveType.name} · {row.totalDays} day(s)</p><p className="mt-1 text-sm text-slate-500">{row.startDate.slice(0,10)} – {row.endDate.slice(0,10)}</p><p className="mt-3 text-sm text-slate-600">{row.reason}</p><div className="mt-5 flex gap-3"><button className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white" onClick={() => void review(row.id,"APPROVED")} type="button">Approve</button><button className="rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-700" onClick={() => void review(row.id,"REJECTED")} type="button">Reject</button></div></article>)}
        {!rows.length && <p className="md:col-span-2 rounded-2xl border border-slate-200 bg-white px-5 py-12 text-center text-sm text-slate-500">No pending leave requests.</p>}
      </div>
    </div>
  );
}
