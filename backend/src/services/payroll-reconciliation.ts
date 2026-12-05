import { createHash } from "node:crypto";
import { prisma } from "../config/database";
import { HttpError } from "../utils/http-error";
import { getMonthPeriod } from "./report-data";
import { getMonthlyPayroll } from "./payroll-data";

type ReconciliationCheck = {
  code: string;
  label: string;
  passed: boolean;
  details: string;
};

export function workingLeaveDates(start: Date, end: Date, monthStart: Date, monthEnd: Date): string[] {
  const firstDay = new Date(Math.max(start.getTime(), monthStart.getTime()));
  const lastDay = new Date(Math.min(end.getTime(), monthEnd.getTime()));
  const dates: string[] = [];
  for (const date = new Date(firstDay); date <= lastDay; date.setUTCDate(date.getUTCDate() + 1)) {
    if (date.getUTCDay() !== 0) dates.push(date.toISOString().slice(0, 10));
  }
  return dates;
}

export async function getPayrollReconciliationAssessment(monthValue: unknown) {
  const period = getMonthPeriod(monthValue);
  const payroll = await getMonthlyPayroll(period.month);
  const [monthClose, pendingLeaves, approvedLeaves, pendingOvertime, overtime, attendanceCount] = await Promise.all([
    prisma.attendanceMonthClose.findUnique({ where: { month: period.start } }),
    prisma.leaveRequest.findMany({
      where: {
        status: "PENDING",
        startDate: { lte: period.end },
        endDate: { gte: period.start }
      },
      select: { id: true, employeeId: true, startDate: true, endDate: true, updatedAt: true }
    }),
    prisma.leaveRequest.findMany({
      where: {
        status: "APPROVED",
        startDate: { lte: period.end },
        endDate: { gte: period.start }
      },
      select: { id: true, employeeId: true, startDate: true, endDate: true, totalDays: true, updatedAt: true }
    }),
    prisma.overtimeRequest.count({
      where: { status: "PENDING", overtimeDate: { gte: period.start, lte: period.end } }
    }),
    prisma.overtimeRequest.findMany({
      where: {
        status: { in: ["APPROVED", "PENDING"] },
        overtimeDate: { gte: period.start, lte: period.end }
      },
      select: { id: true, employeeId: true, overtimeDate: true, status: true, approvedMinutes: true, multiplier: true, updatedAt: true },
      orderBy: [{ employeeId: "asc" }, { overtimeDate: "asc" }, { id: "asc" }]
    }),
    prisma.attendanceRecord.count({
      where: { attendanceDate: { gte: period.start, lte: period.end } }
    })
  ]);
  const expectedLeaveDays = new Set(
    approvedLeaves.flatMap((leave) => workingLeaveDates(leave.startDate, leave.endDate, period.start, period.end)
      .map((date) => `${leave.employeeId}:${date}`))
  );
  const leaveAttendance = await prisma.attendanceRecord.findMany({
    where: {
      attendanceDate: { gte: period.start, lte: period.end },
      status: "ON_LEAVE"
    },
    select: { employeeId: true, attendanceDate: true }
  });
  const actualLeaveDays = new Set(
    leaveAttendance.map(({ employeeId, attendanceDate }) => `${employeeId}:${attendanceDate.toISOString().slice(0, 10)}`)
  );
  const missingLeaveDays = [...expectedLeaveDays].filter((key) => !actualLeaveDays.has(key)).length;
  const unmatchedLeaveDays = [...actualLeaveDays].filter((key) => !expectedLeaveDays.has(key)).length;
  const leaveDayCountErrors = approvedLeaves.filter((leave) => {
    const expectedDays = workingLeaveDates(leave.startDate, leave.endDate, leave.startDate, leave.endDate).length;
    return Math.abs(Number(leave.totalDays) - expectedDays) > 0.000001;
  }).length;
  const arithmeticErrors = payroll.rows.filter((row) => {
    if (row.monthlyBaseSalary === null || row.lopDeduction === null || row.overtimePay === null || row.netPay === null) return false;
    const expectedNet = Math.round((row.monthlyBaseSalary - row.lopDeduction + row.overtimePay) * 100);
    return expectedNet !== Math.round(row.netPay * 100);
  }).length;
  const checks: ReconciliationCheck[] = [
    {
      code: "attendance_closed",
      label: "Attendance month closed",
      passed: Boolean(monthClose),
      details: monthClose ? "Attendance is closed for this month." : "Close attendance before reconciling payroll."
    },
    {
      code: "attendance_snapshot",
      label: "Closed attendance record count",
      passed: Boolean(monthClose && monthClose.recordCount === attendanceCount),
      details: monthClose
        ? `${attendanceCount} current records; ${monthClose.recordCount} recorded at close.`
        : "No attendance close snapshot exists."
    },
    {
      code: "salary_complete",
      label: "Monthly salary configured",
      passed: payroll.payrollReady,
      details: payroll.totals.salaryMissing === 0
        ? "Every included employee has a monthly base salary."
        : `${payroll.totals.salaryMissing} included employee(s) need a monthly base salary.`
    },
    {
      code: "leave_resolved",
      label: "Leave requests reviewed",
      passed: pendingLeaves.length === 0,
      details: `${pendingLeaves.length} pending leave request(s) overlap the month.`
    },
    {
      code: "leave_attendance",
      label: "Approved leave matches attendance",
      passed: missingLeaveDays === 0 && unmatchedLeaveDays === 0,
      details: `${missingLeaveDays} approved leave day(s) lack ON_LEAVE attendance; ${unmatchedLeaveDays} ON_LEAVE day(s) have no approved request.`
    },
    {
      code: "leave_day_count",
      label: "Approved leave day totals",
      passed: leaveDayCountErrors === 0,
      details: `${leaveDayCountErrors} approved request(s) have a total that differs from their working-day range.`
    },
    {
      code: "overtime_resolved",
      label: "Overtime requests reviewed",
      passed: pendingOvertime === 0,
      details: `${pendingOvertime} pending overtime request(s) overlap the month.`
    },
    {
      code: "payroll_arithmetic",
      label: "Payroll totals balance",
      passed: arithmeticErrors === 0,
      details: `${arithmeticErrors} payroll row(s) do not satisfy base pay - LOP + approved overtime.`
    }
  ];
  const inputs = {
    month: period.month,
    close: monthClose ? { closedAt: monthClose.closedAt.toISOString(), recordCount: monthClose.recordCount } : null,
    attendanceCount,
    payroll: {
      policy: payroll.policy,
      rows: payroll.rows,
      totals: payroll.totals
    },
    pendingLeaves: pendingLeaves.map(({ id, employeeId, startDate, endDate, updatedAt }) => ({
      id, employeeId, startDate: startDate.toISOString(), endDate: endDate.toISOString(), updatedAt: updatedAt.toISOString()
    })),
    approvedLeaves: approvedLeaves.map(({ id, employeeId, startDate, endDate, totalDays, updatedAt }) => ({
      id, employeeId, startDate: startDate.toISOString(), endDate: endDate.toISOString(),
      totalDays: totalDays.toString(), updatedAt: updatedAt.toISOString()
    })),
    overtime: overtime.map(({ id, employeeId, overtimeDate, status, approvedMinutes, multiplier, updatedAt }) => ({
      id, employeeId, overtimeDate: overtimeDate.toISOString(), status, approvedMinutes,
      multiplier: multiplier.toString(), updatedAt: updatedAt.toISOString()
    })),
    leaveConsistency: { missingLeaveDays, unmatchedLeaveDays, leaveDayCountErrors }
  };
  const snapshotHash = createHash("sha256").update(JSON.stringify(inputs)).digest("hex");
  const stored = await prisma.payrollReconciliation.findUnique({ where: { month: period.start } });
  const status = !stored ? "NOT_RECONCILED"
    : stored.snapshotHash !== snapshotHash ? "STALE"
      : "RECONCILED";

  return {
    month: period.month,
    status,
    canReconcile: checks.every(({ passed }) => passed),
    checks,
    exceptions: checks.filter(({ passed }) => !passed),
    snapshotHash,
    stored: stored ? {
      reconciledAt: stored.reconciledAt,
      recordCount: stored.recordCount,
      reconciledById: stored.reconciledById
    } : null,
    payroll
  };
}

