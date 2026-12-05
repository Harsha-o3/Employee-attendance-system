# Architecture

## Stage 1 foundation

The project is an npm-workspaces monorepo with three independently maintained areas:

- `frontend/`: Next.js App Router, React, TypeScript, and Tailwind CSS.
- `backend/`: Express REST API, TypeScript, Zod-based environment validation, and Prisma.
- `device-integration/`: isolated workspace reserved for manufacturer adapters and punch synchronization.

The API persists application data in MySQL through Prisma. The schema defines users, roles,
permissions, rotating authentication sessions, departments, employee profiles, and employee
exit events. Additional feature entities are introduced through Prisma migrations; production
schemas must not be changed manually.

MySQL is provided for local development by Docker Compose and stores its data in a named volume.
Secrets and connection strings are supplied through ignored `.env` files; only example files
belong in source control.

The browser application and API are separate processes. The frontend is served on port 3000,
and the API defaults to port 4000 with liveness and database readiness endpoints at `/api/health`
and `/api/health/ready`. API CORS is restricted to the configured frontend origin.

## Runtime flow

```text
Browser → Next.js frontend → Express REST API → Prisma → MySQL
                                             ↘ device-integration (future)
```

## Stage 2 authentication and authorization

The browser uses HTTP-only, same-site cookies: a short-lived HS256 access JWT and a rotating,
high-entropy refresh token. Only a SHA-256 digest of each refresh token is stored in
`auth_sessions`. Sessions are checked against MySQL on protected requests and can be revoked at
logout. Passwords are bcrypt-hashed; sign-in is rate-limited, and state-changing authentication
requests validate the configured origin.

Permissions are stored through `roles` and `role_permissions`, not trusted from the browser.
Protected API routes query the caller's current grants. The frontend uses those grants only to
show appropriate navigation and actions. Role and account administration are available under
`/api/roles` and `/api/users`; the dashboard overview is served from `/api/dashboard/overview`.
The bootstrap administrator is created only when explicit bootstrap email and password values
are configured for the database seed.

The current dashboard aggregates employee, department, role, permission, and account data from
MySQL. Global dashboard access is limited to Super Admin and HR Admin by default; department
scoping must be implemented before granting global data permissions to department roles.

## Stage 3 employee management

Employee registration, searchable directory, On-Role/Off-Role classification, gender, employee
profiles, status changes, and exit history are implemented under `/api/employees` and the
permission-protected employee workspace. Exit events persist independently from current employee
status so reactivation does not erase the employment record.

Attendance, shifts, leave, overtime, reports, audit logging, and hardware integration follow in
their corresponding modules without coupling manufacturer-specific protocols to the core API.

## Stage 4 attendance and shift management

Stage 4 adds shift definitions, effective-dated assignments, immutable assignment-change
history, attendance records, break/grace/overtime calculations, monthly summaries, and
calendar overrides. Protected APIs use the existing session and permission middleware.
