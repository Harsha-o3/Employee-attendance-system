import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/database";
import { requireAuth } from "../../middleware/auth.middleware";
import { requirePermission } from "../../middleware/permission.middleware";
import { HttpError } from "../../utils/http-error";
import { parseBody } from "../../utils/validation";
import { parseDateOnly } from "../../services/attendance-calculator";
import { calculateDurationMinutes } from "../../services/overtime-calculator";

const router = Router();
const statusSchema = z.enum(["PENDING", "APPROVED", "REJECTED", "CANCELLED"]);

function asDecimal(value: unknown): number {
  if (typeof value === "number") return value;
  if (value && typeof value === "object" && "toString" in value) return Number(String((value as { toString(): string }).toString()));
  return Number(value);
}

router.use(requireAuth);

router.get("/requests", requirePermission("overtime:read"), async (request, response) => {
  const status = typeof request.query.status === "string" ? statusSchema.safeParse(request.query.status) : null;
  const employeeId = typeof request.query.employeeId === "string" ? request.query.employeeId : undefined;
  const requests = await prisma.overtimeRequest.findMany({
    where: {
      ...(status?.success ? { status: status.data } : {}),
      ...(employeeId ? { employeeId } : {})
    },
    include: { employee: { select: { id: true, employeeCode: true, fullName: true, department: true } } },
    orderBy: [{ overtimeDate: "desc" }, { startTime: "desc" }],
    take: 200
  });
  response.json({ data: requests });
});

router.post("/requests", requirePermission("overtime:manage"), async (request, response) => {
  const body = parseBody(z.object({
    employeeId: z.string().min(1),
    overtimeDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).transform((value) => parseDateOnly(value)),
    startTime: z.string().datetime({ offset: true }),
    endTime: z.string().datetime({ offset: true }),
    reason: z.string().trim().min(2).max(1000),
    breakMinutes: z.coerce.number().int().min(0).max(480).default(0)
  }), request.body);
  const start = new Date(body.startTime);
  const end = new Date(body.endTime);
  if (end <= start) throw new HttpError(400, "VALIDATION_ERROR", "Overtime end time must be after the start time.");
  if (!(await prisma.employee.findUnique({ where: { id: body.employeeId }, select: { id: true } }))) {
    throw new HttpError(404, "EMPLOYEE_NOT_FOUND", "The requested employee was not found.");
  }
  const overlap = await prisma.overtimeRequest.findFirst({
    where: {
      employeeId: body.employeeId,
      status: { in: ["PENDING", "APPROVED"] },
      startTime: { lt: end },
      endTime: { gt: start }
    },
    select: { id: true }
  });
  if (overlap) throw new HttpError(409, "OVERTIME_OVERLAP", "An overtime request already covers this time range.");
  const requestedMinutes = calculateDurationMinutes(start, end) - body.breakMinutes;
  if (requestedMinutes <= 0) throw new HttpError(400, "VALIDATION_ERROR", "Overtime duration must be greater than zero.");
  const overtimeRequest = await prisma.overtimeRequest.create({
    data: {
      employeeId: body.employeeId,
      overtimeDate: body.overtimeDate,
      startTime: start,
      endTime: end,
      requestedMinutes,
      reason: body.reason,
      requestedBy: response.locals.userId
    },
    include: { employee: true }
  });
  response.status(201).json({ data: overtimeRequest });
});

router.patch("/requests/:requestId/status", requirePermission("overtime:manage"), async (request, response) => {
  const requestId = parseBody(z.string().min(1), request.params.requestId);
  const body = parseBody(z.object({
    status: z.enum(["APPROVED", "REJECTED", "CANCELLED"]),
    approvedMinutes: z.coerce.number().int().min(0).optional(),
    multiplier: z.coerce.number().min(0.25).max(5).default(1),
    reviewNote: z.string().trim().max(1000).nullable().optional()
  }), request.body);
  const existing = await prisma.overtimeRequest.findUnique({ where: { id: requestId } });
  if (!existing) throw new HttpError(404, "OVERTIME_REQUEST_NOT_FOUND", "The overtime request was not found.");
  if (existing.status !== "PENDING") throw new HttpError(409, "OVERTIME_REQUEST_FINALIZED", "Only pending overtime requests can be reviewed.");
  if (body.status === "APPROVED" && body.approvedMinutes !== undefined && body.approvedMinutes > existing.requestedMinutes) {
    throw new HttpError(400, "VALIDATION_ERROR", "Approved overtime cannot exceed requested overtime.");
  }
  const approvedMinutes = body.status === "APPROVED"
    ? (body.approvedMinutes ?? existing.requestedMinutes)
    : 0;
  const updated = await prisma.$transaction(async (transaction) => {
    const result = await transaction.overtimeRequest.update({
      where: { id: requestId },
      data: {
        status: body.status,
        approvedMinutes,
        multiplier: body.status === "APPROVED" ? body.multiplier : 1,
        approverId: response.locals.userId,
        reviewedAt: new Date(),
        reviewNote: body.reviewNote ?? null
      },
      include: { employee: true }
    });
    await transaction.automationNotification.create({
      data: {
        type: `OVERTIME_${body.status}`,
        severity: body.status === "APPROVED" ? "INFO" : "WARNING",
        title: `Overtime request ${body.status.toLowerCase()}`,
        message: `Your overtime request for ${existing.overtimeDate.toISOString().slice(0, 10)} was ${body.status.toLowerCase()}.`,
        employeeId: existing.employeeId,
        dedupeKey: `overtime-decision:${requestId}:${body.status}`
      }
    });
    return result;
  });
  response.json({ data: updated });
});

router.get("/summary", requirePermission("overtime:read"), async (request, response) => {
  const month = typeof request.query.month === "string" ? request.query.month : new Date().toISOString().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(month)) throw new HttpError(400, "VALIDATION_ERROR", "Month must use YYYY-MM.");
  const [year, monthNumber] = month.split("-").map(Number);
  const start = new Date(Date.UTC(year, monthNumber - 1, 1));
  const end = new Date(Date.UTC(year, monthNumber, 0));
  const requests = await prisma.overtimeRequest.findMany({
    where: { overtimeDate: { gte: start, lte: end } },
    include: { employee: { select: { id: true, employeeCode: true, fullName: true, department: true } } },
    orderBy: [{ overtimeDate: "desc" }, { startTime: "desc" }]
  });
  const totals = requests.reduce((acc, item) => {
    acc.requestedMinutes += item.requestedMinutes;
    if (item.status === "APPROVED") {
      acc.approvedMinutes += item.approvedMinutes;
      acc.payableMinutes += Math.round(item.approvedMinutes * asDecimal(item.multiplier));
    }
    return acc;
  }, { requestedMinutes: 0, approvedMinutes: 0, payableMinutes: 0 });
  response.json({ data: { month, totals, requests } });
});

export default router;
