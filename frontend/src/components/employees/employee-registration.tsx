"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { EmployeeForm } from "./employee-form";
import { useAuth } from "../../context/auth-context";
import { ApiError, apiGet, apiPost } from "../../services/api";
import { getEmployeeFormValues, type DepartmentOption, type Employee, type EmployeeFormValues } from "../../types/employees";

export function EmployeeRegistration() {
  const router = useRouter();
  const { hasPermission } = useAuth();
  const [form, setForm] = useState<EmployeeFormValues>(() => getEmployeeFormValues());
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [loadingDepartments, setLoadingDepartments] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiGet<DepartmentOption[]>("/api/employees/departments")
      .then((result) => { if (active) setDepartments(result); })
      .catch((cause) => {
        if (active) setError(cause instanceof ApiError ? cause.message : "Could not load departments.");
      })
      .finally(() => { if (active) setLoadingDepartments(false); });
    return () => { active = false; };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const employee = await apiPost<Employee>("/api/employees", {
        ...form,
        email: form.email.trim() || "",
        phoneNumber: form.phoneNumber.trim() || null,
        contractEndDate: form.contractEndDate || null,
        departmentId: form.departmentId || null
      });
      router.push(`/employees/employee-profile/${employee.id}`);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not register this employee.");
    } finally {
      setSaving(false);
    }
  }

  if (!hasPermission("employees:manage")) {
    return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">You do not have permission to register employees.</section>;
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-blue-700">Employees</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-900">Register employee</h1>
        <p className="mt-2 text-sm text-slate-500">Add an employee record and set their employment category and gender classification.</p>
      </div>
      {error && <p aria-live="polite" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {loadingDepartments && <div className="h-20 animate-pulse rounded-2xl bg-white" />}
      <EmployeeForm
        departments={departments}
        onChange={setForm}
        onSubmit={handleSubmit}
        saving={saving}
        submitLabel="Register employee"
        value={form}
      />
    </div>
  );
}
