import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/database";
import { requireAuth } from "../../middleware/auth.middleware";
import { requirePermission } from "../../middleware/permission.middleware";
import { HttpError } from "../../utils/http-error";
import { parseBody } from "../../utils/validation";
import { parseDateOnly } from "../../services/attendance-calculator";

const router = Router();
const statusSchema = z.enum(["PENDING", "APPROVED", "REJECTED", "CANCELLED"]);
const leaveTypeSchema = z.object({
  name: z.string().trim().min(2).max(80),
  code: z.string().trim().min(2).max(20).transform((value) => value.toUpperCase()),
  annualAllowance: z.coerce.number().min(0).max(365),
  carryForwardLimit: z.coerce.number().min(0).max(365).default(0),
  isPaid: z.boolean().default(true),
  isActive: z.boolean().default(true)
});

function asDecimal(value: unknown): number {
  if (typeof value === "number") return value;
  if (value && typeof value === "object" && "toString" in value) return Number(String((value as { toString(): string }).toString()));
  return Number(value);
}

function countWorkingDays(start: Date, end: Date): number {
  let count = 0;
  for (let date = new Date(start); date <= end; date.setUTCDate(date.getUTCDate() + 1)) {
    if (date.getUTCDay() !== 0) count++;
  }
  return count;
}

router.use(requireAuth);

router.get("/types", requirePermission("leave:read"), async (_request, response) => {
  response.json({ data: await prisma.leaveType.findMany({ orderBy: { name: "asc" } }) });
});

router.post("/types", requirePermission("leave:manage"), async (request, response) => {
  const body = parseBody(leaveTypeSchema, request.body);
  response.status(201).json({ data: await prisma.leaveType.create({ data: body }) });
});

router.patch("/types/:leaveTypeId", requirePermission("leave:manage"), async (request, response) => {
  const leaveTypeId = parseBody(z.string().min(1), request.params.leaveTypeId);
  const body = parseBody(leaveTypeSchema.partial(), request.body);
  const existing = await prisma.leaveType.findUnique({ where: { id: leaveTypeId } });
  if (!existing) throw new HttpError(404, "LEAVE_TYPE_NOT_FOUND", "The leave type was not found.");
  response.json({ data: await prisma.leaveType.update({ where: { id: leaveTypeId }, data: body }) });
});

router.get("/requests", requirePermission("leave:read"), async (request, response) => {
  const status = typeof request.query.status === "string" ? statusSchema.safeParse(request.query.status) : null;
  const employeeId = typeof request.query.employeeId === "string" ? request.query.employeeId : undefined;
  const where = {
    ...(status?.success ? { status: status.data } : {}),
    ...(employeeId ? { employeeId } : {})
  };
  const requests = await prisma.leaveRequest.findMany({
    where,
    include: { employee: { select: { id: true, employeeCode: true, fullName: true, department: true } }, leaveType: true },
    orderBy: [{ startDate: "desc" }, { createdAt: "desc" }],
    take: 200
  });
  response.json({ data: requests });
});

router.post("/requests", requirePermission("leave:manage"), async (request, response) => {
  const body = parseBody(z.object({
    employeeId: z.string().min(1),
    leaveTypeId: z.string().min(1),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).transform((value) => parseDateOnly(value)),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).transform((value) => parseDateOnly(value)),
    reason: z.string().trim().min(2).max(1000)
  }), request.body);
  if (body.endDate < body.startDate) throw new HttpError(400, "VALIDATION_ERROR", "The leave end date cannot precede the start date.");
  const [employee, leaveType] = await Promise.all([
    prisma.employee.findUnique({ where: { id: body.employeeId }, select: { id: true } }),
    prisma.leaveType.findUnique({ where: { id: body.leaveTypeId } })
  ]);
  if (!employee) throw new HttpError(404, "EMPLOYEE_NOT_FOUND", "The requested employee was not found.");
  if (!leaveType || !leaveType.isActive) throw new HttpError(400, "INVALID_LEAVE_TYPE", "The selected leave type is not available.");
  const overlap = await prisma.leaveRequest.findFirst({
    where: {
      employeeId: body.employeeId,
      status: { in: ["PENDING", "APPROVED"] },
      startDate: { lte: body.endDate },
      endDate: { gte: body.startDate }
    },
    select: { id: true }
  });
  if (overlap) throw new HttpError(409, "LEAVE_OVERLAP", "This employee already has a pending or approved leave in that date range.");
  const totalDays = countWorkingDays(body.startDate, body.endDate);
  const leaveRequest = await prisma.leaveRequest.create({
    data: {
      ...body,
      totalDays,
      requestedBy: response.locals.userId
    },
    include: { employee: true, leaveType: true }
  });
  response.status(201).json({ data: leaveRequest });
});

