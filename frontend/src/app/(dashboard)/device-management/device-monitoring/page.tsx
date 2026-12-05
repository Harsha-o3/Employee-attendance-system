"use client";

import { Activity, Radio, ServerCog } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../../../../context/auth-context";
import { ApiError, apiGet, apiPost } from "../../../../services/api";

type MonitoringDevice = {
  id: string; code: string; name: string; manufacturer: string; model: string | null;
  host: string | null; port: number | null; adapterType: string; status: string;
  connectivity: string; lastSeenAt: string | null; lastSyncAt: string | null; lastError: string | null;
  counts: { punchLogs: number; syncRuns: number; mappings: number };
};
export default function DeviceMonitoringPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission("devices:manage");
  const [devices, setDevices] = useState<MonitoringDevice[]>([]);
  const [checking, setChecking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => { try { setDevices(await apiGet<MonitoringDevice[]>("/api/devices/monitoring")); } catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not load device monitoring."); } }, []);
  useEffect(() => {
    if (!hasPermission("devices:read")) return;
    void load();
    const interval = window.setInterval(() => void load(), 30000);
    return () => window.clearInterval(interval);
  }, [hasPermission, load]);
  async function check(id: string) {
    setChecking(id); setError(null);
    try { await apiPost(`/api/devices/${id}/probe`, {}); await load(); }
    catch (cause) { setError(cause instanceof ApiError ? cause.message : "Device probe failed."); }
    finally { setChecking(null); }
  }
  if (!hasPermission("devices:read")) return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm">You do not have permission to view device monitoring.</section>;
  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between"><div><p className="text-sm font-medium text-blue-700">Device integration</p><h1 className="mt-1 text-3xl font-semibold text-slate-900">Device monitoring</h1><p className="mt-2 text-sm text-slate-500">Monitor connectivity, last-seen time, sync health and mapping coverage.</p></div><button className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold" onClick={() => void load()} type="button">Refresh</button></div>
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      <section className="grid gap-4 xl:grid-cols-2">{devices.map((device) => <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" key={device.id}><div className="flex items-start justify-between"><div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-slate-100 text-slate-700"><ServerCog size={19} /></span><div><h2 className="font-semibold">{device.name}</h2><p className="text-xs text-slate-500">{device.code} · {device.manufacturer}{device.model ? ` ${device.model}` : ""}</p></div></div><span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${device.connectivity === "ONLINE" ? "bg-emerald-50 text-emerald-700" : device.connectivity === "DISABLED" ? "bg-slate-100 text-slate-600" : "bg-amber-50 text-amber-800"}`}><Radio size={13} />{device.connectivity}</span></div><div className="mt-5 grid grid-cols-2 gap-3 text-xs"><p className="text-slate-500">Endpoint <strong className="text-slate-700">{device.host ? `${device.host}:${device.port}` : "Authenticated push"}</strong></p><p className="text-slate-500">Last seen <strong className="text-slate-700">{device.lastSeenAt ? new Date(device.lastSeenAt).toLocaleString() : "Never"}</strong></p><p className="text-slate-500">Last sync <strong className="text-slate-700">{device.lastSyncAt ? new Date(device.lastSyncAt).toLocaleString() : "Never"}</strong></p><p className="text-slate-500">Mappings <strong className="text-slate-700">{device.counts.mappings}</strong></p><p className="text-slate-500">Punches <strong className="text-slate-700">{device.counts.punchLogs}</strong></p><p className="text-slate-500">Sync runs <strong className="text-slate-700">{device.counts.syncRuns}</strong></p></div>{device.lastError && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{device.lastError}</p>}{canManage && device.status === "ACTIVE" && <button className="mt-4 inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold" disabled={checking === device.id} onClick={() => void check(device.id)} type="button"><Activity size={14} />{checking === device.id ? "Checking..." : "Probe registered device"}</button>}</article>)}{!devices.length && <p className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 xl:col-span-2">Register an attendance device to see monitoring details.</p>}</section>
      <p className="text-xs text-slate-400">TCP monitoring probes only one explicitly registered private IPv4 address and port; it does not scan networks.</p>
    </div>
  );
}
