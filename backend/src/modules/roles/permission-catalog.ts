export const permissionCatalog = [
  { key: "dashboard:read", category: "Dashboard", description: "View the administration dashboard." },
  { key: "users:read", category: "User administration", description: "View application user accounts." },
  { key: "users:manage", category: "User administration", description: "Create users and assign application roles." },
  { key: "roles:manage", category: "Access control", description: "Create roles and configure role permissions." },
  { key: "employees:read", category: "Employees", description: "View employee records." },
  { key: "employees:manage", category: "Employees", description: "Create and update employee records." },
  { key: "employees:qr:read", category: "Employees", description: "Look up the minimal employee identity encoded by an employee QR code." },
  { key: "recruitment:read", category: "Recruitment", description: "View candidate and interview records." },
  { key: "attendance:read", category: "Attendance", description: "View attendance records." },
  { key: "attendance:manage", category: "Attendance", description: "Manage attendance records and corrections." },
  { key: "shifts:read", category: "Shifts", description: "View shifts and rosters." },
  { key: "shifts:manage", category: "Shifts", description: "Configure shifts and employee assignments." },
  { key: "leave:read", category: "Leave", description: "View leave requests and balances." },
  { key: "leave:manage", category: "Leave", description: "Manage leave policies and approvals." },
  { key: "leave:request:self", category: "Personal access", description: "Submit and cancel your own pending leave requests." },
  { key: "overtime:read", category: "Overtime", description: "View overtime records." },
  { key: "overtime:manage", category: "Overtime", description: "Manage overtime requests and approvals." },
  { key: "devices:read", category: "Device integration", description: "View attendance devices, mappings, punch logs and sync status." },
  { key: "devices:manage", category: "Device integration", description: "Register devices, map employees and synchronize device punches." },
  { key: "reports:read", category: "Reports", description: "View and export workforce reports." },
  { key: "payroll:read", category: "Payroll", description: "View payroll-ready attendance and compensation summaries." },
  { key: "payroll:manage", category: "Payroll", description: "Manage payroll policies and employee salary data." },
  { key: "payroll:reconcile", category: "Payroll", description: "Review and reconcile monthly payroll inputs before export." },
  { key: "payroll:read:self", category: "Personal access", description: "View your own payroll-ready monthly summary." },
  { key: "shifts:read:self", category: "Personal access", description: "View your own shift roster." },
  { key: "notifications:read", category: "Notifications", description: "View organization notifications." },
  { key: "notifications:manage", category: "Notifications", description: "Mark organization notifications as read." },
  { key: "notifications:read:self", category: "Personal access", description: "View and mark your own notifications as read." },
  { key: "settings:manage", category: "Administration", description: "Manage organization-wide settings." },
  { key: "audit:read", category: "Administration", description: "View audit history." },
  { key: "attendance:read:self", category: "Personal access", description: "View your own attendance." },
  { key: "leave:read:self", category: "Personal access", description: "View your own leave balance and requests." }
] as const;

const allPermissions = permissionCatalog.map(({ key }) => key);

export const defaultRoles = [
  {
    name: "Super Admin",
    description: "Full access to all application modules and settings.",
    permissions: allPermissions
  },
  {
    name: "HR Admin",
    description: "Manage employees, attendance, leave, overtime, and reports.",
    permissions: [
      "dashboard:read", "users:read", "employees:read", "employees:manage", "employees:qr:read", "attendance:read",
      "recruitment:read", "attendance:manage", "shifts:read", "shifts:manage", "leave:read", "leave:manage",
      "overtime:read", "overtime:manage", "devices:read", "devices:manage", "reports:read",
      "payroll:read", "payroll:reconcile", "notifications:read", "notifications:manage", "audit:read"
    ]
  },
  {
    name: "Department Manager",
    description: "Monitor a department and approve designated requests.",
    permissions: [
      "employees:read", "attendance:read", "attendance:manage",
      "shifts:read", "leave:read", "leave:manage", "overtime:read", "overtime:manage", "reports:read"
    ]
  },
  {
    name: "Department Engineer",
    description: "Manage assigned department employees and shift allocations.",
    permissions: [
      "employees:read", "attendance:read", "shifts:read", "shifts:manage"
    ]
  },
  {
    name: "Supervisor",
    description: "Monitor assigned teams and submit authorized requests.",
    permissions: [
      "employees:read", "attendance:read", "attendance:manage",
      "shifts:read", "leave:read", "overtime:read"
    ]
  },
  {
    name: "Employee",
    description: "View personal attendance and leave information.",
    permissions: [
      "attendance:read:self", "leave:read:self", "leave:request:self", "shifts:read:self",
      "payroll:read:self", "notifications:read:self"
    ]
  }
] as const;
