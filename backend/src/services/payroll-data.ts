import { prisma } from "../config/database";
import { HttpError } from "../utils/http-error";
import { getMonthPeriod } from "./report-data";
import { calculatePayrollRow } from "./payroll-calculator";

export async function getPayrollPolicy() {
  return prisma.payrollPolicy.upsert({
    where: { id: "default" },
    update: {},
    create: { id: "default" }
  });
}

export async function getMonthlyPayroll(monthValue: unknown, employeeId?: string) {
  const period = getMonthPeriod(monthValue);
  const monthDate = period.start;
  const monthClose = await prisma.attendanceMonthClose.findUnique({ where: { month: monthDate } });
  const [policy, employees] = await Promise.all([
    getPayrollPolicy(),
    prisma.employee.findMany({
      where: {
        ...(employeeId ? { id: employeeId } : {}),
        OR: [
          { employmentStatus: "ACTIVE" },
          { exitHistory: { some: { exitDate: { gte: period.start, lte: period.end } } } },
          { attendanceRecords: { some: { attendanceDate: { gte: period.start, lte: period.end } } } }
        ],
        AND: [{ OR: [{ dateOfJoining: null }, { dateOfJoining: { lte: period.end } }] }]
      },
      select: {
        id: true,
        employeeCode: true,
        fullName: true,
        monthlyBaseSalary: true,
        department: { select: { name: true } }
      },
      orderBy: [{ fullName: "asc" }, { employeeCode: "asc" }]
    })
  ]);
  const employeeIds = employees.map(({ id }) => id);
  const [attendance, overtime] = await Promise.all([
    prisma.attendanceRecord.findMany({
      where: {
        employeeId: { in: employeeIds },
        attendanceDate: { gte: period.start, lte: period.end }
      },
      orderBy: [{ employeeId: "asc" }, { attendanceDate: "asc" }]
    }),
    prisma.overtimeRequest.findMany({
      where: {
        employeeId: { in: employeeIds },
        overtimeDate: { gte: period.start, lte: period.end },
        status: "APPROVED"
      },
      select: { employeeId: true, approvedMinutes: true, multiplier: true }
    })
  ]);
  const attendanceByEmployee = new Map<string, typeof attendance>();
  for (const record of attendance) {
    const records = attendanceByEmployee.get(record.employeeId) ?? [];
    records.push(record);
    attendanceByEmployee.set(record.employeeId, records);
  }
  const overtimeByEmployee = new Map<string, typeof overtime>();
  for (const record of overtime) {
    const records = overtimeByEmployee.get(record.employeeId) ?? [];
    records.push(record);
    overtimeByEmployee.set(record.employeeId, records);
  }
  const daysInMonth = period.end.getUTCDate();
  const rows = employees.map((employee) => ({
    employeeId: employee.id,
    employeeCode: employee.employeeCode,
    fullName: employee.fullName,
    department: employee.department?.name ?? "Unassigned",
    ...calculatePayrollRow({
      monthlyBaseSalary: employee.monthlyBaseSalary === null ? null : Number(employee.monthlyBaseSalary),
      daysInMonth,
      attendance: (attendanceByEmployee.get(employee.id) ?? []).map(({ status, workedMinutes, overtimeMinutes, lateMinutes }) => ({
        status,
        workedMinutes,
        overtimeMinutes,
        lateMinutes
      })),
      overtime: (overtimeByEmployee.get(employee.id) ?? []).map(({ approvedMinutes, multiplier }) => ({
        approvedMinutes,
        multiplier: Number(multiplier)
      })),
      policy
    })
  }));
  const totals = rows.reduce((result, row) => {
    result.headcount++;
    if (!row.salaryConfigured) result.salaryMissing++;
    result.absentDays += row.absentDays;
    result.halfDays += row.halfDays;
    result.lateRecords += row.lateRecords;
    result.lopDays += row.lopDays;
    result.approvedOvertimeMinutes += row.overtimeMinutes;
    result.payableOvertimeHours += row.payableOvertimeHours;
    if (row.monthlyBaseSalary !== null) result.monthlyBaseSalary += row.monthlyBaseSalary;
    if (row.lopDeduction !== null) result.lopDeduction += row.lopDeduction;
    if (row.overtimePay !== null) result.overtimePay += row.overtimePay;
    if (row.netPay !== null) result.netPay += row.netPay;
    return result;
  }, {
    headcount: 0, salaryMissing: 0, absentDays: 0, halfDays: 0, lateRecords: 0,
    lopDays: 0, approvedOvertimeMinutes: 0, payableOvertimeHours: 0,
    monthlyBaseSalary: 0, lopDeduction: 0, overtimePay: 0, netPay: 0
  });

  return {
    month: period.month,
    approvalStatus: monthClose ? "APPROVED" : "PENDING_ATTENDANCE_CLOSE",
    approvedAt: monthClose?.closedAt ?? null,
    daysInMonth,
    payrollReady: Boolean(monthClose) && totals.salaryMissing === 0,
    policy: {
      countHalfDayAsLop: policy.countHalfDayAsLop,
      countLateAsLop: policy.countLateAsLop,
      lateDeductionDays: policy.lateDeductionDays,
      standardWorkdayHours: policy.standardWorkdayHours,
      divisor: "ACTUAL_CALENDAR_DAYS"
    },
    totals: {
      ...totals,
      lopDays: Number(totals.lopDays.toFixed(2)),
      payableOvertimeHours: Number(totals.payableOvertimeHours.toFixed(2)),
      monthlyBaseSalary: Number(totals.monthlyBaseSalary.toFixed(2)),
      lopDeduction: Number(totals.lopDeduction.toFixed(2)),
      overtimePay: Number(totals.overtimePay.toFixed(2)),
      netPay: Number(totals.netPay.toFixed(2))
    },
    rows
  };
}

export async function getApprovedAttendanceRecords(monthValue: unknown) {
  const period = getMonthPeriod(monthValue);
  const close = await prisma.attendanceMonthClose.findUnique({ where: { month: period.start } });
  if (!close) {
    throw new HttpError(409, "ATTENDANCE_NOT_APPROVED", "Close the attendance month before exporting approved payroll attendance.");
  }
  const records = await prisma.attendanceRecord.findMany({
    where: { attendanceDate: { gte: period.start, lte: period.end } },
    include: { employee: { select: { employeeCode: true, fullName: true, department: { select: { name: true } } } } },
    orderBy: [{ employee: { fullName: "asc" } }, { attendanceDate: "asc" }]
  });
  return { month: period.month, approvedAt: close.closedAt, records };
}
