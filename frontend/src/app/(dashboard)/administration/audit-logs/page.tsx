"use client";

import { ScrollText } from "lucide-react";
import { useEffect, useState } from "react";
import { useAuth } from "../../../../context/auth-context";
import { ApiError, apiGet } from "../../../../services/api";

type AuditEntry = {
  id: string;
  action: string;
  resource: string;
  statusCode: number;
  createdAt: string;
  actor: { id: string; email: string; fullName: string } | null;
};
type AuditPage = { items: AuditEntry[]; meta: { page: number; pageSize: number; total: number } };

export default function AuditLogsPage() {
  const { hasPermission } = useAuth();
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AuditPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiGet<AuditPage>(`/api/audit-logs?page=${page}&pageSize=25`)
      .then((result) => { if (active) setData(result); })
      .catch((cause) => {
        if (active) setError(cause instanceof ApiError ? cause.message : "Could not load the audit log.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [page]);

  if (!hasPermission("audit:read")) {
    return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">You do not have permission to view audit history.</section>;
  }

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-medium text-blue-700">Administration &amp; compliance</p>
        <h1 className="mt-1 flex items-center gap-2 text-3xl font-semibold tracking-tight text-slate-900"><ScrollText size={27} /> Audit log</h1>
        <p className="mt-2 text-sm text-slate-500">Authenticated API mutations, actor, resource and outcome. Request bodies, passwords and tokens are never recorded.</p>
      </header>
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr><th className="px-5 py-3">Time</th><th className="px-5 py-3">Actor</th><th className="px-5 py-3">Action</th><th className="px-5 py-3">Resource</th><th className="px-5 py-3">Result</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data?.items.map((entry) => (
                <tr key={entry.id}>
                  <td className="px-5 py-3.5 text-slate-600">{new Date(entry.createdAt).toLocaleString()}</td>
                  <td className="px-5 py-3.5"><p className="font-medium text-slate-800">{entry.actor?.fullName ?? "Deleted account"}</p><p className="text-xs text-slate-500">{entry.actor?.email ?? "—"}</p></td>
                  <td className="px-5 py-3.5 font-medium text-slate-700">{entry.action}</td>
                  <td className="px-5 py-3.5 font-mono text-xs text-slate-600">{entry.resource}</td>
                  <td className="px-5 py-3.5"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${entry.statusCode < 400 ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>{entry.statusCode}</span></td>
                </tr>
              ))}
              {!loading && data?.items.length === 0 && <tr><td className="px-5 py-12 text-center text-slate-500" colSpan={5}>No audit events have been recorded.</td></tr>}
              {loading && <tr><td className="px-5 py-12 text-center text-slate-500" colSpan={5}>Loading audit history…</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-sm">
          <p className="text-slate-500">{data?.meta.total ?? 0} events</p>
          <div className="flex items-center gap-2">
            <button className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium disabled:opacity-40" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)} type="button">Previous</button>
            <span className="text-xs text-slate-500">Page {page}</span>
            <button className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium disabled:opacity-40" disabled={!data || page * data.meta.pageSize >= data.meta.total || loading} onClick={() => setPage((current) => current + 1)} type="button">Next</button>
          </div>
        </div>
      </section>
    </div>
  );
}
