import { createDeviceAdapter } from "employee-attendance-device-integration";
import { env } from "../config/environment";
import { prisma } from "../config/database";

let syncTimer: ReturnType<typeof setInterval> | undefined;
let healthTimer: ReturnType<typeof setInterval> | undefined;

function logJobFailure(jobName: string, error: unknown): void {
  console.error(`${jobName} failed.`, error instanceof Error ? error.name : "UnknownError");
}

function logRejectedTasks(jobName: string, results: PromiseSettledResult<unknown>[]): void {
  for (const result of results) {
    if (result.status === "rejected") logJobFailure(jobName, result.reason);
  }
}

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
  let syncRunning = false;
  syncTimer = setInterval(() => {
    if (syncRunning) return;
    syncRunning = true;
    void (async () => {
      try {
        const deviceIds = await prisma.attendanceDevice.findMany({
          where: { status: "ACTIVE" },
          select: { id: true }
        });
        const results = await Promise.allSettled(deviceIds.map(({ id }) => syncPendingPunches(id)));
        logRejectedTasks("Device auto-sync job", results);
      } catch (error) {
        logJobFailure("Device auto-sync job", error);
      } finally {
        syncRunning = false;
      }
    })();
  }, env.deviceAutoSyncIntervalMs);

  let healthRunning = false;
  healthTimer = setInterval(() => {
    if (healthRunning) return;
    healthRunning = true;
    void (async () => {
      try {
        const devices = await prisma.attendanceDevice.findMany({
          where: { status: "ACTIVE" },
          select: { id: true }
        });
        const results = await Promise.allSettled(devices.map(({ id }) => checkDeviceHealth(id)));
        logRejectedTasks("Device health job", results);
      } catch (error) {
        logJobFailure("Device health job", error);
      } finally {
        healthRunning = false;
      }
    })();
  }, env.deviceHealthIntervalMs);

  return () => {
    if (syncTimer) clearInterval(syncTimer);
    if (healthTimer) clearInterval(healthTimer);
  };
}
