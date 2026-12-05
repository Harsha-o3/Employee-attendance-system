"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useAuth } from "../../../../context/auth-context";
import { ApiError, apiGet } from "../../../../services/api";

type PunchLog = {
  id: string; deviceUserId: string; punchKey: string; punchedAt: string; direction: string;
  status: string; errorMessage: string | null;
  device: { id: string; code: string; name: string };
  employee: { id: string; employeeCode: string; fullName: string } | null;
};

export default function PunchLogsPage() {
  const { hasPermission } = useAuth();
  const searchParams = useSearchParams();
  const [rows, setRows] = useState<PunchLog[]>([]);
  const [status, setStatus] = useState("ALL");
  const [error, setError] = useState<string | null>(null);
  const deviceId = searchParams.get("deviceId") ?? "";

  useEffect(() => {
    if (!hasPermission("devices:read")) return;
    const query = new URLSearchParams();
    if (deviceId) query.set("deviceId", deviceId);
    if (status !== "ALL") query.set("status", status);
    apiGet<PunchLog[]>(`/api/devices/punch-logs?${query}`)
      .then(setRows)
      .catch((cause) => setError(cause instanceof ApiError ? cause.message : "Could not load punch logs."));
  }, [deviceId, hasPermission, status]);

  if (!hasPermission("devices:read")) return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm">You do not have permission to view punch logs.</section>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="text-sm font-medium text-blue-700">Device integration</p><h1 className="mt-1 text-3xl font-semibold text-slate-900">Punch logs</h1><p className="mt-2 text-sm text-slate-500">Review received punches, duplicates, unmapped IDs and synchronization errors.</p></div><label className="text-sm font-medium">Status<select className="ml-2 rounded-lg border border-slate-300 px-3 py-2.5" value={status} onChange={(event) => setStatus(event.target.value)}><option value="ALL">All statuses</option><option>PENDING</option><option>PROCESSED</option><option>DUPLICATE</option><option>UNMAPPED</option><option>FAILED</option></select></label></div>
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="overflow-x-auto"><table className="w-full min-w-[950px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-5 py-3">Punch time</th><th className="px-5 py-3">Device</th><th className="px-5 py-3">Device user</th><th className="px-5 py-3">Employee mapping</th><th className="px-5 py-3">Direction</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Punch key</th></tr></thead><tbody className="divide-y divide-slate-100">{rows.map((row) => <tr key={row.id}><td className="whitespace-nowrap px-5 py-4">{new Date(row.punchedAt).toLocaleString()}</td><td className="px-5 py-4"><p className="font-medium">{row.device.name}</p><p className="text-xs text-slate-500">{row.device.code}</p></td><td className="px-5 py-4">{row.deviceUserId}</td><td className="px-5 py-4">{row.employee ? `${row.employee.fullName} · ${row.employee.employeeCode}` : <span className="text-amber-700">Not mapped</span>}</td><td className="px-5 py-4">{row.direction}</td><td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${row.status === "PROCESSED" ? "bg-emerald-50 text-emerald-700" : row.status === "FAILED" ? "bg-red-50 text-red-700" : row.status === "DUPLICATE" ? "bg-slate-100 text-slate-600" : "bg-amber-50 text-amber-700"}`}>{row.status}</span>{row.errorMessage && <p className="mt-1 max-w-xs text-xs text-red-600">{row.errorMessage}</p>}</td><td className="max-w-40 truncate px-5 py-4 font-mono text-xs text-slate-500">{row.punchKey}</td></tr>)}</tbody></table></div>{!rows.length && <p className="px-5 py-12 text-center text-sm text-slate-500">No punch logs found.</p>}</section>
    </div>
  );
}
