import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateWorkforceIntelligence } from "../src/services/workforce-intelligence";

const months = ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06"];

test("workforce intelligence forecasts bounded rates and flags only strong department outliers", () => {
  const records = [];
  for (const month of months) {
    for (let day = 0; day < 10; day++) {
      records.push({
        employeeId: day === 0 ? "outlier" : `employee-${day}`,
        month,
        status: day === 0 && month === "2026-06" && day < 8 ? "ABSENT" as const : "PRESENT" as const
      });
    }
  }
  records.push(
    ...Array.from({ length: 7 }, (_value, index) => ({
      employeeId: "outlier",
      month: "2026-06",
      status: index < 7 ? "ABSENT" as const : "PRESENT" as const
    }))
  );
  const employees = Array.from({ length: 10 }, (_value, index) => ({
    id: index === 0 ? "outlier" : `employee-${index}`,
    employeeCode: `E-${index}`,
    fullName: `Employee ${index}`,
    departmentId: "dept-1",
    department: "Operations"
  }));
  const result = calculateWorkforceIntelligence({ months, records, employees });

  assert.equal(result.monthlyForecast.nextMonth, "2026-07");
  assert.ok(result.monthlyForecast.attendanceRate !== null);
  assert.ok(result.monthlyForecast.attendanceRate >= 0 && result.monthlyForecast.attendanceRate <= 100);
  assert.equal(result.departmentAnalysis[0].headcount, 10);
  assert.equal(result.attendanceAnomalies.length, 1);
  assert.equal(result.attendanceAnomalies[0].employeeId, "outlier");
});

test("workforce intelligence represents absent history as insufficient data, not zero absenteeism", () => {
  const result = calculateWorkforceIntelligence({
    months,
    records: [],
    employees: [{
      id: "new-hire",
      employeeCode: "N-1",
      fullName: "New Hire",
      departmentId: null,
      department: "Unassigned"
    }]
  });
  assert.equal(result.monthlyForecast.attendanceRate, null);
  assert.equal(result.monthlyForecast.confidence, "LOW");
  assert.equal(result.departmentAnalysis[0].absenteeismRate, null);
  assert.equal(result.departmentAnalysis[0].shortageRisk, "INSUFFICIENT_DATA");
  assert.equal(result.attendanceAnomalies.length, 0);
});
