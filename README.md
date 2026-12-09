# Employee Attendance & Workforce Management System

A full-stack HR and operations application for employee records, recruitment, attendance,
shift scheduling, leave, overtime, biometric-device punch ingestion, workforce reporting,
payroll preparation, and employee self-service. The system combines a Next.js web app, an
Express/TypeScript API, Prisma, and MySQL. It is designed around authenticated access,
server-enforced permissions, traceable records, and explicit handling of missing data.

> **Implementation status:** The core application and the features described below are
> implemented. The recruitment register has been populated from the supplied GET & DET
> recruitment workbook. Direct vendor-protocol or biometric-face recognition is not included:
> punch ingestion requires a trusted connector that can send authenticated events to the API.

## Table of contents

- [Project at a glance](#project-at-a-glance)
- [Implemented features](#implemented-features)
- [Architecture](#architecture)
- [Repository structure](#repository-structure)
- [Technology stack](#technology-stack)
- [Requirements](#requirements)
- [Local setup on Windows](#local-setup-on-windows)
- [Local Kubernetes on Docker Desktop](#local-kubernetes-on-docker-desktop)
- [Environment configuration](#environment-configuration)
- [Application access and roles](#application-access-and-roles)
- [Feature details](#feature-details)
- [Recruitment workbook import](#recruitment-workbook-import)
- [API overview](#api-overview)
- [Testing and verification](#testing-and-verification)
- [Build and operational commands](#build-and-operational-commands)
- [Security, privacy, and data handling](#security-privacy-and-data-handling)
- [Known limitations and integration boundaries](#known-limitations-and-integration-boundaries)
- [Production deployment](#production-deployment)
- [Documentation](#documentation)

## Project at a glance

| Area | Implementation |
| --- | --- |
| Web application | Next.js App Router, React, TypeScript, Tailwind CSS |
| API | Express 5, TypeScript, Zod validation |
| Persistence | MySQL 8.4 with Prisma schema and additive migrations |
| Authentication | HTTP-only cookies, short-lived signed access tokens, rotating refresh sessions |
| Authorization | Database-backed roles and permissions enforced by API middleware |
| Device interface | Authenticated punch-ingestion API, mapping, duplicate detection, sync and monitoring |
| Reporting | Attendance, exit, shift, department and workforce reports; XLSX and PDF exports |
| Local development | npm workspaces and Docker Compose MySQL |
| Local Kubernetes | Optional Docker Desktop Kubernetes overlay for MySQL only |
| Production deployment | Docker Compose, Caddy HTTPS reverse proxy, migrations, backup and restore checks |

## Implemented features

### Identity and administration

- Login, logout, session refresh, account creation, and role assignment.
- System roles, configurable permissions, and a database-backed administration dashboard.
- Navigation and page actions reflect the signed-in user's permissions.
- Backend authorization remains authoritative even if a user directly calls an API endpoint.
- Audit history for API mutations, without storing request bodies, passwords, tokens, or query values.

### Recruitment and employees

- Recruitment register with source serial numbers, candidate and education details, interview
  information, department/section, recruitment outcomes, and review flags.
- Searchable employee directory, employee profiles, registration, gender classification,
  age, qualification, experience, pass-out year, location, designation, department/section,
  joining/leaving dates, and On-Role/Off-Role employment category.
- Active, inactive, and exited employment states, with a retained exit-history record.
- Candidate records are separate from employees; eligible confirmed joiners and former employees
  are linked to active or exited employee profiles, while non-joiners remain candidates.
- Employee QR generation and a permission-protected lookup that returns a minimal profile.
- Explicit user-account-to-employee linking for self-service.

### Attendance and shifts

- Daily attendance records and corrections with attendance-date validation.
- Monthly attendance summaries, working-day totals, calendar overrides, and month closing.
- Shift configuration, effective-dated employee assignments, rosters, and shift-change history.
- Break-adjusted worked time, grace-adjusted late minutes, and shift-based overtime calculations.
- Closed-month attendance records are locked against later manual and device updates.

### Leave and overtime

- Configurable leave types and annual balances.
- Leave request, overlap validation, approval/rejection, and balance updates.
- Approved leave is reflected in attendance as `ON_LEAVE` on eligible working dates.
- Overtime requests, approval/rejection, approved-minute adjustments, multipliers, and summaries.

### Device integration

- Attendance device registration, one-time integration keys, and employee/device-user ID mapping.
- Authenticated push ingestion of punch batches and idempotent device event keys.
- Duplicate-punch detection and retained duplicate event logs.
- Automatic processing of mapped events, retryable pending events, manual synchronization,
  synchronization history, and monitoring.
- Explicitly registered private IPv4 TCP endpoint probes; no network scanning.

### Automation and notifications

- Automatic absent marking after the configured cutoff on working days.
- Late-arrival detection and missing-punch notifications.
- Contract-expiry reminders with configurable day thresholds.
- Automatic monthly closing on the first UTC day, plus authorized manual close.
- Deduplicated alerts and per-user read state; employee-facing notifications are employee-scoped.

### Reports, analytics, and payroll preparation

- Monthly attendance, employee exits, shift, department, gender, and manpower-allocation reports.
- XLSX and PDF report exports where supported by the report.
- Explainable workforce trends, anomaly indicators, department outlook, and a next-month
  attendance forecast with data-coverage/confidence indicators.
- Monthly payroll-ready summaries using attendance, approved overtime, salary, and configured
  loss-of-pay rules.
- Payroll reconciliation checks and stale-input detection. Organization exports are gated on
  attendance close and a current successful reconciliation.
- Employee self-service for personal attendance, shifts, leave, notifications, and monthly
  payroll-ready estimates.

## Architecture

```text
Employee / administrator browser
        |
        v
Next.js web application  (default: http://localhost:3000)
        |
        | HTTPS/REST, HTTP-only session cookies
        v
Express API              (default: http://localhost:4000)
        |
        +---- authentication, permissions, validation, audit
        +---- employee, recruitment, attendance, shifts, leave, overtime
        +---- devices, notifications, payroll, analytics, reports
        |
        v
Prisma data access
        |
        v
MySQL 8.4

Trusted attendance connector
        |  X-Device-Integration-Key + punch events
        +----------------------------------------> Express API
```

The frontend and API are separate applications in one npm-workspaces monorepo. The backend
owns validation, permissions, business rules, and persistence. MySQL changes are represented
by Prisma migrations; do not make manual production schema changes.

## Repository structure

```text
.
├── frontend/
│   └── src/
│       ├── app/                 # Auth, dashboard, employees, attendance, reports, etc.
│       ├── components/          # Shared UI, navigation, employee and report components
│       ├── context/             # Authentication context
│       ├── services/            # Typed API client
│       └── types/               # Frontend domain types
├── backend/
│   ├── prisma/
│   │   ├── migrations/          # Additive MySQL schema migrations
│   │   ├── schema.prisma        # Data model
│   │   ├── import-recruitment.ts
│   │   └── parse-recruitment-xlsx.py
│   ├── src/
│   │   ├── config/              # Environment, database, CORS
│   │   ├── middleware/          # Auth, permissions, validation, errors, audit
│   │   ├── modules/             # Feature APIs
│   │   ├── services/            # Attendance, payroll, device and automation logic
│   │   └── jobs/                # Scheduled device and attendance jobs
│   └── tests/                   # Backend unit, security and live integration tests
├── device-integration/
│   ├── src/                     # Shared device parsing, adapter and address validation
│   └── tests/
├── database/
│   └── backups/                 # Local/production backup destination (protect as sensitive)
├── bridge/
│   ├── base/                    # Docker Compose Bridge Kubernetes manifests for MySQL
│   └── overlays/desktop/        # Docker Desktop storage and LoadBalancer overrides
├── deployment/
│   ├── docker/                  # Production Docker, Compose, Caddy and backup services
│   └── scripts/                 # Backup, restore-check and smoke-test scripts
├── docs/                        # Architecture, API, testing, automation and operations guides
├── docker-compose.yml           # Local MySQL service
├── .env.example                 # Local MySQL settings template
└── package.json                 # Root scripts and npm workspaces
```

## Technology stack

- **Frontend:** Next.js 16, React 19, TypeScript, Tailwind CSS, Lucide icons, Recharts.
- **Backend:** Node.js, Express 5, TypeScript, Zod, Prisma 7, MariaDB Node.js driver/adapter.
- **Database:** MySQL 8.4.
- **Device integration package:** TypeScript; validates punch batches and private IPv4 targets.
- **Exports:** XLSX generation and PDFKit.
- **Deployment:** Docker, Docker Compose, Caddy, optional Docker Desktop Kubernetes for local
  MySQL, PowerShell and Node.js operational scripts.

## Requirements

- Windows 10/11 with PowerShell, or a supported Linux/macOS development environment.
- Node.js 20.9 or later and npm 10 or later.
- Docker Desktop with Docker Compose for the local MySQL service.
- Docker Desktop Kubernetes and `kubectl` only for the optional local Kubernetes MySQL overlay.
- Python 3 on `PATH` only if running the recruitment workbook import command.

## Local setup on Windows

Run these commands from the repository root in PowerShell.

### 1. Configure local environment files

```powershell
Copy-Item .env.example .env
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env
```

Edit `.env` and `backend\.env` locally. Set a MySQL root password, an application database
password, and an access-token secret. Make the backend `DATABASE_URL` match the database name,
application user, and password in `.env`. URL-encode special characters in the database URL
password. Keep `MYSQL_USER` as a non-root application account (for example, `attendance_app`);
`MYSQL_ROOT_PASSWORD` configures the MySQL `root` account, while `MYSQL_PASSWORD` belongs to
the application account. The official MySQL image rejects `MYSQL_USER=root`. Keep these files
private and out of source control.

### 2. Install dependencies and start MySQL

```powershell
npm install
docker compose up -d mysql
```

The local MySQL port is bound to `127.0.0.1:3308` (container port `3306`) to avoid collisions
with MySQL services and Docker Desktop Kubernetes load balancers. The database data is stored
in the `mysql_data` Docker volume.

### 3. Generate the data client, apply migrations, and seed access control

```powershell
npm run db:generate
npm run db:deploy
npm run db:seed
```

The bootstrap administrator is created only when both `BOOTSTRAP_ADMIN_EMAIL` and
`BOOTSTRAP_ADMIN_PASSWORD` are configured. The application does not ship a default admin
password. The seed command can update the configured bootstrap user's password if rerun; use
it intentionally. For permission updates that must not change existing admin credentials,
use:

```powershell
npm run db:sync-permissions --workspace backend
```

### 4. Start the frontend and API

```powershell
npm run dev
```

Or start them separately in different terminals:

```powershell
npm run dev:backend
npm run dev:frontend
```

- Web application: <http://localhost:3000>
- Login page: <http://localhost:3000/login>
- API liveness: <http://localhost:4000/api/health>
- API/database readiness: <http://localhost:4000/api/health/ready>

The development server reads the backend configuration from `backend/.env`.

## Local Kubernetes on Docker Desktop

The `bridge/base` and `bridge/overlays/desktop` Kustomize resources are an optional
Docker Compose Bridge conversion for **MySQL only**. They do not deploy the frontend or API
and are intended for local Docker Desktop Kubernetes, not production. The desktop overlay
uses the `hostpath` storage class and a 100 MiB persistent volume claim; customize storage and
capacity for your local cluster as needed.

The Kubernetes deployment reads its root and application passwords from a Secret named
`mysql-credentials`. Do not add password values to the manifests. Create the ignored local
credentials file `bridge/overlays/desktop/mysql-credentials.env` with these keys and secure
values:

```text
MYSQL_ROOT_PASSWORD=<unique-root-password>
MYSQL_PASSWORD=<unique-application-password>
```

Enable Kubernetes in Docker Desktop, select its Kubernetes context, then create the namespace,
Secret, and resources:

```powershell
docker compose stop mysql
kubectl config current-context
kubectl apply -f bridge/base/0-employee-attendance-system-namespace.yaml
kubectl create secret generic mysql-credentials `
  --namespace employee-attendance-system `
  --from-env-file=bridge/overlays/desktop/mysql-credentials.env `
  --dry-run=client -o yaml | kubectl apply -f -
kubectl apply -k bridge/overlays/desktop
kubectl get pods,services,persistentvolumeclaims -n employee-attendance-system
```

The desktop overlay exposes `mysql-published` as a `LoadBalancer` on port `3307`; the local
Docker Compose service publishes port `3308`. They use separate data stores, so set the backend
`DATABASE_URL` to the deployment you intend to use. The Kubernetes PVC is separate from the
Compose `mysql_data` volume; deleting the claim can delete its database data. Back up data before
removing or replacing it. Kubernetes Secrets are not encrypted merely because their values are
base64-encoded; restrict RBAC access and configure encryption at rest for any non-disposable
cluster.

## Environment configuration

The main backend settings are defined in `backend/.env.example`:

| Variable | Purpose | Default / example |
| --- | --- | --- |
| `NODE_ENV` | Runtime environment | `development` |
| `PORT` | API listening port | `4000` |
| `DATABASE_URL` | MySQL connection | Local `attendance_db` |
| `CORS_ORIGIN` | Exact allowed browser origin | `http://localhost:3000` |
| `ACCESS_TOKEN_SECRET` | Signing secret; use a unique secret of at least 32 characters | Required |
| `REFRESH_TOKEN_TTL_DAYS` | Refresh session lifetime | `7` |
| `BOOTSTRAP_ADMIN_EMAIL` | Optional seed administrator email | `admin@example.com` |
| `BOOTSTRAP_ADMIN_PASSWORD` | Optional seed administrator password | Set privately |
| `DEVICE_AUTO_SYNC_INTERVAL_MS` | Pending device punch retry interval | `30000` |
| `DEVICE_HEALTH_INTERVAL_MS` | Device-health job interval | `60000` |
| `DEVICE_STALE_AFTER_MS` | Push-device inactivity threshold | `900000` |
| `AUTOMATION_INTERVAL_MS` | Attendance automation interval | `3600000` |
| `ABSENT_MARK_CUTOFF` | UTC cutoff for absent marking | `18:00` |
| `CONTRACT_REMINDER_DAYS` | Contract reminder thresholds | `30,14,7` |

The local MySQL variables are in the root `.env.example`: `MYSQL_ROOT_PASSWORD`,
`MYSQL_DATABASE`, `MYSQL_USER`, and `MYSQL_PASSWORD`. Production configuration is separate;
see [Production deployment](#production-deployment) and the deployment guide.

## Application access and roles

Permissions are stored in the database, assigned to roles, and resolved on protected API
requests. A user's effective permissions are the union of their assigned roles. The UI hides
navigation and actions the user cannot access, but this is not a security boundary: the API
checks permissions independently.

| Seeded role | Intended use |
| --- | --- |
| **Super Admin** | Full application access, administration, and all registered permissions. |
| **HR Admin** | Employee and workforce operations, attendance, leave, overtime, devices, reports, and audit functions granted by the role definition. |
| **Department Manager** | Department/approval workflows; data is not automatically department-scoped. |
| **Department Engineer** | Employee, attendance, and shift operations. |
| **Supervisor** | Team attendance and request workflows. |
| **Employee** | Personal attendance, leave, shift, payroll-summary, and notification access. |

Permission examples include `employees:read`, `employees:manage`, `attendance:read`,
`attendance:manage`, `devices:read`, `devices:manage`, `reports:read`, `payroll:reconcile`,
`audit:read`, and the `:self` permissions for employee self-service. Recruitment list APIs
require `recruitment:read`; Super Admin receives all catalog permissions by default.

Department-scoped API enforcement is not implemented. Do not grant department roles global
dashboard or organization-wide report permissions unless the relevant data filters are added.
See [Permissions](docs/permissions.md).

## Feature details

### Recruitment register and employee lifecycle

The recruitment register preserves all source interview information. Employee profiles also
carry the employment-relevant fields needed after joining: name, gender, age, qualification,
experience, pass-out year, location, designation, department/section, joining status, and joining
and leaving dates. The register includes source S.No, qualification, experience,
education status, graduation year, age, location, interviewer, selection category, remarks,
designation, interview date/location, department, section, source joining status, joining and
leaving dates, and employment-classification notes.

Candidate joining outcomes are represented separately from employee employment status:

- **Joined:** create/link an active employee only when the joining date and supported gender are present.
- **Joined & Left:** create/link an exited employee when both dates and supported gender are present.
  If the source has no exit reason, the exit history explicitly records that it was not provided.
- **Yet to join:** keep as a candidate, not an active employee.
- **Will not join:** keep as a candidate, not an employee.
- Unknown source status is retained and flagged for review.

Employees have a unique employee code and retain imported personal, education, work, department,
joining-status, and employment-date details. Exiting an employee records an exit-history event.

### Attendance and calendar rules

- Sundays default to `WEEK_OFF`; Saturdays and weekdays default to `WORKING`.
- Authorized calendar overrides can change a date to `WORKING`, `HOLIDAY`, or `WEEK_OFF`.
- Daily and monthly attendance views include employee records, attendance status and shift context.
- Attendance statuses include `PRESENT`, `ABSENT`, `HALF_DAY`, `LATE`, `ON_LEAVE`, `HOLIDAY`,
  and `WEEK_OFF`.
- Work, grace-adjusted lateness, and overtime calculations use assigned shift times, breaks,
  and grace minutes.
- Approved leave writes `ON_LEAVE` attendance on eligible dates and updates the leave balance.
- Month close snapshots the attendance record count and locks records against later edits.
- Automation cutoff and closing comparisons use UTC. Configure and verify time-zone assumptions
  before using automation for a local shift schedule.

### Shifts

Shifts have start/end times, break minutes, grace minutes, and a display color. Assignments are
effective-dated. Changing an employee's shift ends the previous active assignment, creates a
new assignment, and records previous/new shift IDs, effective date, and reason in shift history.

### Leave and overtime

Leave requests are checked for date order, overlapping pending/approved requests, active leave
type, and available balance on approval. Approved requests update leave usage and attendance.
Overtime records track requested and approved minutes, reason, date, and payable multiplier.
Approval totals feed monthly summaries and payroll preparation.

### Devices and punch flow

1. An authorized administrator registers a device and configures a trusted connector.
2. Device user IDs are explicitly mapped to employee records.
3. The connector posts ISO-8601 punches with a device key and stable device-side punch key.
4. Repeated event keys are idempotently ignored; duplicates are recorded and reported.
5. Mapped punches are synchronized to attendance; unmapped/failed punches can be retried after
   mapping or recovery.
6. Monitoring shows last-seen time, sync runs, punch counts, and connectivity/error state.

The API does not include a vendor-specific machine polling protocol or face matching. The TCP
probe adapter only checks one registered RFC1918 private IPv4 endpoint and does not download
punches or scan the network. See [Device integration](docs/device-integration.md).

### Automation and notifications

The API starts attendance automation and device-health/sync jobs with the service process.
Attendance automation can mark active employees absent after the configured UTC cutoff, update
late-arrival status, alert for missing punches, issue contract reminders, and close the previous
month on the first UTC day. Notifications are deduplicated and can be read per user. Device
connectivity warnings currently appear in device monitoring through the device's error state;
they are not a separate push/email alerting service.

### Workforce analytics and reports

Reports include monthly attendance, exits, shifts, workforce analytics, and manpower allocation.
Exports are generated by the API in supported formats. Workforce intelligence provides
explainable trend calculations and confidence/data-coverage indicators; it is not an external
AI service and is not a demand-based staffing forecast. Review the underlying data before using
analytics for staffing decisions.

### Payroll preparation

Payroll reports use configured base salary, attendance, approved overtime and loss-of-pay rules.
The monthly salary divisor uses actual calendar days. Organization exports require attendance
month close and successful reconciliation against current inputs; relevant changes make the
snapshot stale and block export until it is reconciled again. Salary is protected by payroll
permissions and omitted from standard employee responses. Employee portal totals are estimates,
not statutory payslips; taxes, benefits, statutory deductions and provider-specific payroll
transmission are outside the current integration.

### Employee self-service, QR, and audit

An administrator explicitly links a user account to an employee record. Self-service APIs derive
the employee from the authenticated account and do not accept a client-selected employee ID.
Employees can view their own attendance and shifts, submit/cancel their own pending leave
requests, review leave balances and notifications, and view/export an individual payroll-ready
estimate when available.

QR codes link to a public page that returns only employee code, name, and department; they are
not proof of identity. Signed-in administrators with `attendance:read` can view the scanned
employee's monthly attendance; other employees must sign in to their linked account to view their
own attendance and self-service data. To scan without internet, keep the app server running and
connect the phone to the same local network. Generate the QR while using a LAN address or
hostname reachable from the phone, and set backend `CORS_ORIGIN` to that frontend address. The
same-origin API proxy is used when `NEXT_PUBLIC_API_URL` is blank or points to localhost; a
`localhost` QR link is local to the computer that created it. The QR cannot provide updated data
when the server cannot be reached. Audit entries capture actor, method, sanitized resource path,
and HTTP status; request bodies, passwords, tokens, and query-string values are excluded.

## Recruitment workbook import

The supplied **Production GET & DET Recruitment List.xlsx** was analyzed and imported into
MySQL. The recruitment register contains all **294** source records:

| Source joining status | Imported candidates | Linked employee profiles |
| --- | ---: | ---: |
| Joined (including lowercase source variants) | 141 | 140 |
| Joined & Left | 19 | 19 |
| Yet to join | 86 | 0 |
| Will not join | 48 | 0 |
| **Total** | **294** | **159** |

Import rules and review notes:

- Employee codes are generated as `REC-<source S.No>` (for example `REC-001`).
- Joined and Joined & Left rows are linked only when required employment dates and a supported
  gender are available. All imported profiles are Off-Role, as requested; original employment
  classification remains in the recruitment register.
- The joined row missing its joining date is held as a candidate for review.
- Joined & Left rows without a source exit reason are marked exited when their dates are valid;
  exit history states that the reason was not provided in the source workbook.
- Possible duplicate names are retained as separate source records; the importer does not merge
  people based on name alone.
- Two chronology inconsistencies (joining date preceding interview date) are flagged and left
  unchanged for source verification.
- Missing source values remain blank; the importer does not fabricate contact details, employee
  codes from another system, specific exit reasons, or dates.

The database import is idempotent by source serial number: rerunning the import updates the
matching recruitment rows rather than adding duplicate serials. It may create a missing eligible
employee profile if the row is still eligible. Review all flagged rows in **Recruitment register**
before assigning schedules, attendance history, payroll details, or account links.

To re-create eligible employee profiles from the already-imported recruitment register without
re-reading the workbook, run:

```powershell
npm run db:import-recruitment --workspace backend -- --from-database
```

The importer requires Python 3 for XLSX parsing and runs locally:

```powershell
npm run db:import-recruitment --workspace backend -- "C:\path\to\Production GET & DET Recruitment List.xlsx"
```

The parser reads the workbook locally; it does not upload data to a third-party service. Back
up the database before importing a replacement source file. Do not use the workbook importer to
merge later recruitment exports unless source serials and identity continuity have been checked.

## API overview

The local API base URL is `http://localhost:4000/api`. Successful JSON responses use
`{ "data": ... }`; errors use `{ "error": { "code": "...", "message": "..." } }`.
Protected API operations require an authenticated session and the required permission.

| Module | Example endpoints | Access examples |
| --- | --- | --- |
| Authentication | `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/me` | Public login; session for current user |
| Users and roles | `/users`, `/roles`, `/roles/permissions` | `users:*`, `roles:manage` |
| Recruitment | `/recruitment/candidates`, `/recruitment/candidates/summary` | `recruitment:read` |
| Employees | `/employees`, `/employees/:id`, `/employees/exit-history` | `employees:read/manage` |
| Attendance | `/attendance/daily`, `/attendance/records`, `/attendance/monthly`, `/attendance/close-month` | `attendance:read/manage` |
| Shifts | `/shifts`, `/shifts/assignments`, `/shifts/history` | `shifts:read/manage` |
| Leave | `/leave/types`, `/leave/requests`, `/leave/balances` | `leave:read/manage` |
| Overtime | `/overtime/requests`, `/overtime/summary` | `overtime:read/manage` |
| Devices | `/devices`, `/devices/monitoring`, `/devices/sync-history` | `devices:read/manage` |
| Punch ingestion | `/devices/ingest/:deviceId/punches` | Device integration key |
| Reports and analytics | `/reports/attendance`, `/reports/exits`, `/reports/analytics` | `reports:read` |
| Payroll | `/payroll/monthly`, `/payroll/reconciliation` | Payroll-specific permissions |
| Self-service | `/self-service/attendance`, `/self-service/leave`, `/self-service/payroll` | `:self` permissions |
| Notifications and audit | `/notifications`, `/audit-logs` | `notifications:*`, `audit:read` |

For request schemas, response shapes and the full route list, see
[API documentation](docs/api-documentation.md).

## Testing and verification

### Automated tests and build

```powershell
npm test
npm run test:security
npm run build
```

The unit/security suites cover authentication token behavior, role permissions, employee
validation, attendance/date calculations, payroll calculations and reconciliation helpers,
report exports, environment validation, trusted-origin behavior, API error handling, and device
adapter input validation.

### Live integration suite

The integration suite requires a running local MySQL database, API, and configured bootstrap
administrator (`BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` in `backend/.env`).
Start the API in one terminal and run the test from another:

```powershell
npm run dev:backend
npm run test:phase1
```

The live suite exercises database-backed permissions, employee and account operations,
attendance calculations and month close, leave and overtime, shifts/history, device ingestion
and duplicate detection, payroll reconciliation, exports, audit redaction, and concurrent
logins. The test creates temporary records and cleans them up. Do not run it against production.
See [Phase 1 testing](docs/phase-1-testing.md).

### Production dependency audit and smoke test

```powershell
npm audit --omit=dev
npm run test:smoke
```

The smoke test checks API health/readiness and the frontend login route. It does not sign in or
modify records.

## Build and operational commands

Run from the repository root unless a command explicitly uses a workspace.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start frontend and backend concurrently. |
| `npm run dev:backend` | Start the Express API in watch mode. |
| `npm run dev:frontend` | Start the Next.js development server. |
| `npm run build` | Build device integration, frontend, and backend. |
| `npm test` | Run device-integration and backend unit suites. |
| `npm run test:security` | Run backend security regression tests. |
| `npm run test:phase1` | Run live database/API integration tests; not for production. |
| `npm run test:smoke` | Check API readiness and web login route. |
| `npm run db:generate` | Generate Prisma client. |
| `npm run db:deploy` | Apply checked-in migrations to the configured database. |
| `npm run db:migrate --workspace backend -- --name <name>` | Create a development migration. |
| `npm run db:seed` | Seed default roles/permissions and optionally bootstrap admin. |
| `npm run db:sync-permissions --workspace backend` | Synchronize default grants without resetting the admin password. |
| `npm run db:import-recruitment --workspace backend -- <file.xlsx>` | Import the recruitment workbook locally. |
| `npm run db:backup` | Write a compressed database backup and SHA-256 checksum. |
| `npm run db:restore-check -- <backup.sql.gz>` | Verify and restore-check a backup in an isolated disposable MySQL container. |
| `npm run db:studio --workspace backend` | Open Prisma Studio for the configured database. |

## Security, privacy, and data handling

- Passwords are bcrypt-hashed. Refresh tokens are random, rotated, and stored as SHA-256
  digests. Access and refresh cookies are HTTP-only.
- Sign-in is rate-limited. State-changing authentication requests check the trusted origin.
- Backend endpoints validate input and enforce the signed-in user's current database permissions.
- Production configuration requires HTTPS and non-placeholder secrets. CORS is restricted to an
  exact origin; request bodies are size-limited; security headers are enabled.
- Device integration keys are displayed at registration and stored server-side as digests.
  Protect the connector's copy as a secret.
- Audit logs do not retain request payloads, query strings, passwords, or tokens.
- QR codes encode employee codes, not credentials or personal details.
- The face-punch integration stores punch event metadata/payloads only; it does not store face
  images or biometric templates.
- Employee, attendance, recruitment, and backup records are sensitive operational data.
  Restrict database and backup access, use authorized accounts, and protect backup destinations.
- Keep `.env`, `.env.production`, credentials, integration keys, and production data out of
  source control and logs.

## Known limitations and integration boundaries

- No manufacturer-specific device protocol, device polling implementation, biometric matching,
  face-template storage, or hardware-vendor SDK is included. A vetted connector/vendor adapter
  is needed for a physical device.
- Device push “online” state is inferred from authenticated uploads and configured inactivity
  thresholds; it is not a separate network heartbeat protocol.
- Department roles are not automatically scoped to department records. Organization-wide grants
  must be restricted accordingly.
- Attendance automation uses UTC comparisons; validate the organization's local time-zone and
  shift policies before enabling it in production. The current absent-marking job selects active
  employee records without checking their date of joining; add/verify hire-date eligibility before
  using it with future-dated hires.
- Payroll is a reconciliation/export workflow, not a connection to a statutory payroll provider.
- Forecasting is explainable trend analysis, not a machine-learning service or demand model.
- Candidate source data may contain incomplete, inconsistent, or ambiguous information. Review
  import flags; do not assume a candidate row is a verified employee record.
- Production readiness still requires organization-specific security review, infrastructure
  configuration, device acceptance testing, backup replication, and recovery exercises.

## Production deployment

The production Docker Compose stack is in `deployment/docker/`. It uses MySQL on a private
network, applies migrations before the API starts, and uses Caddy for automatic HTTPS. Scheduled
compressed backups and checksum files are written to the configured backup volume/location.
An off-host encrypted copy and restore testing are still required operational practices.

Start with [Production deployment and operations](docs/deployment-guide.md). Do not expose MySQL
or internal application ports publicly. Do not use `docker compose down -v` on data that must be
preserved.

## Documentation

- [Architecture](docs/architecture.md)
- [API documentation](docs/api-documentation.md)
- [Database schema](docs/database-schema.md)
- [Permissions](docs/permissions.md)
- [Attendance rules](docs/attendance-rules.md)
- [Device integration](docs/device-integration.md)
- [Advanced automation](docs/advanced-automation.md)
- [Phase 1 testing](docs/phase-1-testing.md)
- [Production deployment and operations](docs/deployment-guide.md)

