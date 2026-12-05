import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/database";
import { requireAuth } from "../../middleware/auth.middleware";
import { requirePermission } from "../../middleware/permission.middleware";
import { createReportExport } from "../../services/report-exporter";
import { getApprovedAttendanceRecords, getMonthlyPayroll, getPayrollPolicy } from "../../services/payroll-data";
import { getPayrollReconciliationAssessment, reconcilePayrollMonth } from "../../services/payroll-reconciliation";
import { HttpError } from "../../utils/http-error";
import { parseBody } from "../../utils/validation";

const router = Router();
router.use(requireAuth);

router.get("/policy", requirePermission("payroll:read"), async (_request, response) => {
  response.json({ data: await getPayrollPolicy() });
});

router.patch("/policy", requirePermission("payroll:manage"), async (request, response) => {
  const body = parseBody(z.object({
    countHalfDayAsLop: z.boolean().optional(),
    countLateAsLop: z.boolean().optional(),
    lateDeductionDays: z.number().finite().min(0).max(5).optional(),
    standardWorkdayHours: z.number().finite().min(1).max(24).optional()
  }).refine((value) => Object.keys(value).length > 0, "Provide at least one policy field."), request.body);
  response.json({
    data: await prisma.payrollPolicy.upsert({
      where: { id: "default" },
      update: body,
      create: { id: "default", ...body }
    })
  });
});

router.get("/monthly", requirePermission("payroll:read"), async (request, response) => {
  const month = typeof request.query.month === "string" ? request.query.month : undefined;
  const reconciliation = await getPayrollReconciliationAssessment(month);
  response.json({ data: { ...reconciliation.payroll, reconciliation: {
    status: reconciliation.status,
    canReconcile: reconciliation.canReconcile,
    checks: reconciliation.checks,
    exceptions: reconciliation.exceptions
  } } });
});

router.get("/reconciliation", requirePermission("payroll:read"), async (request, response) => {
  const month = typeof request.query.month === "string" ? request.query.month : undefined;
  const assessment = await getPayrollReconciliationAssessment(month);
  response.json({
    data: {
      month: assessment.month,
      status: assessment.status,
      canReconcile: assessment.canReconcile,
      checks: assessment.checks,
      exceptions: assessment.exceptions,
      stored: assessment.stored
    }
  });
});

router.post("/reconciliation", requirePermission("payroll:reconcile"), async (request, response) => {
  const body = parseBody(z.object({ month: z.string().regex(/^\d{4}-\d{2}$/) }), request.body);
  response.json({ data: await reconcilePayrollMonth(body.month, response.locals.userId) });
});

router.patch("/employees/:employeeId/salary", requirePermission("payroll:manage"), async (request, response) => {
  const employeeId = parseBody(z.string().min(1), request.params.employeeId);
  const body = parseBody(z.object({
    monthlyBaseSalary: z.number().finite().min(0).max(9999999999.99)
  }), request.body);
  const employee = await prisma.employee.findUnique({ where: { id: employeeId }, select: { id: true } });
  if (!employee) throw new HttpError(404, "EMPLOYEE_NOT_FOUND", "The requested employee was not found.");
  const updated = await prisma.employee.update({
    where: { id: employeeId },
    data: { monthlyBaseSalary: body.monthlyBaseSalary },
    select: { id: true, employeeCode: true, fullName: true, monthlyBaseSalary: true }
  });
  response.json({ data: { ...updated, monthlyBaseSalary: Number(updated.monthlyBaseSalary) } });
});

router.get("/attendance/export", requirePermission("payroll:read"), async (request, response) => {
  const month = typeof request.query.month === "string" ? request.query.month : undefined;
  const report = await getApprovedAttendanceRecords(month);
  const exported = await createReportExport(
    "xlsx",
    `Approved attendance - ${report.month}`,
    ["Employee ID", "Employee", "Department", "Date", "Status", "Check-in", "Check-out", "Worked minutes", "Late minutes", "Overtime minutes"],
    report.records.map((record) => [
      record.employee.employeeCode,
      record.employee.fullName,
      record.employee.department?.name ?? "Unassigned",
      record.attendanceDate.toISOString().slice(0, 10),
      record.status,
      record.checkIn?.toISOString() ?? "",
      record.checkOut?.toISOString() ?? "",
      record.workedMinutes,
      record.lateMinutes,
      record.overtimeMinutes
    ])
  );
  response
    .setHeader("Content-Type", exported.contentType)
    .setHeader("Content-Disposition", `attachment; filename="approved-attendance-${report.month}.xlsx"`)
    .setHeader("Access-Control-Expose-Headers", "Content-Disposition")
    .send(exported.buffer);
});

router.get("/monthly/export", requirePermission("payroll:read"), async (request, response) => {
  const month = typeof request.query.month === "string" ? request.query.month : undefined;
  const reconciliation = await getPayrollReconciliationAssessment(month);
  const report = reconciliation.payroll;
  if (report.approvalStatus !== "APPROVED") {
    throw new HttpError(409, "ATTENDANCE_NOT_APPROVED", "Close the attendance month before exporting payroll.");
  }
  if (!report.payrollReady) {
    throw new HttpError(409, "PAYROLL_DATA_INCOMPLETE", `${report.totals.salaryMissing} employee(s) need a monthly base salary.`);
  }
  if (reconciliation.status !== "RECONCILED" || !reconciliation.canReconcile) {
    throw new HttpError(
      409,
      "PAYROLL_NOT_RECONCILED",
      "Complete a current payroll reconciliation before exporting.",
      { status: reconciliation.status, checks: reconciliation.checks }
    );
  }
  const exported = await createReportExport(
    "xlsx",
    `Payroll-ready summary - ${report.month}`,
    [
      "Employee ID", "Employee", "Department", "Monthly base salary", "Present days", "Absent days",
      "Half days", "Late records", "LOP days", "LOP deduction", "Approved overtime minutes",
      "Payable overtime hours", "Overtime pay", "Estimated net pay"
    ],
    report.rows.map((row) => [
      row.employeeCode, row.fullName, row.department, row.monthlyBaseSalary, row.presentDays,
      row.absentDays, row.halfDays, row.lateRecords, row.lopDays, row.lopDeduction,
      row.overtimeMinutes, row.payableOvertimeHours, row.overtimePay, row.netPay
    ])
  );
  response
    .setHeader("Content-Type", exported.contentType)
    .setHeader("Content-Disposition", `attachment; filename="payroll-summary-${report.month}.xlsx"`)
    .setHeader("Access-Control-Expose-Headers", "Content-Disposition")
    .send(exported.buffer);
});

export default router;
