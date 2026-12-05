"use client";

import {
  Activity,
  ArrowUpRight,
  Bell,
  Building2,
  CalendarCheck,
  CalendarDays,
  CalendarRange,
  ChevronDown,
  ClipboardCheck,
  Clock3,
  Coins,
  FileClock,
  Fingerprint,
  LayoutDashboard,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  RefreshCw,
  Search,
  ServerCog,
  ShieldCheck,
  ScrollText,
  Umbrella,
  UserPlus,
  UserRound,
  UserRoundCheck,
  UserRoundX,
  Users,
  UsersRound,
  type LucideIcon
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useAuth } from "../../context/auth-context";
import { apiGet, apiPatch } from "../../services/api";

type NavigationItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  permission: string;
};

const navigationGroups: Array<{ label: string; items: NavigationItem[] }> = [
  {
    label: "Workspace",
    items: [
      { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard, permission: "dashboard:read" },
      { label: "Employee directory", href: "/employees/directory", icon: UsersRound, permission: "employees:read" },
      { label: "Recruitment register", href: "/recruitment/candidates", icon: ClipboardCheck, permission: "recruitment:read" }
    ]
  },
  {
    label: "People",
    items: [
      { label: "Employee QR codes", href: "/employees/qr-identification", icon: Fingerprint, permission: "employees:read" },
      { label: "On-Role", href: "/employees/on-role", icon: UserRoundCheck, permission: "employees:read" },
      { label: "Off-Role", href: "/employees/off-role", icon: UserRoundX, permission: "employees:read" },
      { label: "Exit history", href: "/employees/exit-history", icon: FileClock, permission: "employees:read" },
      { label: "Register employee", href: "/employees/add-employee", icon: UserPlus, permission: "employees:manage" }
    ]
  },
  {
    label: "Time & attendance",
    items: [
      { label: "Daily attendance", href: "/attendance/daily-attendance", icon: Clock3, permission: "attendance:read" },
      { label: "Monthly attendance", href: "/attendance/monthly-attendance", icon: CalendarDays, permission: "attendance:read" },
      { label: "Working days", href: "/attendance/working-days", icon: CalendarRange, permission: "attendance:read" },
      { label: "Shift configuration", href: "/shifts/shift-configuration", icon: Clock3, permission: "shifts:read" },
      { label: "Shift roster", href: "/shifts/shift-roster", icon: CalendarRange, permission: "shifts:read" },
      { label: "Shift history", href: "/shifts/shift-change-history", icon: FileClock, permission: "shifts:read" }
    ]
  },
  {
    label: "Requests",
    items: [
      { label: "Leave requests", href: "/leave-management/leave-requests", icon: Umbrella, permission: "leave:read" },
      { label: "Leave approvals", href: "/leave-management/leave-approvals", icon: ClipboardCheck, permission: "leave:manage" },
      { label: "Leave balance", href: "/leave-management/leave-balance", icon: Coins, permission: "leave:read" },
      { label: "Overtime dashboard", href: "/overtime/overtime-dashboard", icon: CalendarCheck, permission: "overtime:read" },
      { label: "Overtime requests", href: "/overtime/overtime-requests", icon: Clock3, permission: "overtime:read" },
      { label: "Overtime approvals", href: "/overtime/overtime-approvals", icon: ClipboardCheck, permission: "overtime:manage" },
      { label: "Monthly payroll", href: "/payroll", icon: Coins, permission: "payroll:read" }
    ]
  },
  {
    label: "Insights",
    items: [
      { label: "Workforce intelligence", href: "/reports/intelligence", icon: Activity, permission: "reports:read" },
      { label: "Workforce analytics", href: "/reports/analytics", icon: LayoutDashboard, permission: "reports:read" },
      { label: "Attendance report", href: "/reports/attendance", icon: CalendarDays, permission: "reports:read" },
      { label: "Employee exit report", href: "/reports/exit-reports", icon: FileClock, permission: "reports:read" },
      { label: "Shift report", href: "/reports/shift-reports", icon: Clock3, permission: "reports:read" },
      { label: "Manpower allocation", href: "/workforce/manpower-allocation", icon: UsersRound, permission: "reports:read" }
    ]
  },
  {
    label: "Devices",
    items: [
      { label: "Devices", href: "/device-management/devices", icon: ServerCog, permission: "devices:read" },
      { label: "Device registration & mapping", href: "/device-management/device-registration", icon: Fingerprint, permission: "devices:manage" },
      { label: "Punch logs", href: "/device-management/punch-logs", icon: ScrollText, permission: "devices:read" },
      { label: "Sync history", href: "/device-management/sync-history", icon: RefreshCw, permission: "devices:read" },
      { label: "Device monitoring", href: "/device-management/device-monitoring", icon: Radio, permission: "devices:read" }
    ]
  },
  {
    label: "Administration",
    items: [
      { label: "User accounts", href: "/administration/users", icon: Users, permission: "users:read" },
      { label: "Roles & permissions", href: "/administration/roles", icon: ShieldCheck, permission: "roles:manage" },
      { label: "Audit log", href: "/administration/audit-logs", icon: ScrollText, permission: "audit:read" }
    ]
  }
];

