import { Router, type Request } from "express";
import { z } from "zod";
import { requireAuth } from "../../middleware/auth.middleware";
import { requirePermission } from "../../middleware/permission.middleware";
import { createReportExport, type ReportCell } from "../../services/report-exporter";
import {
  getAttendanceReport,
  getExitReport,
  getManpowerReport,
  getReportAnalytics,
  getShiftReport
} from "../../services/report-data";
import { parseBody } from "../../utils/validation";
import { getWorkforceIntelligence } from "../../services/workforce-intelligence";

const router = Router();
const reportTypeSchema = z.enum(["analytics", "attendance", "exits", "shifts", "manpower"]);
const formatSchema = z.enum(["xlsx", "pdf"]);

function monthQuery(request: Request): unknown {
  return typeof request.query.month === "string" ? request.query.month : undefined;
}

router.use(requireAuth);

router.get("/analytics", requirePermission("reports:read"), async (request, response) => {
  response.json({ data: await getReportAnalytics(monthQuery(request)) });
});

router.get("/attendance", requirePermission("reports:read"), async (request, response) => {
  response.json({ data: await getAttendanceReport(monthQuery(request)) });
});

router.get("/exits", requirePermission("reports:read"), async (request, response) => {
  response.json({ data: await getExitReport(request.query.from, request.query.to) });
});

router.get("/shifts", requirePermission("reports:read"), async (request, response) => {
  response.json({ data: await getShiftReport(monthQuery(request)) });
});

router.get("/manpower", requirePermission("reports:read"), async (_request, response) => {
  response.json({ data: await getManpowerReport() });
});

router.get("/workforce-intelligence", requirePermission("reports:read"), async (_request, response) => {
  response.json({ data: await getWorkforceIntelligence() });
});

router.get("/:reportType/export", requirePermission("reports:read"), async (request, response) => {
  const { reportType, format, month, from, to } = parseBody(z.object({
    reportType: reportTypeSchema,
    format: formatSchema,
    month: z.string().optional(),
    from: z.string().optional(),
    to: z.string().optional()
  }), { ...request.params, ...request.query });
  let title: string;
  let filename: string;
  let headers: string[];
  let rows: ReportCell[][];

  if (reportType === "attendance") {
    const report = await getAttendanceReport(month);
    title = `Monthly attendance report - ${report.month}`;
    filename = `attendance-${report.month}`;
    headers = ["Employee ID", "Employee", "Department", "Category", "Working days", "Present", "Absent", "Half day", "Late", "Leave", "Worked minutes", "Overtime minutes"];
    rows = report.employees.map((employee) => [
      employee.employeeCode, employee.fullName, employee.department, employee.employmentCategory,
      employee.workingDays, employee.totals.present, employee.totals.absent, employee.totals.halfDay,
      employee.totals.late, employee.totals.leave, employee.totals.workedMinutes, employee.totals.overtimeMinutes
    ]);
  } else if (reportType === "exits") {
    const report = await getExitReport(from, to);
    title = `Employee exit report - ${report.from} to ${report.to}`;
    filename = `employee-exits-${report.from}-to-${report.to}`;
    headers = ["Exit date", "Employee ID", "Employee", "Department", "Category", "Gender", "Reason", "Notes"];
    rows = report.exits.map((exit) => [
      exit.exitDate, exit.employee.employeeCode, exit.employee.fullName, exit.employee.department,
      exit.employee.employmentCategory, exit.employee.gender, exit.reason, exit.notes
    ]);
  } else if (reportType === "shifts") {
    const report = await getShiftReport(month);
    title = `Shift report - ${report.month}`;
    filename = `shift-report-${report.month}`;
    headers = ["Shift", "Code", "Employees", "Attendance records", "Late records", "Absent records", "Worked minutes", "Overtime minutes"];
    rows = report.shifts.map((shift) => [
      shift.shift, shift.code, shift.employeeCount, shift.records, shift.late, shift.absent,
      shift.workedMinutes, shift.overtimeMinutes
    ]);
  } else if (reportType === "manpower") {
    const report = await getManpowerReport();
    title = "Manpower allocation report";
    filename = "manpower-allocation";
    headers = ["Department", "Employee ID", "Employee", "Category", "Gender"];
    rows = report.employees.map((employee) => [
      employee.department, employee.employeeCode, employee.fullName, employee.employmentCategory, employee.gender
    ]);
  } else {
    const report = await getReportAnalytics(month);
    title = `Workforce analytics - ${report.month}`;
    filename = `workforce-analytics-${report.month}`;
    headers = ["Category", "Name", "Count"];
    rows = [
      ...report.departmentDistribution.map((item) => ["Department", item.department, item.total]),
      ...report.genderDistribution.map((item) => ["Gender", item.gender, item.count])
    ];
  }

  const exported = await createReportExport(format, title, headers, rows);
  response
    .setHeader("Content-Type", exported.contentType)
    .setHeader("Content-Disposition", `attachment; filename="${filename}.${exported.extension}"`)
    .setHeader("Access-Control-Expose-Headers", "Content-Disposition")
    .send(exported.buffer);
});

export default router;
