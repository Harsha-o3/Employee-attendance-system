"use client";

import { Check, Pencil, Plus, Shield, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useAuth } from "../../../../context/auth-context";
import { ApiError, apiGet, apiPatch, apiPost } from "../../../../services/api";

type Permission = { id: string; key: string; category: string; description: string | null };
type Role = {
  id: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  userCount: number;
  permissions: Permission[];
};
type RoleForm = { name: string; description: string; permissions: string[] };

const emptyForm: RoleForm = { name: "", description: "", permissions: [] };

export default function RolesPage() {
  const { hasPermission } = useAuth();
  const [roles, setRoles] = useState<Role[]>([]);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [form, setForm] = useState<RoleForm>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [roleRows, permissionRows] = await Promise.all([
        apiGet<Role[]>("/api/roles"),
        apiGet<Permission[]>("/api/roles/permissions")
      ]);
      setRoles(roleRows);
      setPermissions(permissionRows);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not load role configuration.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (hasPermission("roles:manage")) {
      void load();
    } else {
      setLoading(false);
    }
  }, [hasPermission, load]);

  const permissionsByCategory = useMemo(() => {
    const groups = new Map<string, Permission[]>();
    for (const permission of permissions) {
      groups.set(permission.category, [...(groups.get(permission.category) ?? []), permission]);
    }
    return [...groups.entries()];
  }, [permissions]);

  function startEdit(role: Role) {
    setEditingId(role.id);
    setForm({
      name: role.name,
      description: role.description ?? "",
      permissions: role.permissions.map(({ key }) => key)
    });
    setNotice(null);
  }

  function resetForm() {
    setEditingId(null);
    setForm(emptyForm);
  }

  function togglePermission(key: string) {
    setForm((current) => ({
      ...current,
      permissions: current.permissions.includes(key)
        ? current.permissions.filter((permission) => permission !== key)
        : [...current.permissions, key]
    }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const payload = { ...form, description: form.description || undefined };
      if (editingId) {
        await apiPatch<Role>(`/api/roles/${editingId}`, payload);
        setNotice("Role updated.");
      } else {
        await apiPost<Role>("/api/roles", payload);
        setNotice("Role created.");
      }
      resetForm();
      await load();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not save this role.");
    } finally {
      setSaving(false);
    }
  }

  if (!hasPermission("roles:manage")) {
    return <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">You do not have permission to manage roles.</section>;
  }

  return (
    <div className="space-y-7">
      <div>
        <p className="text-sm font-medium text-blue-700">Access control</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-900">Roles &amp; permissions</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
          Define role-based access. Permissions are verified by the API on every protected request.
        </p>
      </div>

      {error && <p aria-live="polite" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {notice && <p aria-live="polite" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,0.9fr)_minmax(440px,1.1fr)]">
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">Configured roles</h2>
            <span className="text-xs text-slate-500">{roles.length} roles</span>
          </div>
          {loading ? (
            <div className="h-48 animate-pulse rounded-2xl bg-white" />
          ) : roles.length ? (
            roles.map((role) => (
              <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" key={role.id}>
                <div className="flex items-start justify-between gap-4">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-700">
                      {role.name === "Super Admin" ? <ShieldCheck size={19} /> : <Shield size={19} />}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold text-slate-900">{role.name}</h3>
                        {role.isSystem && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">System</span>}
                      </div>
                      <p className="mt-1 text-sm leading-5 text-slate-500">{role.description || "No description"}</p>
                    </div>
                  </div>
                  {role.name !== "Super Admin" && (
                    <button
                      aria-label={`Edit ${role.name}`}
                      className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                      onClick={() => startEdit(role)}
                      type="button"
                    >
                      <Pencil size={16} />
                    </button>
                  )}
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">{role.userCount} users</span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600">{role.permissions.length} permissions</span>
                </div>
              </article>
            ))
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">No roles have been configured yet.</div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold text-slate-900">{editingId ? "Edit role" : "Create a role"}</h2>
              <p className="mt-1 text-sm text-slate-500">Select the precise permissions this role needs.</p>
            </div>
            {editingId ? <Pencil className="text-slate-400" size={19} /> : <Plus className="text-blue-700" size={20} />}
          </div>
          <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor="role-name">Role name</label>
              <input
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-600 focus:ring-4 focus:ring-blue-100"
                id="role-name"
                maxLength={80}
                minLength={2}
                onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                required
                value={form.name}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor="role-description">Description</label>
              <textarea
                className="w-full resize-y rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-600 focus:ring-4 focus:ring-blue-100"
                id="role-description"
                maxLength={255}
                onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
                rows={2}
                value={form.description}
              />
            </div>
            <div className="max-h-[420px] space-y-4 overflow-y-auto rounded-xl border border-slate-200 p-4">
              {permissionsByCategory.map(([category, items]) => (
                <fieldset key={category}>
                  <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{category}</legend>
                  <div className="space-y-2">
                    {items.map((permission) => (
                      <label className="flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2 hover:bg-slate-50" key={permission.id}>
                        <input
                          checked={form.permissions.includes(permission.key)}
                          className="mt-0.5 h-4 w-4 accent-blue-700"
                          onChange={() => togglePermission(permission.key)}
                          type="checkbox"
                        />
                        <span className="min-w-0">
                          <span className="block text-sm font-medium text-slate-800">{permission.key}</span>
                          <span className="mt-0.5 block text-xs text-slate-500">{permission.description}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}
            </div>
            <div className="flex flex-wrap gap-3">
              <button className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60" disabled={saving} type="submit">
                <Check size={16} />
                {saving ? "Saving..." : editingId ? "Save changes" : "Create role"}
              </button>
              {editingId && (
                <button className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50" onClick={resetForm} type="button">
                  Cancel
                </button>
              )}
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
