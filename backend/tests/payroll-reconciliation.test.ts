import assert from "node:assert/strict";
import { test } from "node:test";

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = "mysql://test:test@localhost:3306/test";
process.env.ACCESS_TOKEN_SECRET = "payroll-reconciliation-test-secret-long-enough";

const { workingLeaveDates } =
  require("../src/services/payroll-reconciliation") as typeof import("../src/services/payroll-reconciliation");

const monthStart = new Date("2026-12-01T00:00:00.000Z");
const monthEnd = new Date("2026-12-31T00:00:00.000Z");

test("reconciliation clips leave ranges to the selected month and excludes Sunday", () => {
  const dates = workingLeaveDates(
    new Date("2026-11-29T00:00:00.000Z"),
    new Date("2026-12-07T00:00:00.000Z"),
    monthStart,
    monthEnd
  );
  assert.deepEqual(dates, [
    "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04",
    "2026-12-05", "2026-12-07"
  ]);
});

test("reconciliation excludes leave dates that are entirely outside the payroll month", () => {
  assert.deepEqual(
    workingLeaveDates(
      new Date("2026-11-28T00:00:00.000Z"),
      new Date("2026-11-29T00:00:00.000Z"),
      monthStart,
      monthEnd
    ),
    []
  );
});
