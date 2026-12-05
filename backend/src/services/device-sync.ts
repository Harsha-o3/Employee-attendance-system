import { prisma } from "../config/database";
import { parseDateOnly, shiftMetrics } from "./attendance-calculator";

export async function syncPendingPunches(deviceId: string) {
  const run = await prisma.deviceSyncRun.create({
    data: { deviceId, status: "RUNNING" }
  });
  const logs = await prisma.devicePunchLog.findMany({
    where: { deviceId, status: "PENDING" },
    orderBy: { punchedAt: "asc" },
    take: 5000
  });

  let processed = 0;
  let duplicates = 0;
  let unmapped = 0;
  let failed = 0;

  for (const log of logs) {
    try {
      const mapping = await prisma.deviceEmployeeMapping.findUnique({
        where: { deviceId_deviceUserId: { deviceId, deviceUserId: log.deviceUserId } },
        include: { employee: { select: { id: true, employmentStatus: true } } }
      });
      if (!mapping || mapping.employee.employmentStatus !== "ACTIVE") {
        await prisma.devicePunchLog.update({
          where: { id: log.id },
          data: { status: "UNMAPPED", errorMessage: "No active employee mapping exists." }
        });
        unmapped++;
        continue;
      }

      const attendanceDate = parseDateOnly(log.punchedAt.toISOString().slice(0, 10));
      const current = await prisma.attendanceRecord.findUnique({
        where: { employeeId_attendanceDate: { employeeId: mapping.employeeId, attendanceDate } }
      });
      if (current?.isLocked) {
        throw new Error("This attendance month is closed.");
      }
      const assignment = await prisma.shiftAssignment.findFirst({
        where: {
          employeeId: mapping.employeeId,
          status: "ACTIVE",
          effectiveFrom: { lte: attendanceDate },
          OR: [{ effectiveTo: null }, { effectiveTo: { gte: attendanceDate } }]
        },
        include: { shift: true },
        orderBy: { effectiveFrom: "desc" }
      });

      const checkIn = log.direction === "OUT"
        ? current?.checkIn ?? null
        : current?.checkIn && current.checkIn < log.punchedAt ? current.checkIn : log.punchedAt;
      const checkOut = log.direction === "IN"
        ? current?.checkOut ?? null
        : current?.checkOut && current.checkOut > log.punchedAt ? current.checkOut : log.punchedAt;
      const metrics = shiftMetrics({
        checkIn: checkIn ?? undefined,
        checkOut: checkOut ?? undefined,
        startTime: assignment?.shift.startTime,
        endTime: assignment?.shift.endTime,
        breakMinutes: assignment?.shift.breakMinutes,
        graceMinutes: assignment?.shift.graceMinutes
      });
      const attendanceStatus = current?.status === "ON_LEAVE" ||
        current?.status === "HOLIDAY" ||
        current?.status === "WEEK_OFF"
        ? current.status
        : metrics.lateMinutes > 0 ? "LATE" : "PRESENT";

      await prisma.attendanceRecord.upsert({
        where: { employeeId_attendanceDate: { employeeId: mapping.employeeId, attendanceDate } },
        update: {
          status: attendanceStatus,
          shiftId: assignment?.shiftId ?? current?.shiftId ?? null,
          checkIn,
          checkOut,
          ...metrics
        },
        create: {
          employeeId: mapping.employeeId,
          attendanceDate,
          status: attendanceStatus,
          shiftId: assignment?.shiftId ?? null,
          checkIn,
          checkOut,
          ...metrics
        }
      });
      await prisma.devicePunchLog.update({
        where: { id: log.id },
        data: { employeeId: mapping.employeeId, status: "PROCESSED", errorMessage: null }
      });
      processed++;
    } catch (error) {
      await prisma.devicePunchLog.update({
        where: { id: log.id },
        data: {
          status: "FAILED",
          errorMessage: error instanceof Error ? error.message.slice(0, 255) : "Punch synchronization failed."
        }
      });
      failed++;
    }
  }

  const completedAt = new Date();
  const updatedRun = await prisma.deviceSyncRun.update({
    where: { id: run.id },
    data: {
      status: failed ? "FAILED" : "COMPLETED",
      receivedCount: logs.length,
      processedCount: processed,
      duplicateCount: duplicates,
      unmappedCount: unmapped,
      failedCount: failed,
      completedAt
    }
  });
  await prisma.attendanceDevice.update({
    where: { id: deviceId },
    data: {
      lastSyncAt: completedAt,
      lastError: failed ? `${failed} punch record(s) failed synchronization.` : null
    }
  });
  return { syncRun: updatedRun, processed, duplicates, unmapped, failed };
}
