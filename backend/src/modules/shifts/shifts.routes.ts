import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/database";
import { requireAuth } from "../../middleware/auth.middleware";
import { requirePermission } from "../../middleware/permission.middleware";
import { HttpError } from "../../utils/http-error";
import { parseBody } from "../../utils/validation";
import { parseDateOnly } from "../../services/attendance-calculator";

const router = Router();
const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:mm time.");

const shiftSchema = z.object({
  name: z.string().trim().min(2).max(80),
  code: z.string().trim().min(2).max(20).transform((value) => value.toUpperCase()),
  startTime: timeSchema,
  endTime: timeSchema,
  breakMinutes: z.coerce.number().int().min(0).max(480).default(0),
  graceMinutes: z.coerce.number().int().min(0).max(120).default(0),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default("#2563eb")
});

const assignmentSchema = z.object({
  employeeId: z.string().min(1),
  shiftId: z.string().min(1),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).transform((value) => parseDateOnly(value)),
  effectiveTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().transform((value) => value ? parseDateOnly(value) : null),
  reason: z.string().trim().min(2).max(255).default("Scheduled shift assignment")
});

router.use(requireAuth);

router.get("/", requirePermission("shifts:read"), async (_request, response) => {
  response.json({ data: await prisma.shift.findMany({ orderBy: { name: "asc" } }) });
});

router.post("/", requirePermission("shifts:manage"), async (request, response) => {
  const body = parseBody(shiftSchema, request.body);
  response.status(201).json({ data: await prisma.shift.create({ data: body }) });
});

router.patch("/:shiftId", requirePermission("shifts:manage"), async (request, response) => {
  const shiftId = parseBody(z.string().min(1), request.params.shiftId);
  const body = parseBody(shiftSchema.partial(), request.body);
  if (!(await prisma.shift.findUnique({ where: { id: shiftId } }))) {
    throw new HttpError(404, "SHIFT_NOT_FOUND", "The requested shift was not found.");
  }
  response.json({ data: await prisma.shift.update({ where: { id: shiftId }, data: body }) });
});

router.get("/assignments", requirePermission("shifts:read"), async (request, response) => {
  const dateValue = typeof request.query.date === "string" ? request.query.date : new Date().toISOString().slice(0, 10);
  const date = parseDateOnly(dateValue);
  const assignments = await prisma.shiftAssignment.findMany({
    where: {
      status: "ACTIVE",
      effectiveFrom: { lte: date },
      OR: [{ effectiveTo: null }, { effectiveTo: { gte: date } }]
    },
    include: {
      employee: { select: { id: true, employeeCode: true, fullName: true, department: true } },
      shift: true
    },
    orderBy: { employee: { fullName: "asc" } }
  });
  response.json({ data: assignments });
});

router.post("/assignments", requirePermission("shifts:manage"), async (request, response) => {
  const body = parseBody(assignmentSchema, request.body);
  if (body.effectiveTo && body.effectiveTo < body.effectiveFrom) {
    throw new HttpError(400, "VALIDATION_ERROR", "The effective end date cannot precede the start date.");
  }
  const [employee, shift] = await Promise.all([
    prisma.employee.findUnique({ where: { id: body.employeeId }, select: { id: true } }),
    prisma.shift.findUnique({ where: { id: body.shiftId }, select: { id: true } })
  ]);
  if (!employee) throw new HttpError(404, "EMPLOYEE_NOT_FOUND", "The requested employee was not found.");
  if (!shift) throw new HttpError(404, "SHIFT_NOT_FOUND", "The requested shift was not found.");

  const previous = await prisma.shiftAssignment.findFirst({
    where: {
      employeeId: body.employeeId,
      status: "ACTIVE",
      effectiveFrom: { lte: body.effectiveFrom },
      OR: [{ effectiveTo: null }, { effectiveTo: { gte: body.effectiveFrom } }]
    },
    orderBy: { effectiveFrom: "desc" }
  });
  const assignment = await prisma.$transaction(async (transaction) => {
    if (previous) {
      await transaction.shiftAssignment.update({
        where: { id: previous.id },
        data: { effectiveTo: new Date(body.effectiveFrom.getTime() - 86400000) }
      });
    }
    const created = await transaction.shiftAssignment.create({
      data: {
        employeeId: body.employeeId,
        shiftId: body.shiftId,
        effectiveFrom: body.effectiveFrom,
        effectiveTo: body.effectiveTo
      },
      include: { employee: true, shift: true }
    });
    await transaction.shiftChangeHistory.create({
      data: {
        employeeId: body.employeeId,
        previousShiftId: previous?.shiftId ?? null,
        newShiftId: body.shiftId,
        effectiveDate: body.effectiveFrom,
        reason: body.reason
      }
    });
    await transaction.automationNotification.create({
      data: {
        type: "SHIFT_CHANGE",
        severity: "INFO",
        title: "Shift schedule updated",
        message: `Your shift schedule was updated effective ${body.effectiveFrom.toISOString().slice(0, 10)}.`,
        employeeId: body.employeeId,
        dedupeKey: `shift-change:${created.id}`
      }
    });
    return created;
  });
  response.status(201).json({ data: assignment });
});

router.get("/history", requirePermission("shifts:read"), async (request, response) => {
  const search = typeof request.query.search === "string" ? request.query.search.trim() : "";
  const history = await prisma.shiftChangeHistory.findMany({
    where: search ? { employee: { OR: [{ fullName: { contains: search } }, { employeeCode: { contains: search } }] } } : undefined,
    include: { employee: { select: { id: true, employeeCode: true, fullName: true } } },
    orderBy: [{ effectiveDate: "desc" }, { createdAt: "desc" }],
    take: 200
  });
  const ids = [...new Set(history.flatMap((item) => [item.previousShiftId, item.newShiftId].filter((id): id is string => !!id)))];
  const shifts = await prisma.shift.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, code: true, color: true } });
  const map = new Map(shifts.map((shift) => [shift.id, shift]));
  response.json({
    data: history.map((item) => ({
      ...item,
      previousShift: item.previousShiftId ? map.get(item.previousShiftId) ?? null : null,
      newShift: map.get(item.newShiftId) ?? null
    }))
  });
});

export default router;