type NotificationItem = {
  id: string;
  type: string;
  severity: string;
  title: string;
  message: string;
  createdAt: string;
};

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export function DashboardShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, status, error, logout, hasPermission } = useAuth();
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notificationError, setNotificationError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [sidebarExpanded, setSidebarExpanded] = useState(true);

  const canReadOrganizationNotifications = hasPermission("notifications:read");
  const canReadOwnNotifications = !canReadOrganizationNotifications && hasPermission("notifications:read:self");
  const notificationsPath = canReadOrganizationNotifications
    ? "/api/notifications?unread=true"
    : canReadOwnNotifications ? "/api/self-service/notifications?unread=true" : null;
  const markAllNotificationsPath = canReadOrganizationNotifications
    ? "/api/notifications/read-all"
    : "/api/self-service/notifications/read-all";

  const visibleGroups = useMemo(
    () => navigationGroups
      .map((group) => ({ ...group, items: group.items.filter((item) => hasPermission(item.permission)) }))
      .filter((group) => group.items.length > 0),
    [hasPermission]
  );
  const visibleNavigation = useMemo(
    () => visibleGroups.flatMap((group) => group.items),
    [visibleGroups]
  );
  const searchResults = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return query
      ? visibleNavigation.filter((item) => item.label.toLocaleLowerCase().includes(query)).slice(0, 6)
      : [];
  }, [search, visibleNavigation]);
  const currentPage = visibleNavigation.find((item) =>
    pathname === item.href || pathname.startsWith(`${item.href}/`)
  );

  useEffect(() => {
    if (!notificationsPath) {
      setNotifications([]);
      return;
    }
    let active = true;
    const loadNotifications = () => {
      void apiGet<NotificationItem[]>(notificationsPath)
        .then((items) => {
          if (active) {
            setNotifications(items);
            setNotificationError(null);
          }
        })
        .catch(() => {
          if (active) {
            setNotifications([]);
            setNotificationError("Could not load notifications. Please try again.");
          }
        });
    };
    loadNotifications();
    const timer = window.setInterval(loadNotifications, 60000);
    return () => { active = false; window.clearInterval(timer); };
  }, [notificationsPath]);

  useEffect(() => {
    if (status === "signed-out") {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    }
  }, [pathname, router, status]);

  if (status === "loading") {
    return <div className="grid min-h-screen place-items-center text-sm text-slate-500">Checking your session...</div>;
  }

  if (status === "error") {
    return (
      <div className="grid min-h-screen place-items-center px-6 text-center">
        <p className="max-w-md text-slate-600">{error}</p>
      </div>
    );
  }

  if (status === "signed-out" || !user) {
    return <div className="grid min-h-screen place-items-center text-sm text-slate-500">Redirecting to sign in...</div>;
  }

  async function handleLogout() {
    setLogoutError(null);
    try {
      await logout();
      router.replace("/login");
    } catch {
      setLogoutError("Could not sign out because the server is unavailable. Please try again.");
    }
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (searchResults[0]) {
      router.push(searchResults[0].href);
      setSearch("");
      setSearchOpen(false);
    }
  }

  async function markAllNotificationsRead() {
    try {
      await apiPatch<{ readCount: number }>(markAllNotificationsPath, {});
      setNotifications([]);
      setNotificationError(null);
    } catch {
      setNotificationError("Could not update notifications. Please try again.");
    }
  }

  async function markNotificationRead(notificationId: string) {
    const basePath = canReadOrganizationNotifications ? "/api/notifications" : "/api/self-service/notifications";
    try {
      await apiPatch<{ id: string }>(`${basePath}/${notificationId}/read`, {});
      setNotifications((items) => items.filter((item) => item.id !== notificationId));
      setNotificationError(null);
    } catch {
      setNotificationError("Could not update notification. Please try again.");
    }
  }

  return (
    <div className={`min-h-screen bg-[#f1f2ef] p-2 sm:p-3 lg:grid lg:gap-3 ${sidebarExpanded ? "lg:grid-cols-[248px_minmax(0,1fr)]" : "lg:grid-cols-[76px_minmax(0,1fr)]"}`}>
      <aside className={`z-30 flex h-[68px] w-full items-center gap-3 rounded-[22px] border border-[#e8ebe6] bg-white px-3 shadow-[0_8px_24px_rgba(29,43,35,0.04)] lg:sticky lg:top-3 lg:h-[calc(100vh-24px)] lg:flex-col lg:gap-0 lg:overflow-hidden lg:py-3 ${sidebarExpanded ? "lg:w-[248px]" : "lg:w-[76px]"}`}>
        <div className={`flex shrink-0 items-center gap-2 lg:mb-4 lg:w-full ${sidebarExpanded ? "lg:flex-row lg:justify-between lg:px-3" : "lg:flex-col lg:justify-center lg:gap-3"}`}>
          <Link aria-label="Workforce home" className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#e7f2eb] text-[#377b5e] ${sidebarExpanded ? "lg:flex lg:w-auto lg:items-center lg:gap-2" : ""}`} href={hasPermission("dashboard:read") ? "/dashboard" : "/self-service"}>
          <Building2 size={21} strokeWidth={1.8} />
            <span className={`hidden text-sm font-semibold text-slate-700 ${sidebarExpanded ? "lg:inline" : ""}`}>Workforce</span>
          </Link>
          <button
            aria-expanded={sidebarExpanded}
            aria-label={sidebarExpanded ? "Collapse sidebar" : "Expand sidebar"}
            className="hidden h-10 w-10 shrink-0 place-items-center rounded-xl text-slate-500 transition hover:bg-[#eff5f0] hover:text-[#1d5143] lg:grid"
            onClick={() => setSidebarExpanded((expanded) => !expanded)}
            title={sidebarExpanded ? "Collapse sidebar" : "Expand sidebar"}
            type="button"
          >
            {sidebarExpanded ? <PanelLeftClose size={19} /> : <PanelLeftOpen size={19} />}
          </button>
        </div>
        <nav aria-label="Main navigation" className={`sidebar-nav-scroll flex min-h-0 min-w-0 flex-1 items-center gap-1 overflow-x-auto lg:w-full lg:flex-col lg:items-stretch lg:gap-1 lg:overflow-x-hidden lg:overflow-y-auto ${sidebarExpanded ? "lg:px-3" : "lg:px-2"}`}>
          {visibleGroups.map((group, groupIndex) => (
            <div className="flex shrink-0 items-center gap-1 lg:w-full lg:flex-col lg:items-stretch" key={group.label}>
              {sidebarExpanded
                ? <p className="hidden pb-1 pt-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400 lg:block">{group.label}</p>
                : groupIndex > 0 && <span aria-hidden="true" className="mx-1 h-7 w-px shrink-0 bg-slate-200 lg:mx-auto lg:my-2 lg:h-px lg:w-8" />}
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    aria-current={active ? "page" : undefined}
                    aria-label={item.label}
                    className={`${sidebarExpanded ? "group relative grid h-11 w-11 shrink-0 place-items-center rounded-2xl lg:flex lg:w-full lg:items-center lg:gap-3 lg:px-3 lg:text-left" : "group relative grid h-11 w-11 shrink-0 place-items-center rounded-2xl"} transition-colors ${
                      active
                        ? "bg-[#1d5143] text-white shadow-[0_5px_12px_rgba(29,81,67,0.22)]"
                        : "text-slate-500 hover:bg-[#eff5f0] hover:text-[#1d5143]"
                    }`}
                    href={item.href}
                    key={item.href}
                    title={item.label}
                  >
                    <Icon size={19} strokeWidth={1.8} />
                    <span className={`min-w-0 truncate text-sm font-medium ${sidebarExpanded ? "hidden lg:inline" : "hidden"}`}>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          ))}
          {hasPermission("attendance:read:self") && (
            <div className="flex shrink-0 items-center gap-1 lg:w-full lg:flex-col lg:items-stretch">
              {sidebarExpanded
                ? <p className="hidden pb-1 pt-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400 lg:block">Personal</p>
                : <span aria-hidden="true" className="mx-1 h-7 w-px shrink-0 bg-slate-200 lg:mx-auto lg:my-2 lg:h-px lg:w-8" />}
              <Link
                aria-current={pathname === "/self-service" ? "page" : undefined}
                aria-label="My workspace"
                className={`${sidebarExpanded ? "group relative grid h-11 w-11 shrink-0 place-items-center rounded-2xl lg:flex lg:w-full lg:items-center lg:gap-3 lg:px-3 lg:text-left" : "group relative grid h-11 w-11 shrink-0 place-items-center rounded-2xl"} transition-colors ${
                  pathname === "/self-service" ? "bg-[#1d5143] text-white" : "text-slate-500 hover:bg-[#eff5f0] hover:text-[#1d5143]"
                }`}
                href="/self-service"
                title="My workspace"
              >
                <UserRound size={19} strokeWidth={1.8} />
                <span className={`min-w-0 truncate text-sm font-medium ${sidebarExpanded ? "hidden lg:inline" : "hidden"}`}>My workspace</span>
              </Link>
            </div>
          )}
        </nav>
      </aside>

      <div className="mt-2 min-w-0 overflow-visible rounded-[24px] border border-[#e8ebe6] bg-[#fbfcfa] shadow-[0_8px_28px_rgba(29,43,35,0.035)] sm:mt-3 lg:mt-0 lg:min-h-[calc(100vh-24px)] lg:rounded-[28px]">
        <header className="relative z-20 flex min-h-[92px] flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-7 lg:px-9">
          <div className="min-w-0">
            <p className="truncate text-[23px] font-semibold tracking-[-0.04em] text-[#222923] sm:text-[26px]">
              {pathname === "/dashboard" || !currentPage
                ? `${greeting()}, ${user.fullName.split(" ")[0]}!`
                : currentPage.label}
            </p>
            <p className="mt-1 truncate text-sm text-[#7b827d]">
              {pathname === "/dashboard"
                ? "Explore the people, attendance and activity across your organization."
                : `${user.roles.map((role) => role.name).join(", ") || "Workforce workspace"} · Employee Attendance System`}
            </p>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <form className="relative hidden w-[min(34vw,310px)] md:block" onSubmit={handleSearchSubmit}>
              <Search aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={17} />
              <input
                aria-label="Search workspace"
                aria-expanded={searchOpen && searchResults.length > 0}
                className="h-11 w-full rounded-full border border-[#e9ece8] bg-white pl-10 pr-12 text-sm text-slate-800 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-[#b6d2c2] focus:ring-4 focus:ring-[#e7f2eb]"
                onBlur={() => window.setTimeout(() => setSearchOpen(false), 120)}
                onChange={(event) => { setSearch(event.target.value); setSearchOpen(true); }}
                onFocus={() => setSearchOpen(true)}
                placeholder="Search anything..."
                value={search}
              />
              <button aria-label="Go to first search result" className="absolute right-1 top-1 grid h-9 w-9 place-items-center rounded-full bg-[#1f2722] text-white transition hover:bg-[#1d5143] disabled:opacity-50" disabled={!searchResults.length} type="submit">
                <Search size={15} />
              </button>
              {searchOpen && searchResults.length > 0 && (
                <div className="absolute left-0 right-0 top-[calc(100%+8px)] z-50 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl">
                  {searchResults.map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-slate-700 transition hover:bg-[#f1f6f2]"
                        href={item.href}
                        key={item.href}
                        onClick={() => { setSearch(""); setSearchOpen(false); }}
                      >
                        <Icon className="text-[#39785f]" size={17} />
                        {item.label}
                        <ArrowUpRight className="ml-auto text-slate-400" size={15} />
                      </Link>
                    );
                  })}
                </div>
              )}
            </form>

            {notificationsPath && (
              <details className="group relative">
                <summary aria-label="Notifications" className="relative grid h-11 w-11 cursor-pointer list-none place-items-center rounded-full border border-[#e9ece8] bg-white text-slate-600 shadow-sm transition hover:bg-[#f4f7f4]">
                  <Bell size={18} />
                  {notifications.length > 0 && <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#d85b53]" />}
                </summary>
                <div className="absolute right-0 z-50 mt-2 w-[360px] max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white p-2 shadow-xl">
                  <div className="flex items-center justify-between px-2 py-2">
                    <p className="text-sm font-semibold text-slate-800">Notifications</p>
                    {notifications.length > 0 && <button className="text-xs font-semibold text-[#28634d] hover:underline" onClick={() => void markAllNotificationsRead()} type="button">Mark all read</button>}
                  </div>
                  {notificationError && <p aria-live="polite" className="mx-2 mb-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{notificationError}</p>}
                  <div className="max-h-80 overflow-y-auto">
                    {notifications.length === 0
                      ? <p className="px-3 py-6 text-center text-xs text-slate-500">You are all caught up.</p>
                      : notifications.map((notification) => (
                        <button className="block w-full rounded-xl px-3 py-2.5 text-left transition hover:bg-slate-50" key={notification.id} onClick={() => void markNotificationRead(notification.id)} type="button">
                          <p className="text-sm font-semibold text-slate-800">{notification.title}</p>
                          <p className="mt-1 text-xs leading-5 text-slate-600">{notification.message}</p>
                        </button>
                      ))}
                  </div>
                </div>
              </details>
            )}

            <div className="relative">
              <details className="group">
                <summary aria-label="Account menu" className="flex cursor-pointer list-none items-center gap-2 rounded-full border border-[#e9ece8] bg-white p-1 pr-2.5 shadow-sm transition hover:bg-[#f4f7f4]">
                  <span className="grid h-9 w-9 place-items-center rounded-full bg-[#e7f2eb] text-sm font-semibold text-[#28634d]">
                    {user.fullName.trim().charAt(0).toUpperCase()}
                  </span>
                  <ChevronDown className="text-slate-500 transition group-open:rotate-180" size={15} />
                </summary>
                <div className="absolute right-0 z-50 mt-2 w-64 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl">
                  <div className="border-b border-slate-100 px-3 py-2.5">
                    <p className="truncate text-sm font-semibold text-slate-800">{user.fullName}</p>
                    <p className="truncate text-xs text-slate-500">{user.email}</p>
                  </div>
                  <button className="mt-1 flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm text-slate-700 transition hover:bg-slate-50" onClick={handleLogout} type="button">
                    <LogOut size={16} />
                    Sign out
                  </button>
                </div>
              </details>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1600px] px-5 pb-8 sm:px-7 lg:px-9 lg:pb-10">{children}</main>
        {logoutError && (
          <p aria-live="polite" className="fixed bottom-4 right-4 z-50 rounded-xl border border-amber-200 bg-white px-4 py-3 text-sm text-amber-800 shadow-lg">
            {logoutError}
          </p>
        )}
      </div>
    </div>
  );
}
