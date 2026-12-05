import { createDeviceAdapter } from "employee-attendance-device-integration";
import { env } from "../config/environment";
import { prisma } from "../config/database";

let syncTimer: ReturnType<typeof setInterval> | undefined;
let healthTimer: ReturnType<typeof setInterval> | undefined;

export async function checkDeviceHealth(deviceId: string, now = Date.now()): Promise<void> {
  const device = await prisma.attendanceDevice.findUnique({ where: { id: deviceId } });
  if (!device || device.status !== "ACTIVE") return;

  if (device.adapterType === "TCP_PROBE" && device.host && device.port) {
    const adapter = createDeviceAdapter("TCP_PROBE");
    const result = await adapter.probe({
      adapterType: "TCP_PROBE",
      host: device.host,
      port: device.port
    });
    await prisma.attendanceDevice.update({
      where: { id: device.id },
      data: result.online
        ? { lastSeenAt: new Date(result.checkedAt), lastError: null }
        : { lastError: `Device disconnected: ${result.message}` }
    });
  } else if (device.lastSeenAt && now - device.lastSeenAt.getTime() > env.deviceStaleAfterMs) {
    await prisma.attendanceDevice.update({
      where: { id: device.id },
      data: { lastError: "Device disconnected: no punch received within the configured timeout." }
    });
  } else if (device.lastSeenAt) {
    await prisma.attendanceDevice.update({
      where: { id: device.id },
      data: { lastError: null }
    });
  }
}

export function startDeviceJobs(syncPendingPunches: (deviceId: string) => Promise<unknown>): () => void {
  syncTimer = setInterval(async () => {
    const deviceIds = await prisma.attendanceDevice.findMany({
      where: { status: "ACTIVE" },
      select: { id: true }
    });
    await Promise.allSettled(deviceIds.map(({ id }) => syncPendingPunches(id)));
  }, env.deviceAutoSyncIntervalMs);

  healthTimer = setInterval(async () => {
    const devices = await prisma.attendanceDevice.findMany({
      where: { status: "ACTIVE" },
      select: { id: true }
    });
    await Promise.allSettled(devices.map(({ id }) => checkDeviceHealth(id)));
  }, env.deviceHealthIntervalMs);

  return () => {
    if (syncTimer) clearInterval(syncTimer);
    if (healthTimer) clearInterval(healthTimer);
  };
}
