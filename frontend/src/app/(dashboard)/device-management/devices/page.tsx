"use client";

import { Activity, Fingerprint, Plus, Radio, ServerCog } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../../../../context/auth-context";
import { ApiError, apiGet, apiPatch, apiPost } from "../../../../services/api";

type Device = {
  id: string; code: string; name: string; manufacturer: string; model: string | null;
  serialNumber: string | null; host: string | null; port: number | null;
  adapterType: string; status: "ACTIVE" | "DISABLED"; lastSeenAt: string | null;
  lastSyncAt: string | null; lastError: string | null;
  _count: { mappings: number; punchLogs: number; syncRuns: number };
};
type KeyResult = { device: { id: string; code: string; name: string; status: string }; integrationKey: string };

export default function DevicesPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission("devices:manage");
  const [devices, setDevices] = useState<Device[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [revealedKey, setRevealedKey] = useState<KeyResult | null>(null);
  const [checking, setChecking] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setDevices(await apiGet<Device[]>("/api/devices")); }
    catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not load devices."); }
  }, []);
  useEffect(() => { if (hasPermission("devices:read")) void load(); }, [hasPermission, load]);

  async function probe(deviceId: string) {
    setChecking(deviceId); setError(null); setNotice(null);
    try {
      const result = await apiPost<{ online: boolean; message: string; latencyMs: number | null }>(`/api/devices/${deviceId}/probe`, {});
      setNotice(`${result.latencyMs === null ? result.message : `${result.online ? "Connected" : "Unreachable"}: ${result.message}${result.online ? ` (${result.latencyMs} ms)` : ""}`}`);
      await load();
    } catch (cause) { setError(cause instanceof ApiError ? cause.message : "Device connectivity check failed."); }
    finally { setChecking(null); }
  }

  async function sync(deviceId: string) {
    setError(null); setNotice(null);
    try {
      const result = await apiPost<{ processed: number; duplicates: number; unmapped: number; failed: number }>(`/api/devices/${deviceId}/sync`, {});
      setNotice(`Sync complete: ${result.processed} processed, ${result.duplicates} duplicates, ${result.unmapped} unmapped, ${result.failed} failed.`);
      await load();
    } catch (cause) { setError(cause instanceof ApiError ? cause.message : "Device sync failed."); }
  }

  async function toggle(device: Device) {
    setError(null); setNotice(null);
    try {
      const result = await apiPatch<KeyResult | { device: KeyResult["device"]; integrationKey?: string }>(`/api/devices/${device.id}/status`, { status: device.status === "ACTIVE" ? "DISABLED" : "ACTIVE" });
      if ("integrationKey" in result && result.integrationKey) setRevealedKey({ device: result.device, integrationKey: result.integrationKey });
      setNotice(`Device ${device.status === "ACTIVE" ? "disabled" : "enabled"}.`);
      await load();
    } catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not update device status."); }
  }

  if (!hasPermission("devices:read")) return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm">You do not have permission to view devices.</section>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div><p className="text-sm font-medium text-blue-700">Device integration</p><h1 className="mt-1 text-3xl font-semibold text-slate-900">Attendance devices</h1><p className="mt-2 text-sm text-slate-500">Manage registered punch devices, connectivity and synchronization.</p></div>
        {canManage && <Link className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white" href="/device-management/device-registration"><Plus size={16} /> Register device</Link>}
      </div>
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
      {revealedKey && <section className="rounded-2xl border border-amber-300 bg-amber-50 p-5"><h2 className="font-semibold text-amber-950">New device integration key</h2><p className="mt-1 text-sm text-amber-800">Copy and configure this key on the device now. It cannot be retrieved again.</p><code className="mt-3 block break-all rounded-lg bg-white p-3 text-sm">{revealedKey.integrationKey}</code><button className="mt-3 text-sm font-semibold text-amber-900 underline" onClick={() => setRevealedKey(null)} type="button">Dismiss</button></section>}
      {!devices.length ? <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center"><Fingerprint className="mx-auto text-slate-300" size={34} /><h2 className="mt-3 font-semibold">No devices registered</h2><p className="mt-1 text-sm text-slate-500">Register a device and map its user IDs to employee records to get started.</p></section> : (
        <section className="grid gap-4 xl:grid-cols-2">
          {devices.map((device) => <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" key={device.id}>
            <div className="flex items-start justify-between gap-3"><div className="flex items-center gap-3"><span className="grid h-11 w-11 place-items-center rounded-xl bg-blue-50 text-blue-700"><ServerCog size={21} /></span><div><h2 className="font-semibold text-slate-900">{device.name}</h2><p className="text-xs text-slate-500">{device.code} · {device.manufacturer}{device.model ? ` ${device.model}` : ""}</p></div></div><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${device.status === "ACTIVE" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{device.status}</span></div>
            <div className="mt-5 grid grid-cols-2 gap-3 text-xs text-slate-500"><p>Adapter <span className="font-medium text-slate-700">{device.adapterType.replace("_", " ")}</span></p><p>Endpoint <span className="font-medium text-slate-700">{device.host ? `${device.host}:${device.port ?? ""}` : "Push API"}</span></p><p>Employee mappings <span className="font-medium text-slate-700">{device._count.mappings}</span></p><p>Punch records <span className="font-medium text-slate-700">{device._count.punchLogs}</span></p><p>Last seen <span className="font-medium text-slate-700">{device.lastSeenAt ? new Date(device.lastSeenAt).toLocaleString() : "Never"}</span></p><p>Last sync <span className="font-medium text-slate-700">{device.lastSyncAt ? new Date(device.lastSyncAt).toLocaleString() : "Never"}</span></p></div>
            {device.lastError && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{device.lastError}</p>}
            <div className="mt-5 flex flex-wrap gap-2">
              {canManage && <button className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50" disabled={checking === device.id || device.status !== "ACTIVE"} onClick={() => void probe(device.id)} type="button"><Activity size={14} />{checking === device.id ? "Checking..." : "Check connection"}</button>}
              {canManage && <button className="rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50" disabled={device.status !== "ACTIVE"} onClick={() => void sync(device.id)} type="button">Sync punches</button>}
              <Link className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700" href={`/device-management/punch-logs?deviceId=${device.id}`}>View punches</Link>
              {canManage && <button className="ml-auto rounded-lg px-3 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-100" onClick={() => void toggle(device)} type="button">{device.status === "ACTIVE" ? "Disable" : "Enable"}</button>}
            </div>
          </article>)}
        </section>
      )}
      <div className="flex items-center gap-2 text-xs text-slate-400"><Radio size={14} /> TCP checks connect only to explicitly registered private IPv4 endpoints.</div>
    </div>
  );
}
