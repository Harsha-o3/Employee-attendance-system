import { env } from "../config/environment";
import { prisma } from "../config/database";
import { parseDateOnly, shiftMetrics } from "./attendance-calculator";

function utcDateOnly(date: Date): Date {
  return parseDateOnly(date.toISOString().slice(0, 10));
}

function cutoffReached(now: Date): boolean {
  const [hour, minute] = env.absentMarkCutoff.split(":").map(Number);
  const cutoffMinutes = hour * 60 + minute;
  const nowMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
  return nowMinutes >= cutoffMinutes;
}

async function createNotification(input: {
  type: string;
  severity?: string;
  title: string;
  message: string;
  employeeId?: string;
  dedupeKey: string;
}) {
  await prisma.automationNotification.upsert({
    where: { dedupeKey: input.dedupeKey },
    update: {},
    create: {
      type: input.type,
      severity: input.severity ?? "INFO",
      title: input.title,
      message: input.message,
      employeeId: input.employeeId ?? null,
      dedupeKey: input.dedupeKey
    }
  });
}

export async function runAttendanceAutomation(now = new Date()) {
  const date = utcDateOnly(now);
  const override = await prisma.workCalendarOverride.findUnique({ where: { calendarDate: date } });
  const dayType = override?.dayType ?? (date.getUTCDay() === 0 ? "WEEK_OFF" : "WORKING");
  const results = { absentMarked: 0, lateUpdated: 0, missingPunchNotifications: 0 };
  if (dayType !== "WORKING") return results;

  const employees = await prisma.employee.findMany({
    where: { employmentStatus: "ACTIVE" },
    include: { shiftAssignments: { where: { status: "ACTIVE" }, include: { shift: true }, orderBy: { effectiveFrom: "desc" } } }
  });

  for (const employee of employees) {
    const record = await prisma.attendanceRecord.findUnique({
      where: { employeeId_attendanceDate: { employeeId: employee.id, attendanceDate: date } }
    });
    const assignment = employee.shiftAssignments.find((item) =>
      item.effectiveFrom <= date && (!item.effectiveTo || item.effectiveTo >= date)
    );

    if (!record && cutoffReached(now)) {
      await prisma.attendanceRecord.create({
        data: {
          employeeId: employee.id,
          attendanceDate: date,
          status: "ABSENT",
          shiftId: assignment?.shiftId ?? null,
          correctionReason: "Automatically marked absent after shift cutoff"
        }
      });
      results.absentMarked++;
      await createNotification({
        type: "ABSENT_MARKED",
        severity: "WARNING",
        title: "Employee marked absent",
        message: `${employee.fullName} was marked absent for ${date.toISOString().slice(0, 10)} after the attendance cutoff.`,
        employeeId: employee.id,
        dedupeKey: `absent:${employee.id}:${date.toISOString().slice(0, 10)}`
      });
      continue;
    }

    if (!record) continue;

    if (record.checkIn && assignment) {
      const metrics = shiftMetrics({
        checkIn: record.checkIn,
        checkOut: record.checkOut ?? undefined,
        startTime: assignment.shift.startTime,
        endTime: assignment.shift.endTime,
        breakMinutes: assignment.shift.breakMinutes,
        graceMinutes: assignment.shift.graceMinutes
      });
      if (metrics.lateMinutes > 0 && (record.status !== "LATE" || record.lateMinutes !== metrics.lateMinutes)) {
        await prisma.attendanceRecord.update({
          where: { id: record.id },
          data: { status: "LATE", lateMinutes: metrics.lateMinutes }
        });
        results.lateUpdated++;
        await createNotification({
          type: "LATE_ARRIVAL",
          severity: "WARNING",
          title: "Late arrival detected",
          message: `${employee.fullName} was recorded ${metrics.lateMinutes} minutes late for ${date.toISOString().slice(0, 10)}.`,
          employeeId: employee.id,
          dedupeKey: `late-arrival:${employee.id}:${date.toISOString().slice(0, 10)}`
        });
      }
    }

    if (cutoffReached(now) && ((record.checkIn && !record.checkOut) || (!record.checkIn && record.checkOut))) {
      const punchType = record.checkIn ? "missing check-out" : "missing check-in";
      await createNotification({
        type: "MISSING_PUNCH",
        severity: "WARNING",
        title: "Missing punch detected",
        message: `${employee.fullName} has a ${punchType} for ${date.toISOString().slice(0, 10)}.`,
        employeeId: employee.id,
        dedupeKey: `missing-punch:${employee.id}:${date.toISOString().slice(0, 10)}:${punchType}`
      });
      results.missingPunchNotifications++;
    }
  }
  return results;
}

export async function runContractReminders(now = new Date()) {
  const employees = await prisma.employee.findMany({
    where: {
      employmentStatus: "ACTIVE",
      contractEndDate: { not: null }
    },
    select: { id: true, fullName: true, contractEndDate: true }
  });
  let reminders = 0;
  for (const employee of employees) {
    if (!employee.contractEndDate) continue;
    const today = utcDateOnly(now);
    const end = utcDateOnly(employee.contractEndDate);
    const remainingDays = Math.round((end.getTime() - today.getTime()) / 86400000);
    if (remainingDays < 0) continue;
    for (const configuredDays of env.contractReminderDays) {
      if (remainingDays !== configuredDays) continue;
      await createNotification({
        type: "CONTRACT_EXPIRY",
        severity: remainingDays <= 7 ? "CRITICAL" : "WARNING",
        title: "Contract expiry reminder",
        message: `${employee.fullName}'s contract expires in ${remainingDays} day${remainingDays === 1 ? "" : "s"} (${end.toISOString().slice(0, 10)}).`,
        employeeId: employee.id,
        dedupeKey: `contract:${employee.id}:${end.toISOString().slice(0, 10)}:${remainingDays}`
      });
      reminders++;
    }
  }
  return reminders;
}

export async function closeAttendanceMonth(month: string, closedById?: string) {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error("Month must use YYYY-MM.");
  const [year, monthNumber] = month.split("-").map(Number);
  if (monthNumber < 1 || monthNumber > 12) throw new Error("Invalid month.");
  const monthDate = new Date(Date.UTC(year, monthNumber - 1, 1));
  const end = new Date(Date.UTC(year, monthNumber, 0, 23, 59, 59, 999));
  const records = await prisma.attendanceRecord.findMany({
    where: { attendanceDate: { gte: monthDate, lte: end } },
    select: { id: true }
  });
  const close = await prisma.attendanceMonthClose.upsert({
    where: { month: monthDate },
    update: { closedAt: new Date(), closedById: closedById ?? null, recordCount: records.length },
    create: { month: monthDate, closedById: closedById ?? null, recordCount: records.length }
  });
  await prisma.attendanceRecord.updateMany({
    where: { id: { in: records.map(({ id }) => id) } },
    data: { isLocked: true }
  });
  return close;
}

export async function runPhase3Automation(now = new Date()) {
  const attendance = await runAttendanceAutomation(now);
  const reminders = await runContractReminders(now);
  let monthClosed = null;
  if (now.getUTCDate() === 1) {
    const previous = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    monthClosed = await closeAttendanceMonth(
      `${previous.getUTCFullYear()}-${String(previous.getUTCMonth() + 1).padStart(2, "0")}`
    );
  }
  return { ...attendance, contractReminders: reminders, monthClosed };
}
