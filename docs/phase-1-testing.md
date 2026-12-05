# Phase 1 – Complete System Testing

## Automated unit and security suite

Run the existing suite before the live integration checks:

```powershell
npm test
npm run test:security
npm run build
npm audit --omit=dev
```

The suite covers authentication tokens and passwords, employee validation and exit rules,
attendance date/time parsing, shift metrics, overtime calculations, report exports,
environment validation, JSON errors, trusted origins, and private-network device adapters.

## Live Phase 1 integration suite

Start MySQL and the API in one PowerShell window:

```powershell
docker compose up -d mysql
npm run dev:backend
```

In a second PowerShell window, run:

```powershell
npm run test:phase1
```

The live suite logs in with the configured bootstrap administrator and creates temporary,
clearly identified records for employee, attendance, shift, leave, overtime, device, and report
operations. It verifies:

- Admin dashboard access and organization-wide queries.
- Employee-user denial for admin and dashboard endpoints.
- Employee CRUD and profile reads.
- Shift creation and effective-dated assignment.
- Attendance calculation accuracy, working-day overrides, and monthly summaries.
- Leave overlap/balance behavior, approvals, and overtime approval totals.
- Device registration, employee mapping, punch ingestion, duplicate detection, and sync.
- Analytics and report endpoints plus XLSX export.
- Eight simultaneous application-user logins and independent authentication sessions, within the configured login rate limit.
- Cleanup of temporary database records.

The suite requires `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` in `backend/.env`.
It uses `http://localhost:4000` and `http://localhost:3000` by default. Override the API origin
and trusted browser origin only when testing an alternate local deployment:

```powershell
$env:PHASE1_API_URL = "http://localhost:4100"
$env:PHASE1_WEB_ORIGIN = "http://localhost:3000"
npm run test:phase1
Remove-Item Env:PHASE1_API_URL, Env:PHASE1_WEB_ORIGIN
```

Temporary records are removed after successful and failed test execution. Review the API logs
and database if cleanup reports a failure.

## Manual acceptance checklist

Before production release, an authorized tester should also complete these browser checks:

- Admin and employee sign-in, logout, expired-session handling, and refresh behavior.
- Create, edit, deactivate, reactivate, and exit an employee.
- Verify employee directory filters, gender classification, exit history, and department changes.
- Verify Sunday/week-off defaults and custom working/holiday calendar overrides.
- Confirm one employee's check-in, break, check-out, grace, late, and overtime totals.
- Submit overlapping leave requests and verify balance/approval failures and approved attendance.
- Submit overlapping overtime and verify requested, approved, multiplier, and payable totals.
- Register, disable, re-enable, map, ingest, deduplicate, and synchronize a face-punch device.
- Verify report values against database totals and download both XLSX and PDF.
- Run representative operations from two or more browser sessions at the same time.
- Confirm users receive 403 responses for endpoints outside their permissions.
