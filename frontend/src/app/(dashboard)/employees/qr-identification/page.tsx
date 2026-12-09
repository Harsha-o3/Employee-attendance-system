"use client";

import { Download, Fingerprint, Search } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState, type FormEvent } from "react";
import { ApiError, apiGet } from "../../../../services/api";

type Employee = { id: string; employeeCode: string; fullName: string };
type EmployeePage = { items: Employee[]; meta: { total: number } };

export default function EmployeeQrPage() {
  const [search, setSearch] = useState("");
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [qrImage, setQrImage] = useState<string | null>(null);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    const query = search.trim() ? `&search=${encodeURIComponent(search.trim())}` : "";
    apiGet<EmployeePage>(`/api/employees?page=1&pageSize=100${query}`)
      .then((result) => { if (active) setEmployees(result.items); })
      .catch((cause) => {
        if (active) setError(cause instanceof ApiError ? cause.message : "Could not load employee records.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [search]);

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!employee) return;
    setError(null);
    try {
      const lookupUrl = new URL(`/employee-lookup/${encodeURIComponent(employee.employeeCode)}`, window.location.origin).toString();
      setQrImage(await QRCode.toDataURL(lookupUrl, { errorCorrectionLevel: "M", margin: 2, width: 320 }));
      setQrUrl(lookupUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not generate the employee QR code.");
    }
  }

  function download() {
    if (!qrImage || !employee) return;
    const anchor = document.createElement("a");
    anchor.href = qrImage;
    anchor.download = `employee-${employee.employeeCode}-qr.png`;
    anchor.click();
  }

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-medium text-blue-700">Employee management</p>
        <h1 className="mt-1 flex items-center gap-2 text-3xl font-semibold tracking-tight text-slate-900"><Fingerprint size={27} /> Employee QR identification</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">Scanning shows a minimal employee profile. Employees must sign in to view their own attendance and other self-service data.</p>
      </header>
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <form className="space-y-4" onSubmit={generate}>
            <label className="block text-sm font-medium text-slate-700">
              Search employee
              <span className="relative mt-1.5 block">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                <input className="w-full rounded-lg border border-slate-300 py-2.5 pl-9 pr-3 outline-none focus:border-blue-600 focus:ring-4 focus:ring-blue-100" onChange={(event) => setSearch(event.target.value)} placeholder="Name or employee code" value={search} />
              </span>
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Employee record
              <select className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5" onChange={(event) => {
                const selected = employees.find(({ id }) => id === event.target.value) ?? null;
                setEmployee(selected);
                setQrImage(null);
                setQrUrl(null);
              }} value={employee?.id ?? ""}>
                <option value="">Select an employee</option>
                {employees.map((item) => <option key={item.id} value={item.id}>{item.employeeCode} — {item.fullName}</option>)}
              </select>
            </label>
            {loading && <p className="text-xs text-slate-500">Searching employees…</p>}
            {!loading && employees.length === 0 && <p className="text-xs text-slate-500">No matching employee records.</p>}
            <button className="rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50" disabled={!employee} type="submit">Generate QR code</button>
          </form>
        </section>
        <section className="grid min-h-72 place-items-center rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          {qrImage && employee ? (
            <div className="text-center">
              <img alt={`Employee lookup QR code for ${employee.employeeCode}`} className="mx-auto h-64 w-64" height={256} src={qrImage} width={256} />
              <p className="mt-2 font-semibold text-slate-900">{employee.employeeCode}</p>
              <p className="text-sm text-slate-500">{employee.fullName}</p>
              {qrUrl && <p className="mt-2 max-w-xs break-all text-xs text-slate-500">{qrUrl}</p>}
              <button className="mt-4 inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50" onClick={download} type="button"><Download size={15} />Download PNG</button>
            </div>
          ) : (
            <div className="text-center text-slate-400">
              <Fingerprint className="mx-auto" size={38} />
              <p className="mt-3 text-sm">Select an employee to generate their QR code.</p>
            </div>
          )}
        </section>
      </div>
      <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900">For scans without internet, the app server must still be running and the phone must be on the same local network. Generate the QR while accessing the app through a LAN address or hostname that the phone can reach, and set backend CORS_ORIGIN to that app address. The same-origin API proxy handles the API connection; a localhost QR link only works on the computer running the app. A QR code cannot show updated attendance when the server is unreachable.</p>
      <p className="text-xs leading-5 text-slate-500">The QR opens a public minimal profile and is not proof of identity. Attendance history and other personal data require the employee to sign in to their linked account.</p>
    </div>
  );
}
