# Permissions

## Enforcement

Permissions are stored in `permissions` and assigned to roles through `role_permissions`.
Users may have multiple roles through `user_roles`; their effective permissions are the union
of those role grants. The API reads current grants from MySQL for protected operations. Frontend
navigation is only a usability layer and never replaces API authorization.

## Seeded roles

The `db:seed` command creates these starting roles:

- **Super Admin** — all permissions; can manage accounts, roles and organization settings.
- **HR Admin** — employee, attendance, shift, leave, overtime and report access.
- **Department Manager** — assigned-area employee and approval permissions.
- **Department Engineer** — employee, attendance and shift access.
- **Supervisor** — team attendance and request permissions.
- **Employee** — personal attendance and leave permissions.

Department-scoped API filters are not yet implemented. Consequently, only Super Admin and HR
Admin receive `dashboard:read` by default; department roles must not be granted global dashboard
access until data scoping is implemented.

## Permission keys

Permission keys are grouped by module, for example `employees:read`, `attendance:manage`,
`leave:manage`, `reports:read`, `roles:manage`, and `users:manage`. Personal access is represented
separately by keys such as `attendance:read:self`. New API handlers should declare their
required permission and apply department/employee scoping before exposing records.

The `employees:read` permission protects the employee directory, profile, department options,
and exit history. The `employees:manage` permission protects employee registration, profile
updates, and employment-status changes. API checks remain authoritative even when a page or

Stage 4 uses `attendance:read` and `attendance:manage` for daily records, monthly summaries,
working-day overrides and corrections. Shift configuration, roster assignments and shift
history are controlled by `shifts:read` and `shifts:manage`. API checks remain authoritative even when a page or

Stage 5 uses `leave:read`/`leave:manage` for leave types, requests, balances and approvals,
and `overtime:read`/`overtime:manage` for overtime requests, approvals and summaries. API checks remain authoritative even when a page or
navigation item is hidden.

Stage 6 uses `devices:read` for device inventory, mappings, punch logs, sync history, and
monitoring. `devices:manage` is required to register devices, manage integration keys, map
device user IDs, probe registered endpoints, and synchronize punches. HR Admin and Super Admin
receive both permissions by default.

Stage 7 uses `reports:read` for workforce analytics, attendance and exit reports, shift
reports, manpower allocation views, and Excel/PDF exports. Updating an employee's department
allocation continues to require `employees:manage`. Report and manpower data is organization
wide until department-scoped authorization is implemented.

The seeded Super Admin role is protected from edits to avoid locking out the organization. The
bootstrap administrator is created only when `BOOTSTRAP_ADMIN_EMAIL` and
`BOOTSTRAP_ADMIN_PASSWORD` are explicitly set for seeding.
