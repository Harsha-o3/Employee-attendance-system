"use client";

import { Check, KeyRound, Plus, UserPlus, Users } from "lucide-react";
import { Fragment, useCallback, useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../../../../context/auth-context";
import { ApiError, apiGet, apiPatch, apiPost, apiPut } from "../../../../services/api";

type RoleOption = { id: string; name: string };
type EmployeeOption = {
  id: string;
  employeeCode: string;
  fullName: string;
  employmentStatus: string;
  linkedUserId: string | null;
};
type UserRow = {
  id: string;
  email: string;
  fullName: string;
  status: "ACTIVE" | "INACTIVE";
  createdAt: string;
  roles: RoleOption[];
  employee?: Pick<EmployeeOption, "id" | "employeeCode" | "fullName"> | null;
};
type UserStatusFilter = "ALL" | "ACTIVE" | "INACTIVE";

const initialForm = { fullName: "", email: "", password: "", roleIds: [] as string[], employeeId: null as string | null };

export default function UsersPage() {
  const { hasPermission } = useAuth();
  const canManageUsers = hasPermission("users:manage") && hasPermission("roles:manage");
  const canLinkEmployees = canManageUsers && hasPermission("employees:read");
  const [users, setUsers] = useState<UserRow[]>([]);
  const [statusFilter, setStatusFilter] = useState<UserStatusFilter>("ALL");
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [form, setForm] = useState(initialForm);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editingRoleIds, setEditingRoleIds] = useState<string[]>([]);
  const [editingEmployeeId, setEditingEmployeeId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const userRows = await apiGet<UserRow[]>("/api/users");
      setUsers(userRows);
      if (canManageUsers) {
        const [roleOptions, employeeOptions] = await Promise.all([
          apiGet<RoleOption[]>("/api/roles"),
          canLinkEmployees ? apiGet<EmployeeOption[]>("/api/users/employee-options") : Promise.resolve([])
        ]);
        setRoles(roleOptions);
        setEmployees(employeeOptions);
      }
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not load user accounts.");
    } finally {
      setLoading(false);
    }
  }, [canLinkEmployees, canManageUsers]);

  useEffect(() => {
    if (hasPermission("users:read")) {
      void loadUsers();
    } else {
      setLoading(false);
    }
  }, [hasPermission, loadUsers]);

  useEffect(() => {
    const requestedStatus = new URLSearchParams(window.location.search).get("status");
    if (requestedStatus === "ACTIVE" || requestedStatus === "INACTIVE") {
      setStatusFilter(requestedStatus);
    }
  }, []);

  const visibleUsers = statusFilter === "ALL" ? users : users.filter((user) => user.status === statusFilter);

  function toggleRole(roleId: string, selected: string[], setter: (next: string[]) => void) {
    setter(selected.includes(roleId) ? selected.filter((id) => id !== roleId) : [...selected, roleId]);
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiPost<UserRow>("/api/users", form);
      setForm(initialForm);
      setCreateOpen(false);
      setNotice("User account created.");
      await loadUsers();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not create this account.");
    } finally {
      setSaving(false);
    }
  }

  async function saveRoles(userId: string) {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiPut<UserRow>(`/api/users/${userId}/roles`, { roleIds: editingRoleIds });
      setEditingUserId(null);
      setNotice("User roles updated.");
      await loadUsers();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not update this user's roles.");
    } finally {
      setSaving(false);
    }
  }

  async function saveEmployeeLink(userId: string) {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiPatch<UserRow>(`/api/users/${userId}/employee`, { employeeId: editingEmployeeId });
      setNotice("Employee account link updated.");
      await loadUsers();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not update this employee account link.");
    } finally {
      setSaving(false);
    }
  }

  if (!hasPermission("users:read")) {
    return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">You do not have permission to view user accounts.</section>;
  }

  return (
    <div className="space-y-7">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-medium text-blue-700">Administration</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-900">User accounts</h1>
          <p className="mt-2 text-sm text-slate-500">Manage sign-in accounts and their assigned access roles.</p>
        </div>
        {canManageUsers && (
          <button
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
            onClick={() => setCreateOpen((open) => !open)}
            type="button"
          >
            {createOpen ? <Users size={17} /> : <UserPlus size={17} />}
            {createOpen ? "Close form" : "Create account"}
          </button>
        )}
      </div>

      {error && <p aria-live="polite" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {notice && <p aria-live="polite" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}

      {createOpen && canManageUsers && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-5 flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-blue-50 text-blue-700"><UserPlus size={19} /></span>
            <div>
              <h2 className="font-semibold text-slate-900">Create a user account</h2>
              <p className="text-sm text-slate-500">Use a unique email and a temporary password of at least 12 characters.</p>
            </div>
          </div>
          <form className="grid gap-4 lg:grid-cols-2" onSubmit={handleCreate}>
            <label className="text-sm font-medium text-slate-700">
              Full name
              <input
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal outline-none focus:border-blue-600 focus:ring-4 focus:ring-blue-100"
                maxLength={160}
                minLength={2}
                onChange={(event) => setForm((current) => ({ ...current, fullName: event.target.value }))}
                required
                value={form.fullName}
              />
            </label>
            <label className="text-sm font-medium text-slate-700">
              Email address
              <input
                autoComplete="email"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal outline-none focus:border-blue-600 focus:ring-4 focus:ring-blue-100"
                onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
                required
                type="email"
                value={form.email}
              />
            </label>
            <label className="text-sm font-medium text-slate-700">
              Temporary password
              <input
                autoComplete="new-password"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal outline-none focus:border-blue-600 focus:ring-4 focus:ring-blue-100"
                maxLength={72}
                onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))}
                required
                type="password"
                value={form.password}
              />
              <span className="mt-1 block text-xs font-normal text-slate-500">At least 12 characters; maximum 72 UTF-8 bytes.</span>
            </label>
            {canLinkEmployees && (
              <label className="text-sm font-medium text-slate-700">
                Link employee record
                <select
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal outline-none focus:border-blue-600 focus:ring-4 focus:ring-blue-100"
                  onChange={(event) => setForm((current) => ({ ...current, employeeId: event.target.value || null }))}
                  value={form.employeeId ?? ""}
                >
                  <option value="">No employee link</option>
                  {employees.filter((employee) => employee.employmentStatus === "ACTIVE" && !employee.linkedUserId).map((employee) => (
                    <option key={employee.id} value={employee.id}>{employee.employeeCode} — {employee.fullName}</option>
                  ))}
                </select>
                <span className="mt-1 block text-xs font-normal text-slate-500">Linking enables employee-scoped self-service. Each employee can be linked to one account.</span>
              </label>
            )}
            <fieldset className="rounded-xl border border-slate-200 p-4">
              <legend className="px-1 text-sm font-medium text-slate-700">Assign roles</legend>
              <div className="flex flex-wrap gap-2">
                {roles.map((role) => (
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50" key={role.id}>
                    <input
                      checked={form.roleIds.includes(role.id)}
                      className="accent-blue-700"
                      onChange={() => toggleRole(role.id, form.roleIds, (roleIds) => setForm((current) => ({ ...current, roleIds })))}
                      type="checkbox"
                    />
                    {role.name}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="lg:col-span-2">
              <button className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60" disabled={saving || form.roleIds.length === 0} type="submit">
                <Plus size={16} />
                {saving ? "Creating..." : "Create account"}
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-slate-100 text-slate-600"><Users size={18} /></span>
            <div>
              <h2 className="font-semibold text-slate-900">Accounts</h2>
              <p className="text-xs text-slate-500">{visibleUsers.length} {statusFilter === "ALL" ? "total" : statusFilter.toLowerCase()} accounts</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <label className="sr-only" htmlFor="account-status-filter">Filter accounts by status</label>
            <select
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-light"
              id="account-status-filter"
              onChange={(event) => {
                const nextStatus = event.target.value;
                if (nextStatus === "ALL" || nextStatus === "ACTIVE" || nextStatus === "INACTIVE") {
                  setStatusFilter(nextStatus);
                }
              }}
              value={statusFilter}
            >
              <option value="ALL">All accounts</option>
              <option value="ACTIVE">Active accounts</option>
              <option value="INACTIVE">Inactive accounts</option>
            </select>
            <KeyRound className="text-slate-400" size={18} />
          </div>
        </div>
        {loading ? (
          <div className="h-52 animate-pulse bg-slate-50" />
        ) : visibleUsers.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-semibold">Account</th>
                  <th className="px-5 py-3 font-semibold">Roles</th>
                  <th className="px-5 py-3 font-semibold">Status</th>
                  <th className="px-5 py-3 font-semibold">Created</th>
                  {canManageUsers && <th className="px-5 py-3 font-semibold">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleUsers.map((account) => (
                  <Fragment key={account.id}>
                    <tr>
                      <td className="px-5 py-4">
                        <p className="font-medium text-slate-900">{account.fullName}</p>
                        <p className="mt-0.5 text-xs text-slate-500">{account.email}</p>
                        {account.employee && (
                          <p className="mt-1 text-xs text-blue-700">
                            Employee: {account.employee.employeeCode} — {account.employee.fullName}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex flex-wrap gap-1.5">
                          {account.roles.map((role) => (
                            <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700" key={role.id}>{role.name}</span>
                          ))}
                          {!account.roles.length && <span className="text-xs text-slate-400">No role assigned</span>}
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${account.status === "ACTIVE" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                          {account.status}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-slate-500">{new Date(account.createdAt).toLocaleDateString()}</td>
                      {canManageUsers && (
                        <td className="px-5 py-4">
                          <button
                            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            onClick={() => {
                              setEditingUserId(editingUserId === account.id ? null : account.id);
                              setEditingRoleIds(account.roles.map(({ id }) => id));
                              setEditingEmployeeId(account.employee?.id ?? null);
                            }}
                            type="button"
                          >
                            {editingUserId === account.id ? "Close" : "Edit roles"}
                          </button>
                        </td>
                      )}
                    </tr>
                    {editingUserId === account.id && canManageUsers && (
                      <tr>
                        <td className="bg-slate-50 px-5 py-4" colSpan={canManageUsers ? 5 : 4}>
                          <div className="flex flex-wrap items-center justify-between gap-4">
                            <div className="flex flex-wrap gap-2">
                              {roles.map((role) => (
                                <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700" key={role.id}>
                                  <input
                                    checked={editingRoleIds.includes(role.id)}
                                    className="accent-blue-700"
                                    onChange={() => toggleRole(role.id, editingRoleIds, setEditingRoleIds)}
                                    type="checkbox"
                                  />
                                  {role.name}
                                </label>
                              ))}
                            </div>
                            <button
                              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
                              disabled={saving}
                              onClick={() => void saveRoles(account.id)}
                              type="button"
                            >
                              <Check size={14} /> Save roles
                            </button>
                          </div>
                          {canLinkEmployees && (
                            <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-slate-200 pt-4">
                              <label className="min-w-64 flex-1 text-xs font-medium text-slate-600">
                                Linked employee
                                <select
                                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-800"
                                  onChange={(event) => setEditingEmployeeId(event.target.value || null)}
                                  value={editingEmployeeId ?? ""}
                                >
                                  <option value="">No employee link</option>
                                  {employees.filter((employee) => (employee.employmentStatus === "ACTIVE" && !employee.linkedUserId) || employee.linkedUserId === account.id).map((employee) => (
                                    <option key={employee.id} value={employee.id}>{employee.employeeCode} — {employee.fullName}</option>
                                  ))}
                                </select>
                              </label>
                              <button
                                className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-white px-3 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-60"
                                disabled={saving}
                                onClick={() => void saveEmployeeLink(account.id)}
                                type="button"
                              >
                                <Check size={14} /> Save employee link
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-6 py-14 text-center">
            <Users className="mx-auto text-slate-300" size={30} />
            <p className="mt-3 font-medium text-slate-800">No accounts found</p>
            <p className="mt-1 text-sm text-slate-500">Create an account to invite a team member.</p>
          </div>
        )}
      </section>
    </div>
  );
}
