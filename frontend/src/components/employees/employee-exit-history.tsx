"use client";

import { History, Search } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../../context/auth-context";
import { ApiError, apiGet } from "../../services/api";
import type { EmployeeExit, EmployeePage } from "../../types/employees";
import { formatCategory, formatGender } from "../../types/employees";

type ExitRecord = EmployeeExit & {
  employee: {
    id: string;
    employeeCode: string;
    fullName: string;
    gender: "MALE" | "FEMALE" | "OTHER" | "PREFER_NOT_TO_DISCLOSE";
    employmentCategory: "ON_ROLE" | "OFF_ROLE";
    department: { id: string; name: string } | null;
  };
};

const pageSize = 20;

function localDate(value: string): string {
  return new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString();
}

export function EmployeeExitHistory() {
  const { hasPermission } = useAuth();
  const [records, setRecords] = useState<ExitRecord[]>([]);
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    if (appliedSearch) query.set("search", appliedSearch);
    try {
      const result = await apiGet<EmployeePage<ExitRecord>>(`/api/employees/exit-history?${query.toString()}`);
      setRecords(result.items);
      setTotal(result.meta.total);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not load employee exit history.");
    } finally {
      setLoading(false);
    }
  }, [appliedSearch, page]);

  useEffect(() => {
    if (hasPermission("employees:read")) {
      void load();
    } else {
      setLoading(false);
    }
  }, [hasPermission, load]);

  function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setAppliedSearch(search.trim());
  }

  if (!hasPermission("employees:read")) {
    return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">You do not have permission to view employee records.</section>;
  }

  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-blue-700">Employees</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-900">Exit history</h1>
        <p className="mt-2 text-sm text-slate-500">A permanent record of employee exits, including employees who later return.</p>
      </div>
      <form className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row" onSubmit={applySearch}>
        <label className="relative min-w-56 flex-1">
          <span className="sr-only">Search exit history</span>
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={17} />
          <input className="w-full rounded-lg border border-slate-300 py-2.5 pl-10 pr-3 text-sm outline-none focus:border-blue-600 focus:ring-4 focus:ring-blue-100" onChange={(event) => setSearch(event.target.value)} placeholder="Search by employee name, ID, or email" value={search} />
        </label>
        <button className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50" type="submit"><Search size={16} /> Search</button>
      </form>

      {error && <p aria-live="polite" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-slate-100 text-slate-600"><History size={18} /></span>
          <div>
            <h2 className="font-semibold text-slate-900">Recorded exits</h2>
            <p className="text-xs text-slate-500">{total} {total === 1 ? "record" : "records"}</p>
          </div>
        </div>
        {loading ? (
          <div className="h-52 animate-pulse bg-slate-50" />
        ) : records.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[800px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Employee</th>
                  <th className="px-5 py-3 font-semibold">Exit date</th>
                  <th className="px-5 py-3 font-semibold">Reason</th>
                  <th className="px-5 py-3 font-semibold">Category</th>
                  <th className="px-5 py-3 font-semibold">Gender</th>
                  <th className="px-5 py-3 font-semibold">Department</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {records.map((record) => (
                  <tr className="align-top hover:bg-slate-50/70" key={record.id}>
                    <td className="px-5 py-4">
                      <Link className="font-medium text-blue-700 hover:text-blue-900" href={`/employees/employee-profile/${record.employee.id}`}>{record.employee.fullName}</Link>
                      <p className="mt-0.5 text-xs text-slate-500">{record.employee.employeeCode}</p>
                    </td>
                    <td className="whitespace-nowrap px-5 py-4 text-slate-600">{localDate(record.exitDate)}</td>
                    <td className="max-w-sm px-5 py-4">
                      <p className="font-medium text-slate-800">{record.reason}</p>
                      {record.notes && <p className="mt-1 whitespace-pre-wrap text-xs text-slate-500">{record.notes}</p>}
                    </td>
                    <td className="px-5 py-4 text-slate-600">{formatCategory(record.employee.employmentCategory)}</td>
                    <td className="px-5 py-4 text-slate-600">{formatGender(record.employee.gender)}</td>
                    <td className="px-5 py-4 text-slate-600">{record.employee.department?.name ?? "Unassigned"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-6 py-14 text-center">
            <History className="mx-auto text-slate-300" size={32} />
            <p className="mt-3 font-medium text-slate-800">No exit history found</p>
            <p className="mt-1 text-sm text-slate-500">When an employee is marked as exited, the record will appear here.</p>
          </div>
        )}
        {!loading && total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-4">
            <p className="text-xs text-slate-500">Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}</p>
            <div className="flex gap-2">
              <button className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-700 disabled:opacity-40" disabled={page <= 1} onClick={() => setPage((current) => current - 1)} type="button">Previous</button>
              <span className="px-2 py-1.5 text-sm text-slate-500">Page {page} of {pageCount}</span>
              <button className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-700 disabled:opacity-40" disabled={page >= pageCount} onClick={() => setPage((current) => current + 1)} type="button">Next</button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
