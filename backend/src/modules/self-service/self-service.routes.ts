import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/database";
import { requireAuth } from "../../middleware/auth.middleware";
import { requirePermission } from "../../middleware/permission.middleware";
import { getMonthPeriod } from "../../services/report-data";
import { getMonthlyPayroll } from "../../services/payroll-data";
import { createReportExport } from "../../services/report-exporter";
import { listNotifications, markAllNotificationsRead, markNotificationRead } from "../../services/notifications";
import { parseDateOnly } from "../../services/attendance-calculator";
import { HttpError } from "../../utils/http-error";
import { parseBody } from "../../utils/validation";

const router = Router();

async function getLinkedEmployee(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { employee: { select: { id: true } } }
  });
  if (!user?.employee) {
    throw new HttpError(403, "EMPLOYEE_ACCOUNT_NOT_LINKED", "Ask an administrator to link your account to an employee record.");
  }
  return user.employee;
}

function countWorkingDays(start: Date, end: Date): number {
  let count = 0;
  for (const date = new Date(start); date <= end; date.setUTCDate(date.getUTCDate() + 1)) {
    if (date.getUTCDay() !== 0) count++;
  }
  return count;
}

router.use(requireAuth);

router.get("/attendance", requirePermission("attendance:read:self"), async (request, response) => {
  const employee = await getLinkedEmployee(response.locals.userId);
  const period = getMonthPeriod(request.query.month);
  const [records, overrides] = await Promise.all([
    prisma.attendanceRecord.findMany({
      where: { employeeId: employee.id, attendanceDate: { gte: period.start, lte: period.end } },
      include: { shift: { select: { name: true, code: true, startTime: true, endTime: true } } },
      orderBy: { attendanceDate: "asc" }
    }),
    prisma.workCalendarOverride.findMany({
      where: { calendarDate: { gte: period.start, lte: period.end } },
      select: { calendarDate: true, dayType: true, name: true }
    })
  ]);
  const totals = { present: 0, absent: 0, halfDay: 0, late: 0, leave: 0, workedMinutes: 0, overtimeMinutes: 0 };
  for (const record of records) {
    totals.workedMinutes += record.workedMinutes;
    totals.overtimeMinutes += record.overtimeMinutes;
    if (record.status === "PRESENT") totals.present++;
    if (record.status === "ABSENT") totals.absent++;
    if (record.status === "HALF_DAY") totals.halfDay++;
    if (record.status === "LATE") totals.late++;
    if (record.status === "ON_LEAVE") totals.leave++;
  }
  response.json({
    data: {
      month: period.month,
      totals,
      records,
      calendarOverrides: overrides.map(({ calendarDate, ...override }) => ({
        date: calendarDate.toISOString().slice(0, 10),
        ...override
      }))
    }
  });
});

router.get("/shifts", requirePermission("shifts:read:self"), async (request, response) => {
  const employee = await getLinkedEmployee(response.locals.userId);
  const period = getMonthPeriod(request.query.month);
  const [assignments, changes] = await Promise.all([
    prisma.shiftAssignment.findMany({
      where: {
        employeeId: employee.id,
        status: "ACTIVE",
        effectiveFrom: { lte: period.end },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: period.start } }]
      },
      include: { shift: true },
      orderBy: { effectiveFrom: "desc" }
    }),
    prisma.shiftChangeHistory.findMany({
      where: { employeeId: employee.id, effectiveDate: { gte: period.start, lte: period.end } },
      orderBy: [{ effectiveDate: "desc" }, { createdAt: "desc" }],
      take: 100
    })
  ]);
  response.json({ data: { month: period.month, assignments, changes } });
});

router.get("/leave", requirePermission("leave:read:self"), async (request, response) => {
  const employee = await getLinkedEmployee(response.locals.userId);
  const yearValue = typeof request.query.year === "string" ? Number(request.query.year) : new Date().getUTCFullYear();
  if (!Number.isInteger(yearValue) || yearValue < 2000 || yearValue > 2100) {
    throw new HttpError(400, "VALIDATION_ERROR", "Year must be between 2000 and 2100.");
  }
  const [requests, types, balances] = await Promise.all([
    prisma.leaveRequest.findMany({
      where: { employeeId: employee.id },
      include: { leaveType: { select: { id: true, name: true, code: true } } },
      orderBy: [{ startDate: "desc" }, { createdAt: "desc" }],
      take: 100
    }),
    prisma.leaveType.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
    prisma.leaveBalance.findMany({ where: { employeeId: employee.id, year: yearValue } })
  ]);
  const balanceMap = new Map(balances.map((balance) => [balance.leaveTypeId, balance]));
  response.json({
    data: {
      year: yearValue,
      requests,
      balances: types.map((type) => {
        const balance = balanceMap.get(type.id);
        const opening = Number(balance?.opening ?? 0);
        const credited = Number(balance?.credited ?? type.annualAllowance);
        const used = Number(balance?.used ?? 0);
        const adjustment = Number(balance?.adjustment ?? 0);
        return {
          leaveType: type,
          opening,
          credited,
          used,
          adjustment,
          available: opening + credited + adjustment - used
        };
      })
    }
  });
});

