import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/database";
import { requireAuth } from "../../middleware/auth.middleware";
import { requirePermission } from "../../middleware/permission.middleware";
import { HttpError } from "../../utils/http-error";
import { parseBody } from "../../utils/validation";
import { parseDateOnly, shiftMetrics } from "../../services/attendance-calculator";
import { closeAttendanceMonth } from "../../services/phase3-automation";

const router = Router();
const statusSchema = z.enum(["PRESENT", "ABSENT", "HALF_DAY", "LATE", "ON_LEAVE", "HOLIDAY", "WEEK_OFF"]);

const attendanceSchema = z.object({
  employeeId: z.string().min(1),
  attendanceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).transform((value) => parseDateOnly(value)),
  status: statusSchema,
  checkIn: z.string().datetime({ offset: true }).optional(),
  checkOut: z.string().datetime({ offset: true }).optional(),
  correctionReason: z.string().trim().max(255).nullable().optional()
}).superRefine((value, context) => {
  if (value.checkIn && value.checkOut && new Date(value.checkOut) <= new Date(value.checkIn)) {
    context.addIssue({ code: "custom", message: "Check-out must be after check-in.", path: ["checkOut"] });
  }
});

async function findAssignedShift(employeeId: string, date: Date) {
  return prisma.shiftAssignment.findFirst({
    where: {
      employeeId,
      status: "ACTIVE",
      effectiveFrom: { lte: date },
      OR: [{ effectiveTo: null }, { effectiveTo: { gte: date } }]
    },
    include: { shift: true },
    orderBy: { effectiveFrom: "desc" }
  });
}

router.use(requireAuth);

router.get("/daily", requirePermission("attendance:read"), async (request, response) => {
  const dateValue = typeof request.query.date === "string" ? request.query.date : new Date().toISOString().slice(0, 10);
  const date = parseDateOnly(dateValue);
  const [employees, records, override] = await Promise.all([
    prisma.employee.findMany({ where: { employmentStatus: "ACTIVE" }, include: { department: true }, orderBy: { fullName: "asc" } }),
    prisma.attendanceRecord.findMany({ where: { attendanceDate: date }, include: { shift: true } }),
    prisma.workCalendarOverride.findUnique({ where: { calendarDate: date } })
  ]);
  const recordMap = new Map(records.map((record) => [record.employeeId, record]));
  const data = await Promise.all(employees.map(async (employee) => {
    const record = recordMap.get(employee.id);
    const assignment = record?.shiftId ? null : await findAssignedShift(employee.id, date);
    return {
      employee,
      shift: record?.shift ?? assignment?.shift ?? null,
      attendance: record ?? null,
      calendarType: override?.dayType ?? (date.getUTCDay() === 0 ? "WEEK_OFF" : "WORKING")
    };
  }));
  response.json({ data });
});

router.post("/records", requirePermission("attendance:manage"), async (request, response) => {
  const body = parseBody(attendanceSchema, request.body);
  if (!(await prisma.employee.findUnique({ where: { id: body.employeeId }, select: { id: true } }))) {
    throw new HttpError(404, "EMPLOYEE_NOT_FOUND", "The requested employee was not found.");
  }
  const existing = await prisma.attendanceRecord.findUnique({
    where: { employeeId_attendanceDate: { employeeId: body.employeeId, attendanceDate: body.attendanceDate } },
    select: { isLocked: true }
  });
  if (existing?.isLocked) {
    throw new HttpError(409, "ATTENDANCE_MONTH_CLOSED", "This attendance record belongs to a closed month.");
  }
  const assignment = await findAssignedShift(body.employeeId, body.attendanceDate);
  const checkIn = body.checkIn ? new Date(body.checkIn) : null;
  const checkOut = body.checkOut ? new Date(body.checkOut) : null;
  const shift = assignment?.shift;
  const metrics = shiftMetrics({
    checkIn: checkIn ?? undefined,
    checkOut: checkOut ?? undefined,
    startTime: shift?.startTime,
    endTime: shift?.endTime,
    breakMinutes: shift?.breakMinutes,
    graceMinutes: shift?.graceMinutes
  });
  const record = await prisma.attendanceRecord.upsert({
    where: { employeeId_attendanceDate: { employeeId: body.employeeId, attendanceDate: body.attendanceDate } },
    update: { status: body.status, shiftId: shift?.id ?? null, checkIn, checkOut, ...metrics, correctionReason: body.correctionReason ?? null },
    create: { employeeId: body.employeeId, attendanceDate: body.attendanceDate, status: body.status, shiftId: shift?.id ?? null, checkIn, checkOut, ...metrics, correctionReason: body.correctionReason ?? null },
    include: { employee: true, shift: true }
  });
  response.json({ data: record });
});