router.patch("/requests/:requestId/status", requirePermission("leave:manage"), async (request, response) => {
  const requestId = parseBody(z.string().min(1), request.params.requestId);
  const body = parseBody(z.object({
    status: z.enum(["APPROVED", "REJECTED", "CANCELLED"]),
    reviewNote: z.string().trim().max(1000).nullable().optional()
  }), request.body);
  const existing = await prisma.leaveRequest.findUnique({
    where: { id: requestId },
    include: { leaveType: true }
  });
  if (!existing) throw new HttpError(404, "LEAVE_REQUEST_NOT_FOUND", "The leave request was not found.");
  if (existing.status !== "PENDING") throw new HttpError(409, "LEAVE_REQUEST_FINALIZED", "Only pending leave requests can be reviewed.");

  const updated = await prisma.$transaction(async (transaction) => {
    if (body.status === "APPROVED") {
      const year = existing.startDate.getUTCFullYear();
      const balance = await transaction.leaveBalance.upsert({
        where: { employeeId_leaveTypeId_year: { employeeId: existing.employeeId, leaveTypeId: existing.leaveTypeId, year } },
        update: {},
        create: { employeeId: existing.employeeId, leaveTypeId: existing.leaveTypeId, year, opening: 0, credited: existing.leaveType.annualAllowance, used: 0, adjustment: 0 }
      });
      const used = asDecimal(balance.used);
      const available = asDecimal(balance.opening) + asDecimal(balance.credited) + asDecimal(balance.adjustment) - used;
      const requested = asDecimal(existing.totalDays);
      if (available + 0.000001 < requested) {
        throw new HttpError(400, "INSUFFICIENT_LEAVE_BALANCE", "The employee does not have enough leave balance.");
      }
      await transaction.leaveBalance.update({
        where: { id: balance.id },
        data: { used: used + requested }
      });
      for (let date = new Date(existing.startDate); date <= existing.endDate; date.setUTCDate(date.getUTCDate() + 1)) {
        if (date.getUTCDay() !== 0) {
          await transaction.attendanceRecord.upsert({
            where: { employeeId_attendanceDate: { employeeId: existing.employeeId, attendanceDate: new Date(date) } },
            update: { status: "ON_LEAVE", correctionReason: "Approved leave" },
            create: { employeeId: existing.employeeId, attendanceDate: new Date(date), status: "ON_LEAVE", correctionReason: "Approved leave" }
          });
        }
      }
    }
    const updated = await transaction.leaveRequest.update({
      where: { id: requestId },
      data: { status: body.status, approverId: response.locals.userId, reviewedAt: new Date(), reviewNote: body.reviewNote ?? null },
      include: { employee: true, leaveType: true }
    });
    if (body.status === "APPROVED" || body.status === "REJECTED") {
      await transaction.automationNotification.create({
        data: {
          type: `LEAVE_${body.status}`,
          severity: body.status === "APPROVED" ? "INFO" : "WARNING",
          title: `Leave request ${body.status.toLowerCase()}`,
          message: `Your ${existing.leaveType.name} request for ${existing.startDate.toISOString().slice(0, 10)} to ${existing.endDate.toISOString().slice(0, 10)} was ${body.status.toLowerCase()}.`,
          employeeId: existing.employeeId,
          dedupeKey: `leave-decision:${requestId}:${body.status}`
        }
      });
    }
    return updated;
  });
  response.json({ data: updated });
});

router.get("/balances", requirePermission("leave:read"), async (request, response) => {
  const year = typeof request.query.year === "string" ? Number(request.query.year) : new Date().getUTCFullYear();
  if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new HttpError(400, "VALIDATION_ERROR", "Invalid year.");
  const employeeId = typeof request.query.employeeId === "string" ? request.query.employeeId : undefined;
  const employees = await prisma.employee.findMany({
    where: employeeId ? { id: employeeId } : { employmentStatus: "ACTIVE" },
    select: { id: true, employeeCode: true, fullName: true, department: true }
  });
  const types = await prisma.leaveType.findMany({ where: { isActive: true }, orderBy: { name: "asc" } });
  const balances = await prisma.leaveBalance.findMany({
    where: { year, ...(employeeId ? { employeeId } : { employeeId: { in: employees.map((employee) => employee.id) } }) },
    include: { leaveType: true }
  });
  const balanceMap = new Map(balances.map((balance) => [`${balance.employeeId}:${balance.leaveTypeId}`, balance]));
  const data = employees.map((employee) => ({
    employee,
    year,
    balances: types.map((type) => {
      const balance = balanceMap.get(`${employee.id}:${type.id}`);
      const opening = balance ? asDecimal(balance.opening) : 0;
      const credited = balance ? asDecimal(balance.credited) : asDecimal(type.annualAllowance);
      const used = balance ? asDecimal(balance.used) : 0;
      const adjustment = balance ? asDecimal(balance.adjustment) : 0;
      return { leaveType: type, opening, credited, used, adjustment, available: opening + credited + adjustment - used };
    })
  }));
  response.json({ data });
});

router.post("/balances/:employeeId", requirePermission("leave:manage"), async (request, response) => {
  const employeeId = parseBody(z.string().min(1), request.params.employeeId);
  const body = parseBody(z.object({
    leaveTypeId: z.string().min(1),
    year: z.coerce.number().int().min(2000).max(2100),
    opening: z.coerce.number().min(0).max(365).default(0),
    credited: z.coerce.number().min(0).max(365).optional(),
    adjustment: z.coerce.number().min(-365).max(365).default(0)
  }), request.body);
  if (!(await prisma.employee.findUnique({ where: { id: employeeId }, select: { id: true } }))) {
    throw new HttpError(404, "EMPLOYEE_NOT_FOUND", "The requested employee was not found.");
  }
  const leaveType = await prisma.leaveType.findUnique({ where: { id: body.leaveTypeId } });
  if (!leaveType) throw new HttpError(404, "LEAVE_TYPE_NOT_FOUND", "The leave type was not found.");
  const balance = await prisma.leaveBalance.upsert({
    where: { employeeId_leaveTypeId_year: { employeeId, leaveTypeId: body.leaveTypeId, year: body.year } },
    update: { opening: body.opening, credited: body.credited ?? leaveType.annualAllowance, adjustment: body.adjustment },
    create: { employeeId, leaveTypeId: body.leaveTypeId, year: body.year, opening: body.opening, credited: body.credited ?? leaveType.annualAllowance, adjustment: body.adjustment }
  });
  response.json({ data: balance });
});

export default router;
