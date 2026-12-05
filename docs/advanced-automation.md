# Phase 3 – Advanced Automation

## Attendance automation

The API runs attendance automation after startup and periodically according to
`AUTOMATION_INTERVAL_MS` (default: 1 hour).

- Working-day schedules use the existing work-calendar overrides. Sundays are week-offs
  unless an override changes them.
- Employees with no attendance record are marked `ABSENT` after `ABSENT_MARK_CUTOFF`
  (default: `18:00` UTC).
- Existing attendance records are updated to `LATE` when an assigned shift's grace-adjusted
  check-in calculation produces lateness.
- A missing check-in or check-out after cutoff creates a deduplicated automation notification.
- Approved leave and calendar holiday/week-off records are not changed to absent.

Manual attendance corrections are rejected for any record belonging to a closed month.

## Contract expiry reminders

Employee records support an optional contract end date. Set it in employee registration or
employee profile editing. The automation job creates reminders for the day counts configured
in `CONTRACT_REMINDER_DAYS` (default: `30,14,7`).

Notifications are deduplicated by employee, contract date, and remaining day count.

## Monthly attendance closing

Users with `attendance:manage` can close a month from the monthly attendance page. The API
also closes the previous month automatically on the first UTC day of each month.

Closing a month:

1. Creates or updates an attendance month-close record.
2. Locks every attendance record in that month.
3. Prevents further manual, device, or API attendance edits to locked records.

Automatic closing runs only once effectively because the month-close record is unique. Use
database backup/restore procedures before changing historical closed records.

## Notifications

Automation notifications are exposed through `GET /api/notifications`. Authenticated users
can mark individual notifications read or mark all unread notifications read. The dashboard
header refreshes unread notifications every minute.

Notification types include `ABSENT_MARKED`, `MISSING_PUNCH`, `CONTRACT_EXPIRY`, and
Phase 2 device alerts are displayed through the existing device-monitoring records.

## Environment settings

```text
AUTOMATION_INTERVAL_MS=3600000
ABSENT_MARK_CUTOFF=18:00
CONTRACT_REMINDER_DAYS=30,14,7
```

Use UTC-based shift and cutoff comparisons consistently. If the organization's shift times
are in a local zone, configure a deployment timezone or adjust the automation service before
production use.