router.get("/monthly", requirePermission("attendance:read"), async (request, response) => {
  const month = typeof request.query.month === "string" ? request.query.month : new Date().toISOString().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(month)) throw new HttpError(400, "VALIDATION_ERROR", "Month must use YYYY-MM.");
  const [year, monthNumber] = month.split("-").map(Number);
  const start = new Date(Date.UTC(year, monthNumber - 1, 1));
  const end = new Date(Date.UTC(year, monthNumber, 0));
  const [employees, records, overrides] = await Promise.all([
    prisma.employee.findMany({ where: { employmentStatus: "ACTIVE" }, include: { department: true }, orderBy: { fullName: "asc" } }),
    prisma.attendanceRecord.findMany({ where: { attendanceDate: { gte: start, lte: end } }, include: { shift: true } }),
    prisma.workCalendarOverride.findMany({ where: { calendarDate: { gte: start, lte: end } } })
  ]);
  const overrideMap = new Map(overrides.map((item) => [item.calendarDate.toISOString().slice(0, 10), item]));
  const recordMap = new Map(records.map((record) => [`${record.employeeId}:${record.attendanceDate.toISOString().slice(0, 10)}`, record]));
  const monthData = employees.map((employee) => {
    const daily = [];
    const totals = { present: 0, absent: 0, halfDay: 0, late: 0, leave: 0, holiday: 0, weekOff: 0, workedMinutes: 0, overtimeMinutes: 0 };
    let workingDays = 0;
    for (let day = 1; day <= end.getUTCDate(); day++) {
      const date = new Date(Date.UTC(year, monthNumber - 1, day));
      const key = date.toISOString().slice(0, 10);
      const record = recordMap.get(`${employee.id}:${key}`);
      const override = overrideMap.get(key);
      const calendarType = override?.dayType ?? (date.getUTCDay() === 0 ? "WEEK_OFF" : "WORKING");
      if (calendarType === "WORKING") workingDays++;
      daily.push({ date: key, calendarType, record: record ?? null });
      if (record) {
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
    }
    return { employee, workingDays, totals, daily };
  });
  response.json({ data: { month, monthData } });
});

router.get("/working-days", requirePermission("attendance:read"), async (request, response) => {
  const month = typeof request.query.month === "string" ? request.query.month : new Date().toISOString().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(month)) throw new HttpError(400, "VALIDATION_ERROR", "Month must use YYYY-MM.");
  const [year, monthNumber] = month.split("-").map(Number);
  const start = new Date(Date.UTC(year, monthNumber - 1, 1));
  const end = new Date(Date.UTC(year, monthNumber, 0));
  const overrides = await prisma.workCalendarOverride.findMany({ where: { calendarDate: { gte: start, lte: end } } });
  const overrideMap = new Map(overrides.map((item) => [item.calendarDate.toISOString().slice(0, 10), item]));
  let workingDays = 0;
  const days = [];
  for (let day = 1; day <= end.getUTCDate(); day++) {
    const date = new Date(Date.UTC(year, monthNumber - 1, day));
    const key = date.toISOString().slice(0, 10);
    const override = overrideMap.get(key);
    const type = override?.dayType ?? (date.getUTCDay() === 0 ? "WEEK_OFF" : "WORKING");
    if (type === "WORKING") workingDays++;
    days.push({ date: key, dayType: type, name: override?.name ?? null });
  }
  response.json({ data: { month, workingDays, days } });
});

router.post("/working-days", requirePermission("attendance:manage"), async (request, response) => {
  const body = parseBody(z.object({
    calendarDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).transform((value) => parseDateOnly(value)),
    dayType: z.enum(["WORKING", "HOLIDAY", "WEEK_OFF"]),
    name: z.string().trim().min(2).max(120)
  }), request.body);
  const override = await prisma.workCalendarOverride.upsert({
    where: { calendarDate: body.calendarDate },
    update: { dayType: body.dayType, name: body.name },
    create: body
  });
  response.json({ data: override });
});

router.post("/close-month", requirePermission("attendance:manage"), async (request, response) => {
  const body = parseBody(z.object({ month: z.string().regex(/^\d{4}-\d{2}$/) }), request.body);
  const close = await closeAttendanceMonth(body.month, response.locals.userId);
  response.json({ data: close });
});

export default router;
