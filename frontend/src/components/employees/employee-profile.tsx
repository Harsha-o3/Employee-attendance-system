"use client";

import { ArrowLeft, BriefcaseBusiness, CalendarDays, Mail, Phone, UserRound } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { EmployeeForm } from "./employee-form";
import { useAuth } from "../../context/auth-context";
import { ApiError, apiGet, apiPatch } from "../../services/api";
import {
  formatCategory,
  formatGender,
  formatJoiningStatus,
  formatStatus,
  getEmployeeFormValues,
  type DepartmentOption,
  type Employee,
  type EmployeeFormValues,
  type EmploymentStatus
} from "../../types/employees";

type Props = { employeeId: string };

function localDate(value: string): string {
  return new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString();
}

function today(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function EmployeeProfile({ employeeId }: Props) {
  const { hasPermission } = useAuth();
  const canManage = hasPermission("employees:manage");
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [form, setForm] = useState<EmployeeFormValues>(() => getEmployeeFormValues());
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [nextStatus, setNextStatus] = useState<EmploymentStatus>("ACTIVE");
  const [exitDate, setExitDate] = useState("");
  const [exitReason, setExitReason] = useState("");
  const [exitNotes, setExitNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [employeeRecord, departmentOptions] = await Promise.all([
        apiGet<Employee>(`/api/employees/${employeeId}`),
        apiGet<DepartmentOption[]>("/api/employees/departments")
      ]);
      setEmployee(employeeRecord);
      setForm(getEmployeeFormValues(employeeRecord));
      setDepartments(departmentOptions);
      setNextStatus(employeeRecord.employmentStatus);
      const latestExit = employeeRecord.exitHistory?.[0];
      setExitDate(latestExit ? latestExit.exitDate.slice(0, 10) : "");
      setExitReason(latestExit?.reason ?? "");
      setExitNotes(latestExit?.notes ?? "");
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not load this employee profile.");
    } finally {
      setLoading(false);
    }
  }, [employeeId]);

  useEffect(() => {
    if (hasPermission("employees:read")) {
      void load();
    } else {
      setLoading(false);
    }
  }, [hasPermission, load]);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await apiPatch<Employee>(`/api/employees/${employeeId}`, {
        ...form,
        email: form.email.trim() || "",
        phoneNumber: form.phoneNumber.trim() || null,
        contractEndDate: form.contractEndDate || null,
        departmentId: form.departmentId || null
      });
      setEmployee((current) => current ? { ...current, ...updated } : updated);
      setForm(getEmployeeFormValues(updated));
      setNotice("Employee profile updated.");
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not update this employee profile.");
    } finally {
      setSaving(false);
    }
  }

  async function saveStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const body = nextStatus === "EXITED"
        ? { employmentStatus: nextStatus, exitDate, exitReason, exitNotes }
        : { employmentStatus: nextStatus };
      const updated = await apiPatch<Employee>(`/api/employees/${employeeId}/status`, body);
      setEmployee(updated);
      setNextStatus(updated.employmentStatus);
      const latestExit = updated.exitHistory?.[0];
      setExitDate(latestExit ? latestExit.exitDate.slice(0, 10) : "");
      setExitReason(latestExit?.reason ?? "");
      setExitNotes(latestExit?.notes ?? "");
      setNotice("Employment status updated.");
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not update employment status.");
    } finally {
      setSaving(false);
    }
  }

  if (!hasPermission("employees:read")) {
    return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">You do not have permission to view employee profiles.</section>;
  }

  if (loading) return <div className="h-72 animate-pulse rounded-2xl bg-white" />;

  if (!employee) {
    return (
      <div className="space-y-5">
        {error && <p aria-live="polite" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
        <Link className="inline-flex items-center gap-2 text-sm font-semibold text-blue-700" href="/employees/directory"><ArrowLeft size={16} /> Back to directory</Link>
      </div>
    );
  }

  const detailItems = [
    { label: "Employee ID", value: employee.employeeCode, icon: BriefcaseBusiness },
    { label: "Gender", value: formatGender(employee.gender), icon: UserRound },
    { label: "Age", value: employee.age ?? "Not provided", icon: UserRound },
    { label: "Qualification", value: employee.qualification ?? "Not provided", icon: BriefcaseBusiness },
    { label: "Experience", value: employee.experience ?? "Not provided", icon: BriefcaseBusiness },
    { label: "Pass-out year", value: employee.passOutYear ?? "Not provided", icon: CalendarDays },
    { label: "Location", value: employee.location ?? "Not provided", icon: BriefcaseBusiness },
    { label: "Designation", value: employee.designation ?? "Not provided", icon: BriefcaseBusiness },
    { label: "Employment category", value: formatCategory(employee.employmentCategory), icon: BriefcaseBusiness },
    { label: "Department", value: employee.department?.name ?? "Unassigned", icon: BriefcaseBusiness },
    { label: "Section", value: employee.section ?? "Not provided", icon: BriefcaseBusiness },
    { label: "Joining status", value: formatJoiningStatus(employee.joiningStatus), icon: BriefcaseBusiness },
    { label: "Date of joining", value: employee.dateOfJoining ? localDate(employee.dateOfJoining) : "Not provided", icon: CalendarDays },
    { label: "Date of leaving", value: employee.dateOfLeaving ? localDate(employee.dateOfLeaving) : "Not provided", icon: CalendarDays },
    { label: "Contract end date", value: employee.contractEndDate ? localDate(employee.contractEndDate) : "No contract end date", icon: CalendarDays },
    { label: "Email", value: employee.email ?? "Not provided", icon: Mail },
    { label: "Phone", value: employee.phoneNumber ?? "Not provided", icon: Phone }
  ];

  return (
    <div className="space-y-6">
      <Link className="inline-flex items-center gap-2 text-sm font-semibold text-blue-700 hover:text-blue-900" href="/employees/directory"><ArrowLeft size={16} /> Employee directory</Link>
      <header className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:p-6">
        <div className="flex items-center gap-4">
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-blue-50 text-blue-700"><UserRound size={25} /></span>
          <div>
            <p className="text-sm font-medium text-blue-700">{employee.employeeCode}</p>
            <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-slate-900">{employee.fullName}</h1>
            <p className="mt-1 text-sm text-slate-500">{employee.department?.name ?? "No department assigned"}</p>
          </div>
        </div>
        <span className={`w-fit rounded-full px-3 py-1.5 text-sm font-semibold ${employee.employmentStatus === "ACTIVE" ? "bg-emerald-50 text-emerald-700" : employee.employmentStatus === "EXITED" ? "bg-red-50 text-red-700" : "bg-slate-100 text-slate-600"}`}>
          {formatStatus(employee.employmentStatus)}
        </span>
      </header>

      {error && <p aria-live="polite" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {notice && <p aria-live="polite" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {detailItems.map(({ label, value, icon: Icon }) => (
          <article className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4" key={label}>
            <span className="rounded-lg bg-slate-100 p-2 text-slate-500"><Icon size={16} /></span>
            <div><p className="text-xs font-medium uppercase tracking-wide text-slate-400">{label}</p><p className="mt-1 break-words text-sm font-medium text-slate-800">{value}</p></div>
          </article>
        ))}
      </section>

      {canManage && (
        <section className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Edit employee details</h2>
            <p className="mt-1 text-sm text-slate-500">Update employee, education, work, and contact details.</p>
          </div>
          <EmployeeForm departments={departments} onChange={setForm} onSubmit={saveProfile} saving={saving} submitLabel="Save profile" value={form} />
        </section>
      )}

      {canManage && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-5">
            <h2 className="text-lg font-semibold text-slate-900">Employment status</h2>
            <p className="mt-1 text-sm text-slate-500">Record an exit or reactivate an employee without deleting their history.</p>
          </div>
          <form className="grid gap-4 sm:grid-cols-2" onSubmit={saveStatus}>
            <label className="text-sm font-medium text-slate-700">
              Status
              <select className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-600 focus:ring-4 focus:ring-blue-100" disabled={saving} onChange={(event) => {
                const status = event.target.value as EmploymentStatus;
                setNextStatus(status);
                if (status === "EXITED" && !exitDate) setExitDate(today());
              }} value={nextStatus}>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
                <option value="EXITED">Exited</option>
              </select>
            </label>
            {nextStatus === "EXITED" && (
              <>
                <label className="text-sm font-medium text-slate-700">
                  Exit date
                  <input className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-600 focus:ring-4 focus:ring-blue-100" disabled={saving} onChange={(event) => setExitDate(event.target.value)} required type="date" value={exitDate} />
                </label>
                <label className="text-sm font-medium text-slate-700 sm:col-span-2">
                  Reason for exit
                  <input className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-600 focus:ring-4 focus:ring-blue-100" disabled={saving} maxLength={255} minLength={2} onChange={(event) => setExitReason(event.target.value)} required value={exitReason} />
                </label>
                <label className="text-sm font-medium text-slate-700 sm:col-span-2">
                  Notes <span className="font-normal text-slate-400">(optional)</span>
                  <textarea className="mt-1.5 w-full resize-y rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-600 focus:ring-4 focus:ring-blue-100" disabled={saving} maxLength={1000} onChange={(event) => setExitNotes(event.target.value)} rows={3} value={exitNotes} />
                </label>
              </>
            )}
            <div className="sm:col-span-2">
              <button className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60" disabled={saving} type="submit">{saving ? "Saving..." : "Update status"}</button>
            </div>
          </form>
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="font-semibold text-slate-900">Exit history</h2>
          <p className="mt-1 text-xs text-slate-500">Past exits remain recorded if this employee is reactivated.</p>
        </div>
        {employee.exitHistory?.length ? (
          <div className="divide-y divide-slate-100">
            {employee.exitHistory.map((exit) => (
              <article className="px-5 py-4" key={exit.id}>
                <div className="flex flex-wrap justify-between gap-2">
                  <p className="font-medium text-slate-800">{exit.reason}</p>
                  <time className="text-sm text-slate-500">{localDate(exit.exitDate)}</time>
                </div>
                {exit.notes && <p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">{exit.notes}</p>}
              </article>
            ))}
          </div>
        ) : (
          <p className="px-5 py-8 text-sm text-slate-500">No exit history recorded.</p>
        )}
      </section>
    </div>
  );
}
