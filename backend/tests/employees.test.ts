import assert from "node:assert/strict";
import { test } from "node:test";
import { createEmployeeSchema, listQuerySchema, updateStatusSchema } from "../src/modules/employees/employees.validation";

test("employee directory accepts a department filter", () => {
  const parsed = listQuerySchema.safeParse({ departmentId: "department-123" });
  assert.equal(parsed.success, true);
  if (parsed.success) assert.equal(parsed.data.departmentId, "department-123");

  assert.equal(listQuerySchema.safeParse({ departmentId: "" }).success, false);
});

test("employee joining dates must be real ISO calendar dates", () => {
  const valid = createEmployeeSchema.safeParse({
    employeeCode: "E-100",
    fullName: "Example Employee",
    gender: "OTHER",
    employmentCategory: "ON_ROLE",
    dateOfJoining: "2024-02-29"
  });
  assert.equal(valid.success, true);

  const invalid = createEmployeeSchema.safeParse({
    employeeCode: "E-101",
    fullName: "Example Employee",
    gender: "OTHER",
    employmentCategory: "ON_ROLE",
    dateOfJoining: "2025-02-29"
  });
  assert.equal(invalid.success, false);
});

test("employee profiles accept the source education and work details", () => {
  const parsed = createEmployeeSchema.safeParse({
    employeeCode: "REC-001",
    fullName: "Example Employee",
    gender: "FEMALE",
    age: "23",
    qualification: "B.Tech - ECE",
    experience: "Fresher",
    passOutYear: "2025",
    location: "Nellore",
    designation: "GET",
    section: "Ingot",
    employmentCategory: "OFF_ROLE",
    dateOfJoining: "2026-05-02"
  });

  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(parsed.data.qualification, "B.Tech - ECE");
    assert.equal(parsed.data.employmentCategory, "OFF_ROLE");
  }
});

test("exit status requires an exit date and reason and rejects exit details for other states", () => {
  assert.equal(updateStatusSchema.safeParse({
    employmentStatus: "EXITED",
    exitDate: "2026-12-01",
    exitReason: "Contract completed"
  }).success, true);

  assert.equal(updateStatusSchema.safeParse({
    employmentStatus: "EXITED",
    exitDate: "2026-12-01"
  }).success, false);

  assert.equal(updateStatusSchema.safeParse({
    employmentStatus: "ACTIVE",
    exitDate: "2026-12-01"
  }).success, false);
});
