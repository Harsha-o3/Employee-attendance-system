import assert from "node:assert/strict";
import { test } from "node:test";
import { parseDateOnly, parseTimeMinutes, shiftMetrics } from "../src/services/attendance-calculator";
import { calculateDurationMinutes, calculateOvertime } from "../src/services/overtime-calculator";

test("attendance date parsing rejects impossible calendar dates", () => {
  assert.equal(parseDateOnly("2024-02-29").toISOString().slice(0, 10), "2024-02-29");
  assert.throws(() => parseDateOnly("2025-02-29"), /Invalid date/);
});

test("time parsing accepts HH:mm values and rejects invalid values", () => {
  assert.equal(parseTimeMinutes("09:30"), 570);
  assert.throws(() => parseTimeMinutes("24:10"));
});

test("shift metrics calculate break-adjusted work, grace-adjusted lateness and overtime", () => {
  const metrics = shiftMetrics({
    checkIn: new Date("2026-12-04T09:20:00.000Z"),
    checkOut: new Date("2026-12-04T18:15:00.000Z"),
    startTime: "09:00",
    endTime: "18:00",
    breakMinutes: 60,
    graceMinutes: 15
  });
  assert.equal(metrics.workedMinutes, 475);
  assert.equal(metrics.lateMinutes, 5);
  assert.equal(metrics.overtimeMinutes, 15);
});

test("overtime duration excludes breaks and applies a multiplier", () => {
  const start = new Date("2026-12-04T18:00:00.000Z");
  const end = new Date("2026-12-04T21:30:00.000Z");
  assert.equal(calculateDurationMinutes(start, end), 210);
  assert.deepEqual(calculateOvertime(start, end, 30, 1.5), {
    requestedMinutes: 180,
    approvedMinutes: 180,
    payableMinutes: 270
  });
});