router.post("/leave", requirePermission("leave:request:self"), async (request, response) => {
  const employee = await getLinkedEmployee(response.locals.userId);
  const body = parseBody(z.object({
    leaveTypeId: z.string().min(1),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).transform(parseDateOnly),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).transform(parseDateOnly),
    reason: z.string().trim().min(2).max(1000)
  }), request.body);
  if (body.endDate < body.startDate) {
    throw new HttpError(400, "VALIDATION_ERROR", "The leave end date cannot precede the start date.");
  }
  const leaveType = await prisma.leaveType.findUnique({ where: { id: body.leaveTypeId } });
  if (!leaveType || !leaveType.isActive) {
    throw new HttpError(400, "INVALID_LEAVE_TYPE", "The selected leave type is not available.");
  }
  const overlap = await prisma.leaveRequest.findFirst({
    where: {
      employeeId: employee.id,
      status: { in: ["PENDING", "APPROVED"] },
      startDate: { lte: body.endDate },
      endDate: { gte: body.startDate }
    },
    select: { id: true }
  });
  if (overlap) throw new HttpError(409, "LEAVE_OVERLAP", "You already have pending or approved leave in that date range.");
  const totalDays = countWorkingDays(body.startDate, body.endDate);
  if (totalDays < 1) throw new HttpError(400, "VALIDATION_ERROR", "The selected dates contain no working days.");
  const leaveRequest = await prisma.leaveRequest.create({
    data: {
      employeeId: employee.id,
      leaveTypeId: body.leaveTypeId,
      startDate: body.startDate,
      endDate: body.endDate,
      reason: body.reason,
      totalDays,
      requestedBy: response.locals.userId
    },
    include: { leaveType: { select: { id: true, name: true, code: true } } }
  });
  response.status(201).json({ data: leaveRequest });
});

router.patch("/leave/:requestId/cancel", requirePermission("leave:request:self"), async (request, response) => {
  const employee = await getLinkedEmployee(response.locals.userId);
  const requestId = parseBody(z.string().min(1), request.params.requestId);
  const existing = await prisma.leaveRequest.findFirst({
    where: { id: requestId, employeeId: employee.id },
    select: { id: true, status: true }
  });
  if (!existing) throw new HttpError(404, "LEAVE_REQUEST_NOT_FOUND", "The leave request was not found.");
  if (existing.status !== "PENDING") {
    throw new HttpError(409, "LEAVE_REQUEST_FINALIZED", "Only your pending leave requests can be cancelled.");
  }
  response.json({
    data: await prisma.leaveRequest.update({
      where: { id: existing.id },
      data: { status: "CANCELLED" }
    })
  });
});

router.get("/payroll", requirePermission("payroll:read:self"), async (request, response) => {
  const employee = await getLinkedEmployee(response.locals.userId);
  const report = await getMonthlyPayroll(request.query.month, employee.id);
  const summary = report.rows.find(({ employeeId }) => employeeId === employee.id);
  response.json({
    data: {
      month: report.month,
      approvalStatus: report.approvalStatus,
      summary: report.approvalStatus === "APPROVED" ? summary ?? null : null,
      policy: report.policy
    }
  });
});

router.get("/payroll/export", requirePermission("payroll:read:self"), async (request, response) => {
  const employee = await getLinkedEmployee(response.locals.userId);
  const report = await getMonthlyPayroll(request.query.month, employee.id);
  if (report.approvalStatus !== "APPROVED") {
    throw new HttpError(409, "ATTENDANCE_NOT_APPROVED", "Your monthly summary is available after attendance is closed.");
  }
  const summary = report.rows.find(({ employeeId }) => employeeId === employee.id);
  if (!summary) throw new HttpError(404, "PAYROLL_SUMMARY_NOT_FOUND", "No payroll summary exists for this month.");
  if (!summary.salaryConfigured) {
    throw new HttpError(409, "PAYROLL_DATA_INCOMPLETE", "Your monthly base salary has not been configured.");
  }
  const format = parseBody(z.enum(["xlsx", "pdf"]).default("xlsx"), request.query.format);
  const exported = await createReportExport(format, `Personal payroll-ready summary - ${report.month}`, [
    "Month", "Employee ID", "Employee", "Department", "Monthly base salary", "Present days",
    "Absent days", "Half days", "Late records", "LOP days", "LOP deduction",
    "Approved overtime minutes", "Payable overtime hours", "Overtime pay", "Estimated net pay"
  ], [[
    report.month, summary.employeeCode, summary.fullName, summary.department, summary.monthlyBaseSalary,
    summary.presentDays, summary.absentDays, summary.halfDays, summary.lateRecords, summary.lopDays,
    summary.lopDeduction, summary.overtimeMinutes, summary.payableOvertimeHours,
    summary.overtimePay, summary.netPay
  ]]);
  response
    .setHeader("Content-Type", exported.contentType)
    .setHeader("Content-Disposition", `attachment; filename="personal-payroll-${report.month}.${exported.extension}"`)
    .setHeader("Access-Control-Expose-Headers", "Content-Disposition")
    .send(exported.buffer);
});

router.get("/notifications", requirePermission("notifications:read:self"), async (_request, response) => {
  const employee = await getLinkedEmployee(response.locals.userId);
  const unreadOnly = _request.query.unread === "true";
  response.json({ data: await listNotifications(response.locals.userId, { employeeId: employee.id, unreadOnly }) });
});

router.patch("/notifications/read-all", requirePermission("notifications:read:self"), async (_request, response) => {
  const employee = await getLinkedEmployee(response.locals.userId);
  response.json({
    data: { readCount: await markAllNotificationsRead(response.locals.userId, employee.id) }
  });
});

router.patch("/notifications/:notificationId/read", requirePermission("notifications:read:self"), async (request, response) => {
  const employee = await getLinkedEmployee(response.locals.userId);
  const notificationId = parseBody(z.string().min(1), request.params.notificationId);
  response.json({
    data: await markNotificationRead(notificationId, response.locals.userId, employee.id)
  });
});

export default router;
