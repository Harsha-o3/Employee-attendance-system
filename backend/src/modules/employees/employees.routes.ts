import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import type { Prisma } from "../../generated/prisma/client";
import { prisma } from "../../config/database";
import { requireAuth } from "../../middleware/auth.middleware";
import { requirePermission } from "../../middleware/permission.middleware";
import { HttpError } from "../../utils/http-error";
import { parseBody } from "../../utils/validation";
import { getMonthPeriod } from "../../services/report-data";
import {
  createEmployeeSchema,
  exitHistoryQuerySchema,
  listQuerySchema,
  updateEmployeeSchema,
  updateStatusSchema
} from "./employees.validation";

const router = Router();
const employeeWithDepartment = {
  department: { select: { id: true, name: true } }
} as const;
const employeeProfileInclude = {
  ...employeeWithDepartment,
  exitHistory: { orderBy: [{ exitDate: "desc" }, { recordedAt: "desc" }] }
} satisfies Prisma.EmployeeInclude;
const publicQrLookupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "Too many QR lookups. Try again later." } }
});

async function ensureDepartmentExists(departmentId: string | null | undefined): Promise<void> {
  if (!departmentId) return;
  const department = await prisma.department.findUnique({
    where: { id: departmentId },
    select: { id: true }
  });
  if (!department) {
    throw new HttpError(400, "UNKNOWN_DEPARTMENT", "The selected department does not exist.");
  }
}

router.get("/qr-public", publicQrLookupLimiter, async (request, response) => {
  response.setHeader("Cache-Control", "no-store");
  const employeeCode = parseBody(z.string().trim().min(1).max(64), request.query.code);
  const employee = await prisma.employee.findUnique({
    where: { employeeCode },
    select: {
      employeeCode: true,
      fullName: true,
      department: { select: { name: true } }
    }
  });
  if (!employee) throw new HttpError(404, "EMPLOYEE_NOT_FOUND", "No employee matches this QR code.");
  response.json({ data: employee });
});

router.use(requireAuth);

router.get("/departments", requirePermission("employees:read"), async (_request, response) => {
  const departments = await prisma.department.findMany({
    select: { id: true, name: true },
    orderBy: { name: "asc" }
  });
  response.json({ data: departments });
});

