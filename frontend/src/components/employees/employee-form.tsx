"use client";

import type { DepartmentOption, EmployeeFormValues, Gender, EmploymentCategory } from "../../types/employees";

type Props = {
  value: EmployeeFormValues;
  departments: DepartmentOption[];
  disabled?: boolean;
  submitLabel: string;
  saving?: boolean;
  onChange: (value: EmployeeFormValues) => void;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
};

const fieldClass = "mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-blue-600 focus:ring-4 focus:ring-blue-100 disabled:bg-slate-50";
const genders: Array<{ value: Gender; label: string }> = [
  { value: "FEMALE", label: "Female" },
  { value: "MALE", label: "Male" },
  { value: "OTHER", label: "Other" },
  { value: "PREFER_NOT_TO_DISCLOSE", label: "Prefer not to disclose" }
];
const categories: Array<{ value: EmploymentCategory; label: string }> = [
  { value: "ON_ROLE", label: "On-Role" },
  { value: "OFF_ROLE", label: "Off-Role" }
];

export function EmployeeForm({ value, departments, disabled = false, submitLabel, saving = false, onChange, onSubmit }: Props) {
  function update<Key extends keyof EmployeeFormValues>(key: Key, next: EmployeeFormValues[Key]) {
    onChange({ ...value, [key]: next });
  }

  return (
    <form className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2 sm:p-6" onSubmit={onSubmit}>
      <label className="text-sm font-medium text-slate-700">
        Employee ID
        <input className={fieldClass} disabled={disabled || saving} maxLength={64} onChange={(event) => update("employeeCode", event.target.value)} required value={value.employeeCode} />
      </label>
      <label className="text-sm font-medium text-slate-700">
        Full name
        <input className={fieldClass} disabled={disabled || saving} maxLength={160} minLength={2} onChange={(event) => update("fullName", event.target.value)} required value={value.fullName} />
      </label>
      <label className="text-sm font-medium text-slate-700">
        Gender
        <select className={fieldClass} disabled={disabled || saving} onChange={(event) => update("gender", event.target.value as Gender)} value={value.gender}>
          {genders.map((gender) => <option key={gender.value} value={gender.value}>{gender.label}</option>)}
        </select>
      </label>
      <label className="text-sm font-medium text-slate-700">
        Age <span className="font-normal text-slate-400">(optional)</span>
        <input className={fieldClass} disabled={disabled || saving} maxLength={20} onChange={(event) => update("age", event.target.value)} value={value.age} />
      </label>
      <label className="text-sm font-medium text-slate-700">
        Qualification <span className="font-normal text-slate-400">(optional)</span>
        <input className={fieldClass} disabled={disabled || saving} maxLength={255} onChange={(event) => update("qualification", event.target.value)} value={value.qualification} />
      </label>
      <label className="text-sm font-medium text-slate-700">
        Experience <span className="font-normal text-slate-400">(optional)</span>
        <input className={fieldClass} disabled={disabled || saving} maxLength={80} onChange={(event) => update("experience", event.target.value)} value={value.experience} />
      </label>
      <label className="text-sm font-medium text-slate-700">
        Pass-out year <span className="font-normal text-slate-400">(optional)</span>
        <input className={fieldClass} disabled={disabled || saving} maxLength={20} onChange={(event) => update("passOutYear", event.target.value)} value={value.passOutYear} />
      </label>
      <label className="text-sm font-medium text-slate-700">
        Location <span className="font-normal text-slate-400">(optional)</span>
        <input className={fieldClass} disabled={disabled || saving} maxLength={160} onChange={(event) => update("location", event.target.value)} value={value.location} />
      </label>
      <label className="text-sm font-medium text-slate-700">
        Designation <span className="font-normal text-slate-400">(optional)</span>
        <input className={fieldClass} disabled={disabled || saving} maxLength={100} onChange={(event) => update("designation", event.target.value)} value={value.designation} />
      </label>
      <label className="text-sm font-medium text-slate-700">
        Employment category
        <select className={fieldClass} disabled={disabled || saving} onChange={(event) => update("employmentCategory", event.target.value as EmploymentCategory)} value={value.employmentCategory}>
          {categories.map((category) => <option key={category.value} value={category.value}>{category.label}</option>)}
        </select>
      </label>
      <label className="text-sm font-medium text-slate-700">
        Date of joining
        <input className={fieldClass} disabled={disabled || saving} onChange={(event) => update("dateOfJoining", event.target.value)} required type="date" value={value.dateOfJoining} />
      </label>
      <label className="text-sm font-medium text-slate-700">
        Contract end date <span className="font-normal text-slate-400">(optional)</span>
        <input className={fieldClass} disabled={disabled || saving} onChange={(event) => update("contractEndDate", event.target.value)} type="date" value={value.contractEndDate} />
      </label>
      <label className="text-sm font-medium text-slate-700">
        Department <span className="font-normal text-slate-400">(optional)</span>
        <select className={fieldClass} disabled={disabled || saving || departments.length === 0} onChange={(event) => update("departmentId", event.target.value)} value={value.departmentId}>
          <option value="">{departments.length ? "Unassigned" : "No departments configured"}</option>
          {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
        </select>
      </label>
      <label className="text-sm font-medium text-slate-700">
        Section <span className="font-normal text-slate-400">(optional)</span>
        <input className={fieldClass} disabled={disabled || saving} maxLength={120} onChange={(event) => update("section", event.target.value)} value={value.section} />
      </label>
      <label className="text-sm font-medium text-slate-700">
        Email address <span className="font-normal text-slate-400">(optional)</span>
        <input autoComplete="email" className={fieldClass} disabled={disabled || saving} maxLength={255} onChange={(event) => update("email", event.target.value)} type="email" value={value.email} />
      </label>
      <label className="text-sm font-medium text-slate-700">
        Phone number <span className="font-normal text-slate-400">(optional)</span>
        <input autoComplete="tel" className={fieldClass} disabled={disabled || saving} maxLength={32} onChange={(event) => update("phoneNumber", event.target.value)} type="tel" value={value.phoneNumber} />
      </label>
      <div className="sm:col-span-2">
        <button className="rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60" disabled={disabled || saving} type="submit">
          {saving ? "Saving..." : submitLabel}
        </button>
      </div>
    </form>
  );
}
