export type PayrollAttendance = {
  status: "PRESENT" | "ABSENT" | "HALF_DAY" | "LATE" | "ON_LEAVE" | "HOLIDAY" | "WEEK_OFF";
  workedMinutes: number;
  overtimeMinutes: number;
  lateMinutes: number;
};

export type PayrollOvertime = {
  approvedMinutes: number;
  multiplier: number;
};

export type PayrollCalculationPolicy = {
  countHalfDayAsLop: boolean;
  countLateAsLop: boolean;
  lateDeductionDays: number;
  standardWorkdayHours: number;
};

function money(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calculatePayrollRow(input: {
  monthlyBaseSalary: number | null;
  daysInMonth: number;
  attendance: PayrollAttendance[];
  overtime: PayrollOvertime[];
  policy: PayrollCalculationPolicy;
}) {
  const { monthlyBaseSalary, daysInMonth, attendance, overtime, policy } = input;
  if (!Number.isInteger(daysInMonth) || daysInMonth < 28 || daysInMonth > 31) {
    throw new Error("daysInMonth must be a valid calendar month length.");
  }
  if (!Number.isFinite(policy.lateDeductionDays) || policy.lateDeductionDays < 0 ||
      !Number.isFinite(policy.standardWorkdayHours) || policy.standardWorkdayHours <= 0) {
    throw new Error("Payroll policy values are invalid.");
  }

  const counts = attendance.reduce((result, record) => {
    result.workedMinutes += record.workedMinutes;
    result.recordedOvertimeMinutes += record.overtimeMinutes;
    if (record.status === "PRESENT") result.presentDays++;
    if (record.status === "ABSENT") {
      result.absentDays++;
      result.lossOfPayDays += 1;
    }
    if (record.status === "HALF_DAY") {
      result.halfDays++;
      if (policy.countHalfDayAsLop) result.lossOfPayDays += 0.5;
    }
    if (record.status === "LATE" || record.lateMinutes > 0) {
      result.lateRecords++;
      if (policy.countLateAsLop) result.lossOfPayDays += policy.lateDeductionDays;
    }
    if (record.status === "ON_LEAVE") result.paidLeaveDays++;
    if (record.status === "HOLIDAY") result.holidays++;
    if (record.status === "WEEK_OFF") result.weekOffs++;
    return result;
  }, {
    presentDays: 0,
    absentDays: 0,
    halfDays: 0,
    lateRecords: 0,
    paidLeaveDays: 0,
    holidays: 0,
    weekOffs: 0,
    workedMinutes: 0,
    recordedOvertimeMinutes: 0,
    lossOfPayDays: 0
  });

  const overtimeMinutes = overtime.reduce((sum, item) => sum + item.approvedMinutes, 0);
  const payableOvertimeHours = overtime.reduce(
    (sum, item) => sum + (item.approvedMinutes / 60) * item.multiplier,
    0
  );
  const lopDays = Math.min(daysInMonth, counts.lossOfPayDays);
  if (monthlyBaseSalary === null) {
    return {
      ...counts,
      lopDays: money(lopDays),
      overtimeMinutes,
      payableOvertimeHours: money(payableOvertimeHours),
      monthlyBaseSalary: null,
      lopDeduction: null,
      overtimePay: null,
      netPay: null,
      salaryConfigured: false
    };
  }
  if (!Number.isFinite(monthlyBaseSalary) || monthlyBaseSalary < 0) {
    throw new Error("Monthly base salary must be a finite non-negative amount.");
  }

  const dailyRate = monthlyBaseSalary / daysInMonth;
  const hourlyRate = dailyRate / policy.standardWorkdayHours;
  const lopDeduction = money(Math.min(monthlyBaseSalary, dailyRate * lopDays));
  const overtimePay = money(hourlyRate * payableOvertimeHours);
  return {
    ...counts,
    lopDays: money(lopDays),
    overtimeMinutes,
    payableOvertimeHours: money(payableOvertimeHours),
    monthlyBaseSalary: money(monthlyBaseSalary),
    lopDeduction,
    overtimePay,
    netPay: money(Math.max(0, monthlyBaseSalary - lopDeduction) + overtimePay),
    salaryConfigured: true
  };
}