export async function reconcilePayrollMonth(monthValue: unknown, userId: string) {
  const assessment = await getPayrollReconciliationAssessment(monthValue);
  if (!assessment.canReconcile) {
    throw new HttpError(
      409,
      "PAYROLL_RECONCILIATION_BLOCKED",
      "Resolve every payroll reconciliation exception before completing reconciliation.",
      { checks: assessment.checks }
    );
  }
  const period = getMonthPeriod(assessment.month);
  const record = await prisma.payrollReconciliation.upsert({
    where: { month: period.start },
    update: {
      snapshotHash: assessment.snapshotHash,
      recordCount: assessment.payroll.rows.length,
      reconciledById: userId,
      reconciledAt: new Date()
    },
    create: {
      month: period.start,
      snapshotHash: assessment.snapshotHash,
      recordCount: assessment.payroll.rows.length,
      reconciledById: userId
    }
  });
  const verified = await getPayrollReconciliationAssessment(assessment.month);
  if (verified.status !== "RECONCILED" || !verified.canReconcile) {
    throw new HttpError(
      409,
      "PAYROLL_INPUTS_CHANGED_DURING_RECONCILIATION",
      "Payroll inputs changed while reconciliation was being completed. Review the current checks and retry."
    );
  }
  return {
    month: assessment.month,
    status: verified.status,
    reconciledAt: record.reconciledAt,
    recordCount: record.recordCount,
    checks: verified.checks
  };
}
