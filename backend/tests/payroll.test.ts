import assert from "node:assert/strict";
import { test } from "node:test";
import { calculatePayrollRow, type PayrollCalculationPolicy } from "../src/services/payroll-calculator";

const policy: PayrollCalculationPolicy = {
  countHalfDayAsLop: true,
  countLateAsLop: true,
  lateDeductionDays: 0.25,
  standardWorkdayHours: 8
};

test("payroll uses actual leap-year calendar days and includes half-day and configured late LOP", () => {
  const result = calculatePayrollRow({
    monthlyBaseSalary: 29000,
    daysInMonth: 29,
    attendance: [
      { status: "HALF_DAY", workedMinutes: 240, overtimeMinutes: 0, lateMinutes: 0 },
      { status: "LATE", workedMinutes: 480, overtimeMinutes: 0, lateMinutes: 10 }
    ],
    overtime: [],
    policy
  });

  assert.equal(result.lopDays, 0.75);
  assert.equal(result.lopDeduction, 750);
  assert.equal(result.netPay, 28250);
});

test("approved overtime multipliers produce weighted payable hours and hourly pay", () => {
  const result = calculatePayrollRow({
    monthlyBaseSalary: 31000,
    daysInMonth: 31,
    attendance: [],
    overtime: [
      { approvedMinutes: 120, multiplier: 1 },
      { approvedMinutes: 60, multiplier: 1.5 }
    ],
    policy
  });

  assert.equal(result.overtimeMinutes, 180);
  assert.equal(result.payableOvertimeHours, 3.5);
  assert.equal(result.overtimePay, 437.5);
  assert.equal(result.netPay, 31437.5);
});

test("LOP is capped at calendar days and monetary totals stay unavailable without salary", () => {
  const absent = Array.from({ length: 31 }, () => ({
    status: "ABSENT" as const,
    workedMinutes: 0,
    overtimeMinutes: 0,
    lateMinutes: 0
  }));
  const capped = calculatePayrollRow({
    monthlyBaseSalary: 31000,
    daysInMonth: 31,
    attendance: absent,
    overtime: [],
    policy
  });
  assert.equal(capped.lopDays, 31);
  assert.equal(capped.lopDeduction, 31000);
  assert.equal(capped.netPay, 0);

  const missingSalary = calculatePayrollRow({
    monthlyBaseSalary: null,
    daysInMonth: 31,
    attendance: [],
    overtime: [{ approvedMinutes: 60, multiplier: 1.5 }],
    policy
  });
  assert.equal(missingSalary.salaryConfigured, false);
  assert.equal(missingSalary.overtimePay, null);
  assert.equal(missingSalary.netPay, null);
});
