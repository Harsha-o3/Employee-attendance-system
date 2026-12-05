"use client";

import { Fingerprint, KeyRound, Link2, Plus } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../../../../context/auth-context";
import { ApiError, apiGet, apiPost, apiPut } from "../../../../services/api";

type DeviceOption = { id: string; code: string; name: string };
type Employee = { id: string; employeeCode: string; fullName: string };
type Mapping = { id: string; deviceUserId: string; employee: Employee };

const initialForm = { code: "", name: "", manufacturer: "", model: "", serialNumber: "", adapterType: "PUSH_API" as "PUSH_API" | "TCP_PROBE", host: "", port: "" };

export default function DeviceRegistrationPage() {
  const { hasPermission } = useAuth();
  const [form, setForm] = useState(initialForm);
  const [devices, setDevices] = useState<DeviceOption[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [deviceId, setDeviceId] = useState("");
  const [deviceUserId, setDeviceUserId] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [mappings, setMappings] = useState<Mapping[]>([]);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const canManage = hasPermission("devices:manage");

  async function loadOptions() {
    try {
      const [deviceRows, employeePage] = await Promise.all([
        apiGet<DeviceOption[]>("/api/devices"),
        apiGet<{ items: Employee[] }>("/api/employees?pageSize=100&status=ACTIVE")
      ]);
      setDevices(deviceRows); setEmployees(employeePage.items);
      setDeviceId((current) => current && deviceRows.some((device) => device.id === current) ? current : deviceRows[0]?.id ?? "");
    } catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not load devices and employees."); }
  }
  async function loadMappings(id: string) {
    if (!id) { setMappings([]); return; }
    try { setMappings(await apiGet<Mapping[]>(`/api/devices/${id}/mappings`)); }
    catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not load employee mappings."); }
  }
  useEffect(() => { if (canManage) void loadOptions(); }, [canManage]);
  useEffect(() => { if (canManage) void loadMappings(deviceId); }, [deviceId, canManage]);

  async function register(event: FormEvent) {
    event.preventDefault(); setError(null); setNotice(null); setNewKey(null);
    try {
      const result = await apiPost<{ device: DeviceOption; integrationKey: string }>("/api/devices", {
        ...form, model: form.model || null, serialNumber: form.serialNumber || null,
        host: form.host || null, port: form.port ? Number(form.port) : null
      });
      setNewKey(result.integrationKey); setForm(initialForm); setDeviceId(result.device.id);
      setNotice("Device registered. Copy its integration key before leaving this page."); await loadOptions();
    } catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not register device."); }
  }

  async function saveMapping(event: FormEvent) {
    event.preventDefault(); setError(null); setNotice(null);
    try {
      await apiPut(`/api/devices/${deviceId}/mappings/${encodeURIComponent(deviceUserId)}`, { employeeId });
      setNotice("Employee mapping saved. Existing unmapped punches can now be synchronized."); setDeviceUserId(""); setEmployeeId(""); await loadMappings(deviceId);
    } catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not save employee mapping."); }
  }

  if (!canManage) return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm">You do not have permission to register or map devices.</section>;

  const field = "mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm";
  return (
    <div className="space-y-7">
      <div><p className="text-sm font-medium text-blue-700">Device integration</p><h1 className="mt-1 text-3xl font-semibold text-slate-900">Device registration &amp; mapping</h1><p className="mt-2 text-sm text-slate-500">Register punch devices, protect uploads with a unique key, and map device IDs to employee records.</p></div>
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}
      {newKey && <section className="rounded-2xl border border-amber-300 bg-amber-50 p-5"><div className="flex items-center gap-2 font-semibold text-amber-950"><KeyRound size={18} /> Device integration key</div><p className="mt-2 text-sm text-amber-800">This key is shown once. Copy it securely into the device connector; the server stores only its hash.</p><code className="mt-3 block break-all rounded-lg bg-white p-3 text-sm">{newKey}</code><button className="mt-3 text-sm font-semibold text-amber-900 underline" onClick={() => setNewKey(null)} type="button">I have saved the key</button></section>}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-5 flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-blue-50 text-blue-700"><Plus size={19} /></span><div><h2 className="font-semibold">Register a device</h2><p className="text-sm text-slate-500">Use Push API for an authenticated device connector or TCP Probe for a private LAN health check.</p></div></div>
        <form className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" onSubmit={register}>
          <label className="text-sm font-medium">Device code<input className={field} maxLength={40} value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} required /></label>
          <label className="text-sm font-medium">Device name<input className={field} maxLength={120} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required /></label>
          <label className="text-sm font-medium">Manufacturer<input className={field} maxLength={80} value={form.manufacturer} onChange={(event) => setForm({ ...form, manufacturer: event.target.value })} required /></label>
          <label className="text-sm font-medium">Model (optional)<input className={field} maxLength={80} value={form.model} onChange={(event) => setForm({ ...form, model: event.target.value })} /></label>
          <label className="text-sm font-medium">Serial number (optional)<input className={field} maxLength={120} value={form.serialNumber} onChange={(event) => setForm({ ...form, serialNumber: event.target.value })} /></label>
          <label className="text-sm font-medium">Adapter<select className={field} value={form.adapterType} onChange={(event) => setForm({ ...form, adapterType: event.target.value as typeof form.adapterType })}><option value="PUSH_API">Authenticated push API</option><option value="TCP_PROBE">TCP connectivity probe</option></select></label>
          {form.adapterType === "TCP_PROBE" && <>
            <label className="text-sm font-medium">Private IPv4 address<input className={field} placeholder="192.168.1.50" value={form.host} onChange={(event) => setForm({ ...form, host: event.target.value })} required /></label>
            <label className="text-sm font-medium">TCP port<input className={field} type="number" min={1} max={65535} value={form.port} onChange={(event) => setForm({ ...form, port: event.target.value })} required /></label>
          </>}
          <div className="sm:col-span-2 lg:col-span-3"><button className="rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white" type="submit">Register device</button></div>
        </form>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-5 flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-violet-50 text-violet-700"><Link2 size={19} /></span><div><h2 className="font-semibold">Map device user to employee</h2><p className="text-sm text-slate-500">Unmapped punches remain queued until an employee mapping exists.</p></div></div>
        {!devices.length ? <p className="text-sm text-slate-500">Register a device before creating employee mappings.</p> : <>
          <label className="mb-4 block max-w-lg text-sm font-medium">Device<select className={field} value={deviceId} onChange={(event) => setDeviceId(event.target.value)}>{devices.map((device) => <option value={device.id} key={device.id}>{device.name} · {device.code}</option>)}</select></label>
          <form className="grid gap-4 sm:grid-cols-3" onSubmit={saveMapping}>
            <label className="text-sm font-medium">Device user ID<input className={field} maxLength={120} value={deviceUserId} onChange={(event) => setDeviceUserId(event.target.value)} required /></label>
            <label className="text-sm font-medium">Employee<select className={field} value={employeeId} onChange={(event) => setEmployeeId(event.target.value)} required><option value="">Select employee</option>{employees.map((employee) => <option value={employee.id} key={employee.id}>{employee.fullName} · {employee.employeeCode}</option>)}</select></label>
            <div className="flex items-end"><button className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white" type="submit">Save mapping</button></div>
          </form>
          <div className="mt-5 divide-y divide-slate-100">{mappings.map((mapping) => <div className="flex items-center justify-between gap-3 py-3 text-sm" key={mapping.id}><span className="flex items-center gap-2"><Fingerprint size={16} className="text-slate-400" /> Device user <strong>{mapping.deviceUserId}</strong></span><span className="text-slate-600">{mapping.employee.fullName} · {mapping.employee.employeeCode}</span></div>)}{!mappings.length && <p className="pt-4 text-sm text-slate-500">No mappings configured for this device.</p>}</div>
        </>}
      </section>
    </div>
  );
}