router.get("/exit-history", requirePermission("employees:read"), async (request, response) => {
  const query = parseBody(exitHistoryQuerySchema, request.query);
  const where = query.search
    ? {
        employee: {
          is: {
            OR: [
              { employeeCode: { contains: query.search } },
              { fullName: { contains: query.search } },
              { email: { contains: query.search } },
              { qualification: { contains: query.search } },
              { location: { contains: query.search } },
              { designation: { contains: query.search } }
            ]
          }
        }
      }
    : {};
  const [total, events] = await prisma.$transaction([
    prisma.employeeExit.count({ where }),
    prisma.employeeExit.findMany({
      where,
      include: { employee: { include: employeeWithDepartment } },
      orderBy: [{ exitDate: "desc" }, { recordedAt: "desc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize
    })
  ]);
  response.json({
    data: {
      items: events,
      meta: { page: query.page, pageSize: query.pageSize, total }
    }
  });
});

router.get("/", requirePermission("employees:read"), async (request, response) => {
  const query = parseBody(listQuerySchema, request.query);
  const where = {
    ...(query.category ? { employmentCategory: query.category } : {}),
    ...(query.status ? { employmentStatus: query.status } : {}),
    ...(query.gender ? { gender: query.gender } : {}),
    ...(query.departmentId ? { departmentId: query.departmentId } : {}),
    ...(query.search
      ? {
          OR: [
            { employeeCode: { contains: query.search } },
            { fullName: { contains: query.search } },
            { email: { contains: query.search } }
          ]
        }
      : {})
  };
  const [total, employees] = await prisma.$transaction([
    prisma.employee.count({ where }),
    prisma.employee.findMany({
      where,
      include: employeeWithDepartment,
      orderBy: [{ fullName: "asc" }, { employeeCode: "asc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize
    })
  ]);
  response.json({
    data: {
      items: employees,
      meta: { page: query.page, pageSize: query.pageSize, total }
    }
  });
});

router.get("/qr-lookup", requirePermission("employees:qr:read"), async (request, response) => {
  const employeeCode = parseBody(z.string().trim().min(1).max(64), request.query.code);
  const employee = await prisma.employee.findUnique({
    where: { employeeCode },
    select: {
      id: true,
      employeeCode: true,
      fullName: true,
      employmentCategory: true,
      employmentStatus: true,
      department: { select: { name: true } }
    }
  });
  if (!employee) throw new HttpError(404, "EMPLOYEE_NOT_FOUND", "No employee matches this QR code.");
  response.json({ data: employee });
});

router.get("/qr-attendance", requirePermission("attendance:read"), async (request, response) => {
  const query = parseBody(z.object({
    code: z.string().trim().min(1).max(64),
    month: z.string().regex(/^\d{4}-\d{2}$/)
  }), request.query);
  const period = getMonthPeriod(query.month);
  const employee = await prisma.employee.findUnique({
    where: { employeeCode: query.code },
    select: { id: true, employeeCode: true, fullName: true }
  });
  if (!employee) throw new HttpError(404, "EMPLOYEE_NOT_FOUND", "No employee matches this QR code.");

  const records = await prisma.attendanceRecord.findMany({
    where: {
      employeeId: employee.id,
      attendanceDate: { gte: period.start, lte: period.end }
    },
    include: {
      shift: { select: { name: true, code: true, startTime: true, endTime: true } }
    },
    orderBy: { attendanceDate: "asc" }
  });
  const totals = {
    present: 0,
    absent: 0,
    halfDay: 0,
    late: 0,
    leave: 0,
    holiday: 0,
    weekOff: 0,
    workedMinutes: 0,
    overtimeMinutes: 0
  };
  for (const record of records) {
    totals.workedMinutes += record.workedMinutes;
    totals.overtimeMinutes += record.overtimeMinutes;
    if (record.status === "PRESENT") totals.present++;
    if (record.status === "ABSENT") totals.absent++;
    if (record.status === "HALF_DAY") totals.halfDay++;
    if (record.status === "LATE") totals.late++;
    if (record.status === "ON_LEAVE") totals.leave++;
    if (record.status === "HOLIDAY") totals.holiday++;
    if (record.status === "WEEK_OFF") totals.weekOff++;
  }
  response.json({ data: { employee, month: period.month, totals, records } });
});

router.post("/", requirePermission("employees:manage"), async (request, response) => {
  const body = parseBody(createEmployeeSchema, request.body);
  await ensureDepartmentExists(body.departmentId);
  const employee = await prisma.employee.create({
    data: {
      ...body,
      employmentStatus: "ACTIVE"
    },
    include: employeeWithDepartment
  });
  response.status(201).json({ data: employee });
});

router.get("/:employeeId", requirePermission("employees:read"), async (request, response) => {
  const employeeId = parseBody(z.string().min(1), request.params.employeeId);
  const employee = await prisma.employee.findUnique({
    where: { id: employeeId },
    include: employeeProfileInclude
  });
  if (!employee) {
    throw new HttpError(404, "EMPLOYEE_NOT_FOUND", "The requested employee was not found.");
  }
  response.json({ data: employee });
});

router.patch("/:employeeId/status", requirePermission("employees:manage"), async (request, response) => {
  const employeeId = parseBody(z.string().min(1), request.params.employeeId);
  const body = parseBody(updateStatusSchema, request.body);
  const existing = await prisma.employee.findUnique({
    where: { id: employeeId },
    select: { id: true, employmentStatus: true }
  });
  if (!existing) {
    throw new HttpError(404, "EMPLOYEE_NOT_FOUND", "The requested employee was not found.");
  }

  const employee = await prisma.$transaction(async (transaction) => {
    await transaction.employee.update({
      where: { id: employeeId },
      data: {
        employmentStatus: body.employmentStatus,
        joiningStatus: body.employmentStatus === "EXITED" ? "JOINED_AND_LEFT" : "JOINED",
        dateOfLeaving: body.employmentStatus === "EXITED" ? body.exitDate : null
      }
    });

    if (body.employmentStatus === "EXITED") {
      if (!body.exitDate || !body.exitReason) {
        throw new HttpError(400, "VALIDATION_ERROR", "An exit date and reason are required.");
      }
      const exitData = {
        exitDate: body.exitDate,
        reason: body.exitReason,
        notes: body.exitNotes || null
      };
      if (existing.employmentStatus === "EXITED") {
        const latestExit = await transaction.employeeExit.findFirst({
          where: { employeeId },
          orderBy: [{ exitDate: "desc" }, { recordedAt: "desc" }]
        });
        if (latestExit) {
          await transaction.employeeExit.update({ where: { id: latestExit.id }, data: exitData });
        } else {
          await transaction.employeeExit.create({ data: { employeeId, ...exitData } });
        }
      } else {
        await transaction.employeeExit.create({ data: { employeeId, ...exitData } });
      }
    }

    return transaction.employee.findUniqueOrThrow({
      where: { id: employeeId },
      include: employeeProfileInclude
    });
  });
  response.json({ data: employee });
});

router.patch("/:employeeId", requirePermission("employees:manage"), async (request, response) => {
  const employeeId = parseBody(z.string().min(1), request.params.employeeId);
  const body = parseBody(updateEmployeeSchema, request.body);
  await ensureDepartmentExists(body.departmentId);
  const existing = await prisma.employee.findUnique({ where: { id: employeeId }, select: { id: true } });
  if (!existing) {
    throw new HttpError(404, "EMPLOYEE_NOT_FOUND", "The requested employee was not found.");
  }
  const employee = await prisma.employee.update({
    where: { id: employeeId },
    data: body,
    include: employeeProfileInclude
  });
  response.json({ data: employee });
});

export default router;
