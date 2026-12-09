# API Documentation

## Conventions

- Base URL: `http://localhost:4000/api`
- Successful responses use `{ "data": ... }`.
- Errors use `{ "error": { "code": "...", "message": "...", "details": ... } }`.
- Authentication is cookie-based. Access and refresh cookies are HTTP-only and are never
  returned in JSON.
- Protected routes verify the current user, session and required permission on the backend.

## Authentication

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/auth/login` | Sign in with `{ "email", "password" }`; sets access and refresh cookies. Rate limited. |
| `POST` | `/auth/refresh` | Rotate the refresh token and issue a new access token. |
| `POST` | `/auth/logout` | Revoke the current session and clear auth cookies. |
| `GET` | `/auth/me` | Return the current user, roles and effective permissions. |

Auth routes validate the configured frontend origin for state-changing requests. The access
token expires after 15 minutes. Refresh tokens are random, rotated after use, expire according
to `REFRESH_TOKEN_TTL_DAYS`, and are stored only as SHA-256 digests.

## Administration

| Method | Path | Required permission | Purpose |
| --- | --- | --- | --- |
| `GET` | `/dashboard/overview` | `dashboard:read` | Database-backed employee, account, role, department and gender metrics. |
| `GET` | `/users` | `users:read` | List accounts and their roles. |
| `POST` | `/users` | `users:manage`, `roles:manage` | Create an account, assign roles, and optionally link an employee record. |
| `PUT` | `/users/:userId/roles` | `users:manage`, `roles:manage` | Replace an account's role assignments. |
| `GET` | `/users/employee-options` | `users:manage`, `employees:read` | List active employee records and their account-link state. |
| `PATCH` | `/users/:userId/employee` | `users:manage`, `employees:read` | Link or unlink one employee record from an account. |
| `GET` | `/roles` | `roles:manage` | List roles, permission grants and assigned-user counts. |
| `GET` | `/roles/permissions` | `roles:manage` | List configurable permission keys. |
| `POST` | `/roles` | `roles:manage` | Create a role and grant selected permissions. |
| `PATCH` | `/roles/:roleId` | `roles:manage` | Update a role and/or replace its grants. |

## Employees

| Method | Path | Required permission | Purpose |
| --- | --- | --- | --- |
| `GET` | `/employees` | `employees:read` | Search and filter the paginated employee directory by category, status and gender. |
| `POST` | `/employees` | `employees:manage` | Register an active employee with an ID, name, gender, category and joining date. |
| `GET` | `/employees/departments` | `employees:read` | List departments available for employee assignment. |
| `GET` | `/employees/exit-history` | `employees:read` | Search paginated employee exit events. |
| `GET` | `/employees/:employeeId` | `employees:read` | Retrieve an employee profile and their exit history. |
| `GET` | `/employees/qr-public?code=...` | Public, rate-limited | Return only employee code, name and department for a scanned QR code. |
| `GET` | `/employees/qr-attendance?code=...&month=YYYY-MM` | `attendance:read` | Return one employee's attendance records and totals for a selected month. |
| `PATCH` | `/employees/:employeeId` | `employees:manage` | Update employee details, contact fields, department, gender or category. |
| `PATCH` | `/employees/:employeeId/status` | `employees:manage` | Update employment status; an exit date and reason are required to record an exit. |
| `GET` | `/employees/qr-lookup?code=...` | `employees:qr:read` | Return a minimal identity for authorized application use. |

Employees are retained when inactive or exited. Each transition to `EXITED` creates an
`employee_exit_history` record; reactivating an employee does not remove prior exit events.
Attendance and other personal records remain behind authenticated self-service endpoints. A
QR URL can work without internet only when the app server is running and reachable on the same
local network. For local-network use, the frontend should use its same-origin API proxy
(`NEXT_PUBLIC_API_URL` blank or localhost), and backend `CORS_ORIGIN` must match the LAN frontend
origin.
List endpoints accept `page` and `pageSize` (maximum 100) and return `{ "data": { "items": [], "meta": { "page", "pageSize", "total" } } }`.

## Recruitment

| Method | Path | Required permission | Purpose |
| --- | --- | --- | --- |
| `GET` | `/recruitment/candidates` | `recruitment:read` | Search and page through candidates; optional `search` and normalized `joiningStatus` filters. |
| `GET` | `/recruitment/candidates/summary` | `recruitment:read` | Return candidate counts by joining outcome and the count needing review. |

Recruitment rows preserve the source serial number and interview fields separately from employee
profiles. Candidates are not automatically treated as employees: only `JOINED` records with a
valid joining date and supported gender are linked to active employee profiles. Rows with missing
join dates, missing exit reasons, possible duplicate names, or inconsistent chronology remain
visible with review notes. `GET /recruitment/candidates` accepts `page` and `pageSize` (maximum
100) and returns the standard paginated response.

## Attendance and shifts

| Method | Path | Required permission | Purpose |
| --- | --- | --- | --- |
| `GET` | `/shifts` | `shifts:read` | List configured shifts. |
| `POST` | `/shifts` | `shifts:manage` | Create a shift. |
| `PATCH` | `/shifts/:shiftId` | `shifts:manage` | Update a shift. |
| `GET` | `/shifts/assignments` | `shifts:read` | Return active shift assignments for a date. |
| `POST` | `/shifts/assignments` | `shifts:manage` | Assign or change an employee's shift and record history. |
| `GET` | `/shifts/history` | `shifts:read` | Search recorded shift changes. |
| `GET` | `/attendance/daily` | `attendance:read` | Return daily rows for active employees. |
| `POST` | `/attendance/records` | `attendance:manage` | Create or correct an employee attendance record. |
| `GET` | `/attendance/monthly` | `attendance:read` | Return monthly totals and per-day records. |
| `GET` | `/attendance/working-days` | `attendance:read` | Calculate working days and calendar overrides for a month. |
| `POST` | `/attendance/working-days` | `attendance:manage` | Create or update a holiday/week-off override. |

The default workweek has Sunday as week-off and the other six days as working. Calendar
overrides can classify individual dates as `WORKING`, `HOLIDAY`, or `WEEK_OFF`. Attendance
calculations apply shift breaks to worked time, shift grace periods to lateness, and end-time
differences to overtime.

## Leave and overtime

| Method | Path | Required permission | Purpose |
| --- | --- | --- | --- |
| `GET` | `/leave/types` | `leave:read` | List configured leave types. |
| `POST` | `/leave/types` | `leave:manage` | Create a leave type and annual allowance. |
| `PATCH` | `/leave/types/:leaveTypeId` | `leave:manage` | Update a leave type. |
| `GET` | `/leave/requests` | `leave:read` | Search leave requests; optional `status` and `employeeId` filters. |
| `POST` | `/leave/requests` | `leave:manage` | Submit a leave request. |
| `PATCH` | `/leave/requests/:requestId/status` | `leave:manage` | Approve, reject or cancel a pending leave request. |
| `GET` | `/leave/balances` | `leave:read` | Return annual leave balances for active or selected employees. |
| `POST` | `/leave/balances/:employeeId` | `leave:manage` | Set opening, credited and adjustment values. |
| `GET` | `/overtime/requests` | `overtime:read` | Search overtime requests. |
| `POST` | `/overtime/requests` | `overtime:manage` | Submit overtime with duration and break minutes. |
| `PATCH` | `/overtime/requests/:requestId/status` | `overtime:manage` | Approve or reject overtime and set approved minutes/multiplier. |
| `GET` | `/overtime/summary` | `overtime:read` | Return monthly requested, approved and payable overtime totals. |

Approved leave updates employee leave balances and attendance records. Approved overtime
calculates payable minutes as approved minutes multiplied by the configured approval
multiplier.

## Device integration

| Method | Path | Required permission | Purpose |
| --- | --- | --- | --- |
| `GET` | `/devices` | `devices:read` | List registered devices and counts; secrets are never returned. |
| `POST` | `/devices` | `devices:manage` | Register a device and return its integration key once. |
| `PATCH` | `/devices/:deviceId/status` | `devices:manage` | Enable or disable a device; enabling rotates and returns a new key. |
| `POST` | `/devices/:deviceId/probe` | `devices:manage` | Probe the registered endpoint; TCP probes are restricted to private IPv4. |
| `GET` | `/devices/:deviceId/mappings` | `devices:read` | List device-user-to-employee mappings. |
| `PUT` | `/devices/:deviceId/mappings/:deviceUserId` | `devices:manage` | Create or update a mapping. |
| `POST` | `/devices/:deviceId/sync` | `devices:manage` | Synchronize queued punches into daily attendance. |
| `GET` | `/devices/punch-logs` | `devices:read` | List punch logs; supports `status` and `deviceId` filters. |
| `GET` | `/devices/sync-history` | `devices:read` | List recent synchronization runs. |
| `GET` | `/devices/monitoring` | `devices:read` | Return device connectivity, last-seen data, and event counts. |
| `POST` | `/devices/ingest/:deviceId/punches` | Device integration key | Receive a push punch batch using `X-Device-Integration-Key`; no user session is required. |

Punch batches contain at most 1,000 records. Each record requires a device user ID, unique
punch key, and ISO-8601 timestamp; direction is optional. Event keys are idempotent and
unmapped punches can be mapped later. TCP probe registration requires an RFC1918 IPv4 address
and checks only that explicitly configured endpoint; it does not scan or download punches.
See [device-integration.md](./device-integration.md) for connector setup and limitations.

## Reports and workforce analytics

| Method | Path | Required permission | Purpose |
| --- | --- | --- | --- |
| `GET` | `/reports/analytics?month=YYYY-MM` | `reports:read` | Return department, gender, attendance and shift analytics. |
| `GET` | `/reports/attendance?month=YYYY-MM` | `reports:read` | Return monthly attendance totals by employee. |
| `GET` | `/reports/exits?from=YYYY-MM-DD&to=YYYY-MM-DD` | `reports:read` | Return employee exit events in a date range. |
| `GET` | `/reports/shifts?month=YYYY-MM` | `reports:read` | Return shift-level attendance, lateness and overtime totals. |
| `GET` | `/reports/manpower` | `reports:read` | Return active employee allocation by department and category. |
| `GET` | `/reports/workforce-intelligence` | `reports:read` | Return attendance anomaly signals, absenteeism trends, department outlook and a next-month attendance forecast. |
| `GET` | `/reports/:reportType/export?format=xlsx\|pdf` | `reports:read` | Download Excel or PDF for `analytics`, `attendance`, `exits`, `shifts`, or `manpower`; use the corresponding report filters. |

Manpower department assignments are updated through
`PATCH /employees/:employeeId` and require `employees:manage`. Reports are permission-gated
with `reports:read`; department-level authorization scopes are not currently implemented.

Workforce intelligence uses a transparent six-complete-month attendance trend, not an external
AI service. Anomaly signals require at least five recorded shifts and an employee absenteeism
rate at least 20 percentage points and 2x above the department baseline. Forecasts are
trend-based and include confidence/data coverage; projected unavailable staff is based on
recorded absenteeism and is not a demand-based staffing plan.

## Employee self-service

| Method | Path | Required permission | Purpose |
| --- | --- | --- | --- |
| `GET` | `/self-service/attendance?month=YYYY-MM` | `attendance:read:self` | View your own attendance records and totals. |
| `GET` | `/self-service/shifts?month=YYYY-MM` | `shifts:read:self` | View your own shift assignments and changes. |
| `GET` | `/self-service/leave?year=YYYY` | `leave:read:self` | View your own leave balances and requests. |
| `POST` | `/self-service/leave` | `leave:request:self` | Submit a leave request; the employee is resolved from the signed-in account. |
| `PATCH` | `/self-service/leave/:requestId/cancel` | `leave:request:self` | Cancel your own pending leave request. |
| `GET` | `/self-service/payroll?month=YYYY-MM` | `payroll:read:self` | View your own payroll-ready estimate after attendance close. |
| `GET` | `/self-service/payroll/export?month=YYYY-MM&format=xlsx\|pdf` | `payroll:read:self` | Download your own monthly estimate after attendance close. |
| `GET` | `/self-service/notifications` | `notifications:read:self` | List notifications addressed to your linked employee record. |
| `PATCH` | `/self-service/notifications/:notificationId/read` | `notifications:read:self` | Mark one of your own notifications as read. |
| `PATCH` | `/self-service/notifications/read-all` | `notifications:read:self` | Mark your own notifications as read. |

An administrator must explicitly link a user account to an employee record. Self-service APIs
derive the employee ID from that relation and never accept an employee ID supplied by the caller.
The personal payroll file is an attendance-based estimate, not a statutory payslip or tax
calculation.

## Notifications and audit

| Method | Path | Required permission | Purpose |
| --- | --- | --- | --- |
| `GET` | `/notifications` | `notifications:read` | List organization alerts with the current user's read state. |
| `PATCH` | `/notifications/:notificationId/read` | `notifications:manage` | Mark an organization alert as read for the current user. |
| `PATCH` | `/notifications/read-all` | `notifications:manage` | Mark organization alerts as read for the current user. |
| `GET` | `/audit-logs?page=1&pageSize=25` | `audit:read` | View paginated authenticated mutation history and actor metadata. |

Notification read state is stored per user; one administrator marking an alert read does not
hide it from another administrator. Employee accounts only receive employee-targeted alerts.
The audit trail records the actor, HTTP method, sanitized resource path and response status for
authenticated state-changing API requests. It never stores request bodies, passwords, tokens or
query-string values.

## Payroll

| Method | Path | Required permission | Purpose |
| --- | --- | --- | --- |
| `GET` | `/payroll/monthly?month=YYYY-MM` | `payroll:read` | Return payroll estimates, attendance counts, missing-salary warnings and approval status. |
| `GET` | `/payroll/reconciliation?month=YYYY-MM` | `payroll:read` | Check attendance close counts, salary completeness, pending requests, approved leave alignment and payroll arithmetic. |
| `POST` | `/payroll/reconciliation` | `payroll:reconcile` | Persist a reconciliation snapshot only when all checks pass. |
| `GET` | `/payroll/policy` | `payroll:read` | Return the configured LOP and standard workday-hours policy. |
| `PATCH` | `/payroll/policy` | `payroll:manage` | Update half-day/late LOP behavior, late deduction days, or standard workday hours. |
| `PATCH` | `/payroll/employees/:employeeId/salary` | `payroll:manage` | Set an employee's monthly base salary. |
| `GET` | `/payroll/monthly/export?month=YYYY-MM` | `payroll:read` | Download payroll XLSX only after attendance close, complete salary data and a current successful reconciliation. |
| `GET` | `/payroll/attendance/export?month=YYYY-MM` | `payroll:read` | Download attendance details only after the month has been closed. |

Payroll divides monthly salary by the actual number of calendar days in the month. Absences count
as one LOP day, half-days and late records follow the configured policy (defaults: 0.5 and 0.25
days respectively), and LOP is capped at the month's calendar days. Overtime pay uses approved
overtime minutes and their approved multipliers. Monthly salary is excluded from ordinary employee
and attendance responses and is only returned by payroll-permission-protected endpoints.
Payroll exports are estimates; they do not calculate taxes, benefits, statutory deductions, or
provider-specific payroll formats.
The reconciliation snapshot is invalidated when its payroll inputs change; exports remain blocked
until the month is reconciled again.

Unknown routes and unsupported deletes are not treated as successful operations. A `403`
response means the authenticated account lacks a backend permission; hiding a menu item is not
considered authorization.
