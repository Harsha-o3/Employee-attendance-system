"use client";

import { Fingerprint } from "lucide-react";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiError, apiGet } from "../../../../services/api";

type EmployeeLookup = {
  employeeCode: string;
  fullName: string;
  employmentCategory: string;
  employmentStatus: string;
  department: { name: string } | null;
};

export default function EmployeeLookupPage() {
  const { employeeCode } = useParams<{ employeeCode: string }>();
  const [employee, setEmployee] = useState<EmployeeLookup | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiGet<EmployeeLookup>(`/api/employees/qr-lookup?code=${encodeURIComponent(employeeCode)}`)
      .then((result) => { if (active) setEmployee(result); })
      .catch((cause) => {
        if (active) setError(cause instanceof ApiError ? cause.message : "Could not look up this employee.");
      });
    return () => { active = false; };
  }, [employeeCode]);

  return (
    <div className="mx-auto max-w-xl">
      <section className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <Fingerprint className="mx-auto text-blue-700" size={34} />
        <h1 className="mt-4 text-2xl font-semibold text-slate-900">Employee QR lookup</h1>
        {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
        {!error && !employee && <p className="mt-4 text-sm text-slate-500">Checking your access…</p>}
        {employee && (
          <div className="mt-6 rounded-xl bg-slate-50 p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Employee code</p>
            <p className="mt-1 text-lg font-semibold text-slate-900">{employee.employeeCode}</p>
            <p className="mt-3 text-xl font-semibold text-slate-900">{employee.fullName}</p>
            <p className="mt-1 text-sm text-slate-600">{employee.department?.name ?? "Unassigned"} · {employee.employmentCategory.replaceAll("_", " ")}</p>
            <p className="mt-2 text-xs text-slate-500">Employment status: {employee.employmentStatus}</p>
          </div>
        )}
        <p className="mt-5 text-xs leading-5 text-slate-500">Only authorized signed-in users can access this employee lookup.</p>
      </section>
    </div>
  );
}
