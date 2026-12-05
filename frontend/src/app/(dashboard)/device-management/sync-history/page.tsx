"use client";

import { useEffect, useState } from "react";
import { useAuth } from "../../../../context/auth-context";
import { ApiError, apiGet } from "../../../../services/api";

type SyncRun = { id: string; status: string; receivedCount: number; processedCount: number; duplicateCount: number; unmappedCount: number; failedCount: number; startedAt: string; completedAt: string | null; errorMessage: string | null; device: { code: string; name: string } };

export default function SyncHistoryPage() {
  const { hasPermission } = useAuth();
  const [runs, setRuns] = useState<SyncRun[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (hasPermission("devices:read")) apiGet<SyncRun[]>("/api/devices/sync-history").then(setRuns).catch((cause) => setError(cause instanceof ApiError ? cause.message : "Could not load synchronization history."));
  }, [hasPermission]);
  if (!hasPermission("devices:read")) return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm">You do not have permission to view sync history.</section>;
  return (
    <div className="space-y-6">
      <div><p className="text-sm font-medium text-blue-700">Device integration</p><h1 className="mt-1 text-3xl font-semibold text-slate-900">Synchronization history</h1><p className="mt-2 text-sm text-slate-500">Punch batches received and processing results for each device.</p></div>
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-5 py-3">Started</th><th className="px-5 py-3">Device</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Received</th><th className="px-5 py-3">Processed</th><th className="px-5 py-3">Duplicate</th><th className="px-5 py-3">Unmapped</th><th className="px-5 py-3">Failed</th></tr></thead><tbody className="divide-y divide-slate-100">{runs.map((run) => <tr key={run.id}><td className="whitespace-nowrap px-5 py-4">{new Date(run.startedAt).toLocaleString()}</td><td className="px-5 py-4"><p className="font-medium">{run.device.name}</p><p className="text-xs text-slate-500">{run.device.code}</p></td><td className="px-5 py-4">{run.status}{run.errorMessage && <p className="mt-1 text-xs text-red-600">{run.errorMessage}</p>}</td><td className="px-5 py-4">{run.receivedCount}</td><td className="px-5 py-4">{run.processedCount}</td><td className="px-5 py-4">{run.duplicateCount}</td><td className="px-5 py-4">{run.unmappedCount}</td><td className="px-5 py-4">{run.failedCount}</td></tr>)}</tbody></table></div>{!runs.length && <p className="px-5 py-12 text-center text-sm text-slate-500">No synchronization runs yet.</p>}</section>
    </div>
  );
}
