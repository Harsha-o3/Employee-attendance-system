"use client";

import {
  ArrowUpRight,
  BriefcaseBusiness,
  Building2,
  Check,
  ChevronRight,
  CircleHelp,
  History,
  ShieldCheck,
  UserRoundCheck,
  Users,
  UsersRound,
  type LucideIcon
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  Cell,
  CartesianGrid,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import { useRouter } from "next/navigation";
import { useAuth } from "../../../context/auth-context";
import { ApiError, apiGet } from "../../../services/api";

type DashboardOverview = {
  generatedAt: string;
  summary: {
    employeeCount: number;
    activeEmployeeCount: number;
    inactiveEmployeeCount: number;
    exitedEmployeeCount: number;
    onRoleCount: number;
    offRoleCount: number;
    activeUserCount: number;
    userCount: number;
    roleCount: number;
    permissionCount: number;
  };
  genderDistribution: Array<{ gender: string; count: number }>;
  departmentDistribution: Array<{ departmentId: string; department: string; count: number }>;
};
type RecentExitRecord = {
  id: string;
  exitDate: string;
  employee: {
    id: string;
    employeeCode: string;
    fullName: string;
    employmentStatus: string;
    department: { id: string; name: string } | null;
  };
};
type ExitHistoryResponse = {
  items: RecentExitRecord[];
  meta: { page: number; pageSize: number; total: number };
};

const genderLabels: Record<string, string> = {
  MALE: "Male",
  FEMALE: "Female",
  OTHER: "Other",
  PREFER_NOT_TO_DISCLOSE: "Prefer not to disclose"
};
const compositionColors = ["var(--hrms-primary)", "var(--hrms-lemon)"];
const genderColors = [
  "var(--hrms-primary)",
  "var(--hrms-secondary)",
  "var(--hrms-green-400)",
  "var(--hrms-green-200)"
];

function MetricCard({
  label,
  value,
  detail,
  icon: Icon,
  tone,
  loading,
  href
}: {
  label: string;
  value: number;
  detail: string;
  icon: LucideIcon;
  tone: "green" | "sand" | "gray" | "red";
  loading: boolean;
  href?: string;
}) {
  const tones = {
    green: "bg-brand-light text-brand-primary",
    sand: "bg-blue-50 text-brand-accent-ink",
    gray: "bg-slate-100 text-slate-600",
    red: "bg-red-50 text-red-700"
  };

  const card = (
    <article className={`min-w-0 rounded-[20px] border border-slate-200 bg-white p-5 shadow-sm transition duration-200 sm:p-6 ${href ? "hover:-translate-y-0.5 hover:shadow-md" : ""}`}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-slate-500">{label}</p>
          {loading
            ? <div aria-label="Loading metric" className="mt-4 h-9 w-24 animate-pulse rounded-lg bg-slate-100" />
            : <p className="mt-3 text-[32px] font-semibold leading-none tracking-[-0.05em] text-slate-900">{value.toLocaleString()}</p>}
        </div>
        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${tones[tone]}`}>
          <Icon size={20} strokeWidth={1.8} />
        </span>
      </div>
      <div className="mt-5 flex items-center gap-2 border-t border-slate-100 pt-3">
        <span className="grid h-5 w-5 place-items-center rounded-full bg-brand-light text-brand-primary">
          <Check size={12} strokeWidth={2.5} />
        </span>
        <p className="truncate text-xs text-slate-500">{detail}</p>
      </div>
    </article>
  );

  return href
    ? <Link aria-label={`${label}: ${value.toLocaleString()}. View details.`} className="block rounded-[20px] focus-visible:outline-offset-4" href={href}>{card}</Link>
    : card;
}

function formatExitDate(value: string): string {
  return new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString();
}

function latestExitedEmployees(records: RecentExitRecord[]): RecentExitRecord[] {
  const seen = new Set<string>();
  return records.filter(({ employee }) => {
    if (employee.employmentStatus !== "EXITED" || seen.has(employee.id)) return false;
    seen.add(employee.id);
    return true;
  }).slice(0, 5);
}

function PanelHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div>
      <h2 className="text-[16px] font-semibold tracking-[-0.02em] text-slate-800">{title}</h2>
      <p className="mt-1 text-xs text-slate-500">{subtitle}</p>
    </div>
  );
}

export default function DashboardPage() {
  const router = useRouter();
  const { hasPermission } = useAuth();
  const canReadEmployees = hasPermission("employees:read");
  const [overview, setOverview] = useState<DashboardOverview | null>(null);
  const [recentExits, setRecentExits] = useState<RecentExitRecord[]>([]);
  const [exitsLoading, setExitsLoading] = useState(false);
  const [exitsError, setExitsError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setOverview(await apiGet<DashboardOverview>("/api/dashboard/overview"));
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not load the dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (hasPermission("dashboard:read")) void loadOverview();
    else setLoading(false);
  }, [hasPermission, loadOverview]);

  useEffect(() => {
    if (!canReadEmployees) {
      setRecentExits([]);
      setExitsLoading(false);
      return;
    }

    let active = true;
    setExitsLoading(true);
    setExitsError(null);
    setRecentExits([]);
    void apiGet<ExitHistoryResponse>("/api/employees/exit-history?page=1&pageSize=20")
      .then((result) => {
        if (active) setRecentExits(latestExitedEmployees(result.items));
      })
      .catch((cause) => {
        if (active) setExitsError(cause instanceof ApiError ? cause.message : "Could not load exited employees.");
      })
      .finally(() => {
        if (active) setExitsLoading(false);
      });

    return () => { active = false; };
  }, [canReadEmployees]);

  if (!hasPermission("dashboard:read")) {
    return (
      <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
        Your account does not have permission to view the administration dashboard.
      </section>
    );
  }

  const summary = overview?.summary;
  const activeEmployees = summary?.activeEmployeeCount ?? 0;
  const roleData = [
    { name: "Off-Role", value: summary?.offRoleCount ?? 0 },
    { name: "On-Role", value: summary?.onRoleCount ?? 0 }
  ];
  const genderData = overview?.genderDistribution.map((item) => ({
    ...item,
    label: genderLabels[item.gender] ?? item.gender
  })) ?? [];
  const departmentData = [...(overview?.departmentDistribution ?? [])]
    .sort((a, b) => b.count - a.count)
    .slice(0, 7);
  const maxGenderCount = Math.max(1, ...genderData.map(({ count }) => count));
  const quickLinks = [
    { label: "Employee directory", href: "/employees/directory", permission: "employees:read", icon: UsersRound, detail: "Browse profiles" },
    { label: "Recruitment register", href: "/recruitment/candidates", permission: "recruitment:read", icon: BriefcaseBusiness, detail: "View candidate outcomes" },
    { label: "Monthly attendance", href: "/attendance/monthly-attendance", permission: "attendance:read", icon: UserRoundCheck, detail: "Review attendance summary" },
    { label: "Device monitoring", href: "/device-management/device-monitoring", permission: "devices:read", icon: Building2, detail: "Check sync and connectivity" }
  ].filter((item) => hasPermission(item.permission));

  return (
    <div className="space-y-5 sm:space-y-6">
      {error && (
        <section aria-live="polite" className="flex flex-col gap-3 rounded-2xl border border-red-200 bg-white px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-red-700">{error}</p>
          <button className="w-fit rounded-lg bg-brand-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-primary-hover" onClick={() => void loadOverview()} type="button">
            Try again
          </button>
        </section>
      )}

      <section aria-label="Organization metrics" className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard label="Total employees" value={summary?.employeeCount ?? 0} detail="Employee profiles in the system" icon={Users} tone="green" loading={loading} href={canReadEmployees ? "/employees/directory?status=ALL" : undefined} />
        <MetricCard label="Active employees" value={activeEmployees} detail={`${summary?.inactiveEmployeeCount ?? 0} inactive or exited profiles`} icon={UserRoundCheck} tone="sand" loading={loading} href={canReadEmployees ? "/employees/directory?status=ACTIVE" : undefined} />
        <MetricCard label="Exited employees" value={summary?.exitedEmployeeCount ?? 0} detail="Former employees with exit records" icon={History} tone="red" loading={loading} href={canReadEmployees ? "/employees/directory?status=EXITED" : undefined} />
        <MetricCard label="Active user accounts" value={summary?.activeUserCount ?? 0} detail={`${summary?.userCount ?? 0} total accounts`} icon={ShieldCheck} tone="gray" loading={loading} href={hasPermission("users:read") ? "/administration/users?status=ACTIVE" : undefined} />
      </section>

      <section className="grid gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(300px,0.9fr)]">
        <article className="rounded-[22px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <PanelHeading
              title="Employees by department"
              subtitle={canReadEmployees ? "Select a department to view its active employees" : "Active employee profiles across your departments"}
            />
            <span className="rounded-full bg-slate-100 px-3 py-1.5 text-[11px] font-medium text-slate-600">Current team</span>
          </div>
          <div className="mt-5 h-[290px]">
            {loading
              ? <div className="h-full animate-pulse rounded-2xl bg-slate-100" />
              : departmentData.length
                ? (
                  <ResponsiveContainer height="100%" width="100%">
                    <BarChart data={departmentData} margin={{ top: 8, right: 12, left: -18, bottom: 4 }}>
                      <CartesianGrid stroke="var(--hrms-border)" strokeDasharray="3 5" vertical={false} />
                      <XAxis axisLine={false} dataKey="department" tick={{ fill: "var(--hrms-muted)", fontSize: 11 }} tickLine={false} />
                      <YAxis allowDecimals={false} axisLine={false} tick={{ fill: "var(--hrms-muted)", fontSize: 11 }} tickLine={false} />
                      <Tooltip
                        contentStyle={{ border: "1px solid var(--hrms-border)", borderRadius: 14, boxShadow: "0 8px 24px rgb(23 44 34 / 10%)" }}
                        cursor={{ fill: "var(--hrms-background)" }}
                      />
                      <Bar
                        dataKey="count"
                        fill="var(--hrms-primary)"
                        maxBarSize={46}
                        radius={[8, 8, 2, 2]}
                        cursor={canReadEmployees ? "pointer" : "default"}
                        onClick={(_bar, index) => {
                          const department = departmentData[index];
                          if (department && canReadEmployees) {
                            router.push(`/employees/directory?departmentId=${encodeURIComponent(department.departmentId)}`);
                          }
                        }}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )
                : <div className="grid h-full place-items-center rounded-2xl bg-slate-50 px-6 text-center"><p className="max-w-sm text-sm leading-6 text-slate-500">Department analytics will appear once employee records have department assignments.</p></div>}
          </div>
          <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
            <span className="h-2.5 w-2.5 rounded-full bg-brand-primary" />
            Active employee profiles
          </div>
        </article>

        <article className="rounded-[22px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <PanelHeading title="Employment category" subtitle={canReadEmployees ? "Select a category to view active employees" : "On-Role and Off-Role employees"} />
            <Link aria-label="Open employee directory" className="grid h-9 w-9 place-items-center rounded-full text-slate-500 transition hover:bg-blue-50 hover:text-brand-primary" href="/employees/directory">
              <ArrowUpRight size={17} />
            </Link>
          </div>
          <div className="relative mt-3 h-[250px]">
            {loading
              ? <div className="h-full animate-pulse rounded-2xl bg-slate-100" />
              : activeEmployees > 0
                ? (
                  <>
                    <ResponsiveContainer height="100%" width="100%">
                      <PieChart>
                        <Pie
                          data={roleData}
                          dataKey="value"
                          nameKey="name"
                          innerRadius={72}
                          outerRadius={103}
                          paddingAngle={3}
                          stroke="white"
                          strokeWidth={3}
                          cursor={canReadEmployees ? "pointer" : "default"}
                          onClick={(_sector, index) => {
                            const selectedRole = roleData[index];
                            if (selectedRole && canReadEmployees) {
                              const category = selectedRole.name === "On-Role" ? "ON_ROLE" : "OFF_ROLE";
                              router.push(`/employees/directory?status=ACTIVE&category=${category}`);
                            }
                          }}
                        >
                          {roleData.map((item, index) => <Cell fill={compositionColors[index]} key={item.name} />)}
                        </Pie>
                        <Tooltip
                          contentStyle={{ border: "1px solid var(--hrms-border)", borderRadius: 14, boxShadow: "0 8px 24px rgb(23 44 34 / 10%)" }}
                          formatter={(value, name) => [Number(value).toLocaleString(), name]}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-[29px] font-semibold tracking-[-0.05em] text-slate-900">{activeEmployees.toLocaleString()}</span>
                      <span className="mt-0.5 text-[11px] text-slate-500">active employees</span>
                    </div>
                  </>
                )
                : <div className="grid h-full place-items-center rounded-2xl bg-slate-50 text-sm text-slate-500">No active employee data yet.</div>}
          </div>
          <div className="space-y-3 border-t border-slate-100 pt-4">
            {roleData.map((item, index) => {
              const share = activeEmployees ? Math.round((item.value / activeEmployees) * 100) : 0;
              const row = (
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: compositionColors[index] }} />
                    <span className="text-sm text-slate-600">{item.name}</span>
                  </div>
              );
              const value = (
                <span className="text-sm font-semibold text-slate-800">{item.value.toLocaleString()} <span className="ml-1 text-xs font-normal text-slate-400">{share}%</span></span>
              );
              return canReadEmployees
                ? <Link className="flex items-center justify-between gap-4 rounded-lg px-2 py-1 text-left transition hover:bg-blue-50 focus-visible:outline-offset-2" href={`/employees/directory?status=ACTIVE&category=${item.name === "On-Role" ? "ON_ROLE" : "OFF_ROLE"}`} key={item.name}>{row}{value}</Link>
                : <div className="flex items-center justify-between gap-4" key={item.name}>{row}{value}</div>;
            })}
          </div>
        </article>
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <article className="rounded-[22px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <PanelHeading title="Team composition" subtitle={canReadEmployees ? "Select a gender to view active employees" : "Active employees by gender classification"} />
            <UsersRound className="text-slate-400" size={19} />
          </div>
          <div className="mt-5 space-y-4">
            {loading
              ? <div className="h-36 animate-pulse rounded-2xl bg-slate-100" />
              : genderData.length
                ? genderData.map((item, index) => {
                  const row = (
                    <div className="mb-2 flex items-center justify-between text-sm">
                      <span className="text-slate-600">{item.label}</span>
                      <span className="font-semibold text-slate-800">{item.count.toLocaleString()}</span>
                    </div>
                  );
                  const bar = (
                    <div aria-label={`${item.label}: ${item.count} employees`} className="h-2.5 overflow-hidden rounded-full bg-slate-100" role="img">
                      <div className="h-full rounded-full transition-all" style={{ width: `${(item.count / maxGenderCount) * 100}%`, backgroundColor: genderColors[index % genderColors.length] }} />
                    </div>
                  );
                  return canReadEmployees
                    ? <Link aria-label={`${item.label}: ${item.count} active employees. View employees.`} className="group -mx-2 block rounded-xl px-2 py-1 transition hover:bg-blue-50 focus-visible:outline-offset-2" href={`/employees/directory?status=ACTIVE&gender=${encodeURIComponent(item.gender)}`} key={item.gender}>{row}{bar}</Link>
                    : <div key={item.gender}>{row}{bar}</div>;
                })
                : <div className="grid h-36 place-items-center rounded-2xl bg-slate-50 text-sm text-slate-500">No team composition data yet.</div>}
          </div>
        </article>

        <article className="rounded-[22px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <PanelHeading title="Quick access" subtitle="Jump back into your daily workflows" />
            <CircleHelp className="text-slate-400" size={19} />
          </div>
          <div className="mt-4 divide-y divide-slate-100">
            {quickLinks.map((item) => {
              const Icon = item.icon;
              return (
                <Link className="group flex items-center gap-3 py-3.5 first:pt-1 last:pb-1" href={item.href} key={item.href}>
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-brand-primary transition group-hover:bg-brand-light">
                    <Icon size={18} strokeWidth={1.8} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-slate-700">{item.label}</span>
                    <span className="mt-0.5 block text-xs text-slate-500">{item.detail}</span>
                  </span>
                  <ChevronRight className="text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-brand-primary" size={17} />
                </Link>
              );
            })}
            {quickLinks.length === 0 && <p className="py-8 text-center text-sm text-slate-500">No quick links are available for this account.</p>}
          </div>
        </article>
      </section>

      {canReadEmployees && (
        <section aria-label="Recently exited employees" className="rounded-[22px] border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <PanelHeading title="Recently exited employees" subtitle="Latest exits still marked as exited" />
            <Link className="text-sm font-semibold text-brand-primary hover:underline" href="/employees/exit-history">View exit history</Link>
          </div>
          {exitsError && <p aria-live="polite" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{exitsError}</p>}
          {exitsLoading ? (
            <div className="mt-4 h-24 animate-pulse rounded-2xl bg-slate-100" />
          ) : exitsError ? null : recentExits.length ? (
            <ul className="mt-3 divide-y divide-slate-100">
              {recentExits.map(({ id, exitDate, employee }) => (
                <li className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1" key={id}>
                  <div className="min-w-0">
                    <Link className="truncate text-sm font-semibold text-slate-700 hover:text-brand-primary" href={`/employees/employee-profile/${employee.id}`}>{employee.fullName}</Link>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {employee.employeeCode} · {employee.department?.name ?? "Unassigned"}
                    </p>
                  </div>
                  <time className="text-sm text-slate-600" dateTime={exitDate}>{formatExitDate(exitDate)}</time>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 rounded-2xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
              No exited employees recorded.
            </p>
          )}
        </section>
      )}

      <footer className="flex flex-wrap items-center justify-between gap-2 px-1 pt-1 text-[11px] text-slate-400">
        <span>Employee Attendance &amp; Workforce Management</span>
        <span>{overview ? `Data refreshed ${new Date(overview.generatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "Organization overview"}</span>
      </footer>
    </div>
  );
}
