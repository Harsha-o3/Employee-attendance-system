"use client";

import { ArrowRight, Search, UserRound, UserRoundPlus, UsersRound } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../../context/auth-context";
import { ApiError, apiGet } from "../../services/api";
import type { Employee, EmployeePage, EmploymentCategory, EmploymentStatus, Gender } from "../../types/employees";
import { formatCategory, formatGender, formatStatus } from "../../types/employees";

type Props = {
  category?: EmploymentCategory;
  departmentId?: string;
  status?: EmploymentStatus | "ALL";
  gender?: Gender | "ALL";
  title?: string;
  description?: string;
};

const pageSize = 20;
const selectClass = "rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none focus:border-blue-600 focus:ring-4 focus:ring-blue-100";

export function EmployeeDirectory({
  category,
  departmentId,
  status: initialStatus = "ACTIVE",
  gender: initialGender = "ALL",
  title = "Employee directory",
  description = "Search and manage employee records."
}: Props) {
  const { hasPermission } = useAuth();
  const canManage = hasPermission("employees:manage");
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [status, setStatus] = useState<EmploymentStatus | "ALL">(initialStatus);
  const [gender, setGender] = useState<Gender | "ALL">(initialGender);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    setError(null);
    const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    if (appliedSearch) query.set("search", appliedSearch);
    if (category) query.set("category", category);
    if (departmentId) query.set("departmentId", departmentId);
    if (status !== "ALL") query.set("status", status);
    if (gender !== "ALL") query.set("gender", gender);
    try {
      const result = await apiGet<EmployeePage<Employee>>(`/api/employees?${query.toString()}`);
      setEmployees(result.items);
      setTotal(result.meta.total);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not load employee records.");
    } finally {
      setLoading(false);
    }
  }, [appliedSearch, category, departmentId, gender, page, status]);

  useEffect(() => {
    if (hasPermission("employees:read")) {
      void loadEmployees();
    } else {
      setLoading(false);
    }
  }, [hasPermission, loadEmployees]);

  useEffect(() => {
    setStatus(initialStatus);
    setGender(initialGender);
    setPage(1);
  }, [initialGender, initialStatus]);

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
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-medium text-blue-700">Employees</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-900">{title}</h1>
          <p className="mt-2 text-sm text-slate-500">{description}</p>
        </div>
        {canManage && (
          <Link className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800" href="/employees/add-employee">
            <UserRoundPlus size={17} /> Register employee
          </Link>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { label: "Directory", href: "/employees/directory" },
          { label: "On-Role", href: "/employees/on-role" },
          { label: "Off-Role", href: "/employees/off-role" },
          { label: "Exit history", href: "/employees/exit-history" }
        ].map((tab) => (
          <Link
            className={`rounded-full border px-3.5 py-2 text-sm font-medium ${category === "ON_ROLE" && tab.label === "On-Role" || category === "OFF_ROLE" && tab.label === "Off-Role" || !category && tab.label === "Directory" ? "border-blue-700 bg-blue-700 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}
            href={tab.href}
            key={tab.href}
          >
            {tab.label}
          </Link>
        ))}
      </div>

      {error && <p aria-live="polite" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <form className="flex flex-col gap-3 border-b border-slate-200 p-4 lg:flex-row" onSubmit={applySearch}>
          <label className="relative min-w-56 flex-1">
            <span className="sr-only">Search employees</span>
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={17} />
            <input className="w-full rounded-lg border border-slate-300 py-2.5 pl-10 pr-3 text-sm outline-none focus:border-blue-600 focus:ring-4 focus:ring-blue-100" onChange={(event) => setSearch(event.target.value)} placeholder="Search by name, ID, qualification, or location" value={search} />
          </label>
          <select aria-label="Filter by status" className={selectClass} onChange={(event) => { setStatus(event.target.value as EmploymentStatus | "ALL"); setPage(1); }} value={status}>
            <option value="ALL">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
            <option value="EXITED">Exited</option>
          </select>
          <select aria-label="Filter by gender" className={selectClass} onChange={(event) => { setGender(event.target.value as Gender | "ALL"); setPage(1); }} value={gender}>
            <option value="ALL">All genders</option>
            <option value="FEMALE">Female</option>
            <option value="MALE">Male</option>
            <option value="OTHER">Other</option>
            <option value="PREFER_NOT_TO_DISCLOSE">Prefer not to disclose</option>
          </select>
          <button className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50" type="submit">
            <Search size={16} /> Search
          </button>
        </form>

        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-blue-50 text-blue-700"><UsersRound size={18} /></span>
            <div>
              <h2 className="font-semibold text-slate-900">Employee records</h2>
              <p className="text-xs text-slate-500">{total} {total === 1 ? "employee" : "employees"}</p>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="h-56 animate-pulse bg-slate-50" />
        ) : employees.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Employee</th>
                  <th className="px-5 py-3 font-semibold">Category</th>
                  <th className="px-5 py-3 font-semibold">Gender</th>
                  <th className="px-5 py-3 font-semibold">Department</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold">Joined</th>
                  <th className="px-5 py-3 font-semibold"><span className="sr-only">View profile</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {employees.map((employee) => (
                  <tr className="hover:bg-slate-50/70" key={employee.id}>
                    <td className="px-5 py-4">
                      <p className="font-medium text-slate-900">{employee.fullName}</p>
                      <p className="mt-0.5 text-xs text-slate-500">{employee.employeeCode}{employee.designation ? ` · ${employee.designation}` : ""}</p>
                    </td>
                    <td className="px-5 py-4 text-slate-600">{formatCategory(employee.employmentCategory)}</td>
                    <td className="px-5 py-4 text-slate-600">{formatGender(employee.gender)}</td>
                    <td className="px-5 py-4 text-slate-600">{employee.department?.name ?? "Unassigned"}{employee.section ? ` / ${employee.section}` : ""}</td>
                    <td className="px-5 py-4">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${employee.employmentStatus === "ACTIVE" ? "bg-emerald-50 text-emerald-700" : employee.employmentStatus === "EXITED" ? "bg-red-50 text-red-700" : "bg-slate-100 text-slate-600"}`}>
                        {formatStatus(employee.employmentStatus)}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-slate-500">{employee.dateOfJoining ? new Date(`${employee.dateOfJoining.slice(0, 10)}T00:00:00`).toLocaleDateString() : "—"}</td>
                    <td className="px-5 py-4 text-right">
                      <Link aria-label={`View ${employee.fullName}'s profile`} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50" href={`/employees/employee-profile/${employee.id}`}>
                        Profile <ArrowRight size={14} />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-6 py-14 text-center">
            <UserRound className="mx-auto text-slate-300" size={32} />
            <p className="mt-3 font-medium text-slate-800">No employees found</p>
            <p className="mt-1 text-sm text-slate-500">{canManage ? "Register an employee or adjust your filters." : "Try changing the search or filters."}</p>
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
