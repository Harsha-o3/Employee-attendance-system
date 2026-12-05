import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import {
  createDeviceAdapter,
  isPrivateDeviceAddress,
  parsePunchBatch,
  type DevicePunch
} from "employee-attendance-device-integration";
import { prisma } from "../../config/database";
import { requireAuth } from "../../middleware/auth.middleware";
import { requirePermission } from "../../middleware/permission.middleware";
import { HttpError } from "../../utils/http-error";
import { syncPendingPunches } from "../../services/device-sync";
import { parseBody } from "../../utils/validation";

const router = Router();
const punchDirectionSchema = z.enum(["IN", "OUT", "UNKNOWN"]);

function hashKey(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function secureKeyMatch(incoming: string, storedHash: string): boolean {
  const incomingHash = Buffer.from(hashKey(incoming), "hex");
  const expectedHash = Buffer.from(storedHash, "hex");
  return incomingHash.length === expectedHash.length && timingSafeEqual(incomingHash, expectedHash);
}

function setDeviceKey(response: import("express").Response, key: string): void {
  response.setHeader("X-Device-Integration-Key", key);
}

async function findDeviceOrThrow(deviceId: string) {
  const device = await prisma.attendanceDevice.findUnique({ where: { id: deviceId } });
  if (!device) throw new HttpError(404, "DEVICE_NOT_FOUND", "The requested device was not found.");
  return device;
}

function authenticateDevice(deviceId: string, device: { id: string; integrationKeyHash: string; status: string }, incoming: string | undefined) {
  if (device.status !== "ACTIVE" || !incoming || !secureKeyMatch(incoming, device.integrationKeyHash)) {
    throw new HttpError(401, "INVALID_DEVICE_KEY", "A valid active-device integration key is required.");
  }
  if (device.id !== deviceId) throw new HttpError(401, "INVALID_DEVICE_KEY", "A valid active-device integration key is required.");
}

const registrationSchema = z.object({
  code: z.string().trim().min(2).max(40).transform((value) => value.toUpperCase()),
  name: z.string().trim().min(2).max(120),
  manufacturer: z.string().trim().min(2).max(80),
  model: z.string().trim().max(80).nullable().optional(),
  serialNumber: z.string().trim().max(120).nullable().optional(),
  adapterType: z.enum(["TCP_PROBE", "PUSH_API"]),
  host: z.string().trim().nullable().optional(),
  port: z.coerce.number().int().min(1).max(65535).nullable().optional()
}).superRefine((value, context) => {
  if (value.adapterType === "TCP_PROBE") {
    if (!value.host || !isPrivateDeviceAddress(value.host)) {
      context.addIssue({ code: "custom", path: ["host"], message: "TCP devices must use a private IPv4 address." });
    }
    if (!value.port) context.addIssue({ code: "custom", path: ["port"], message: "A TCP port is required for this adapter." });
  }
  if (value.adapterType === "PUSH_API" && value.host && !isPrivateDeviceAddress(value.host)) {
    context.addIssue({ code: "custom", path: ["host"], message: "If configured, the device host must be a private IPv4 address." });
  }
});

async function storePunches(device: { id: string }, punches: DevicePunch[]) {
  let inserted = 0;
  let duplicate = 0;
  let unmapped = 0;
  for (const punch of punches) {
    const alreadyReceived = await prisma.devicePunchLog.findUnique({
      where: { deviceId_punchKey: { deviceId: device.id, punchKey: punch.punchKey } },
      select: { id: true }
    });
    if (alreadyReceived) {
      duplicate++;
      continue;
    }
    const mapping = await prisma.deviceEmployeeMapping.findUnique({
      where: { deviceId_deviceUserId: { deviceId: device.id, deviceUserId: punch.deviceUserId } },
      select: { employeeId: true }
    });
    const duplicateRecord = mapping
      ? await prisma.devicePunchLog.findFirst({
          where: {
            employeeId: mapping.employeeId,
            punchedAt: new Date(punch.punchedAt),
            status: { in: ["PENDING", "PROCESSED", "DUPLICATE"] }
          },
          select: { id: true }
        })
      : null;
    const status = duplicateRecord ? "DUPLICATE" : mapping ? "PENDING" : "UNMAPPED";
    try {
      await prisma.devicePunchLog.create({
        data: {
          deviceId: device.id,
          deviceUserId: punch.deviceUserId,
          employeeId: mapping?.employeeId,
          punchKey: punch.punchKey,
          punchedAt: new Date(punch.punchedAt),
          direction: punch.direction,
          status,
          duplicateOfId: duplicateRecord?.id,
          rawPayload: punch.rawPayload ? JSON.parse(JSON.stringify(punch.rawPayload)) : undefined
        }
      });
      inserted++;
      if (duplicateRecord) duplicate++;
      if (!mapping) unmapped++;
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
        duplicate++;
      } else {
        throw error;
      }
    }
  }
  return { received: punches.length, inserted, duplicates: duplicate, unmapped };
}

router.post("/ingest/:deviceId/punches", async (request, response) => {
  const deviceId = parseBody(z.string().min(1), request.params.deviceId);
  const device = await findDeviceOrThrow(deviceId);
  const incoming = request.get("X-Device-Integration-Key");
  authenticateDevice(deviceId, device, incoming);
  let punches: DevicePunch[];
  try {
    punches = parsePunchBatch(request.body?.punches);
  } catch (error) {
    throw new HttpError(400, "INVALID_PUNCH_BATCH", error instanceof Error ? error.message : "The punch batch is invalid.");
  }
  const result = await storePunches(device, punches);
  await prisma.attendanceDevice.update({
    where: { id: deviceId },
    data: { lastSeenAt: new Date(), lastError: null }
  });
  let automaticSync: Awaited<ReturnType<typeof syncPendingPunches>> | null = null;
  if (result.inserted > 0) {
    automaticSync = await syncPendingPunches(deviceId);
  }
  const run = await prisma.deviceSyncRun.create({
    data: {
      deviceId,
      status: "COMPLETED",
      receivedCount: result.received,
      duplicateCount: result.duplicates,
      unmappedCount: result.unmapped,
      processedCount: 0,
      failedCount: 0,
      completedAt: new Date()
    }
  });
  response.status(202).json({ data: { syncRunId: run.id, automaticSync, ...result } });
});

router.use(requireAuth);

router.get("/", requirePermission("devices:read"), async (_request, response) => {
  const devices = await prisma.attendanceDevice.findMany({
    select: {
      id: true, code: true, name: true, manufacturer: true, model: true, serialNumber: true,
      host: true, port: true, adapterType: true, status: true, lastSeenAt: true, lastSyncAt: true,
      lastError: true, createdAt: true, _count: { select: { mappings: true, punchLogs: true, syncRuns: true } }
    },
    orderBy: { name: "asc" }
  });
  response.json({ data: devices });
});

router.post("/", requirePermission("devices:manage"), async (request, response) => {
  const body = parseBody(registrationSchema, request.body);
  const integrationKey = randomBytes(32).toString("base64url");
  const device = await prisma.attendanceDevice.create({
    data: {
      code: body.code,
      name: body.name,
      manufacturer: body.manufacturer,
      model: body.model || null,
      serialNumber: body.serialNumber || null,
      adapterType: body.adapterType,
      host: body.host || null,
      port: body.port || null,
      integrationKeyHash: hashKey(integrationKey)
    },
    select: { id: true, code: true, name: true, manufacturer: true, model: true, serialNumber: true, host: true, port: true, adapterType: true, status: true, createdAt: true }
  });
  setDeviceKey(response, integrationKey);
  response.status(201).json({ data: { device, integrationKey } });
});

router.patch("/:deviceId/status", requirePermission("devices:manage"), async (request, response) => {
  const deviceId = parseBody(z.string().min(1), request.params.deviceId);
  const body = parseBody(z.object({ status: z.enum(["ACTIVE", "DISABLED"]) }), request.body);
  const device = await findDeviceOrThrow(deviceId);
  if (body.status === "ACTIVE" && device.status === "DISABLED") {
    const integrationKey = randomBytes(32).toString("base64url");
    const updated = await prisma.attendanceDevice.update({
      where: { id: deviceId },
      data: { status: "ACTIVE", integrationKeyHash: hashKey(integrationKey) },
      select: { id: true, code: true, name: true, status: true }
    });
    setDeviceKey(response, integrationKey);
    response.json({ data: { device: updated, integrationKey } });
    return;
  }
  response.json({
    data: await prisma.attendanceDevice.update({
      where: { id: deviceId },
      data: { status: body.status },
      select: { id: true, code: true, name: true, status: true }
    })
  });
});

router.post("/:deviceId/probe", requirePermission("devices:manage"), async (request, response) => {
  const deviceId = parseBody(z.string().min(1), request.params.deviceId);
  const device = await findDeviceOrThrow(deviceId);
  if (device.status !== "ACTIVE") throw new HttpError(409, "DEVICE_DISABLED", "Enable the device before checking connectivity.");
  const adapter = createDeviceAdapter(device.adapterType);
  const result = await adapter.probe({ adapterType: device.adapterType as "TCP_PROBE" | "PUSH_API", host: device.host, port: device.port });
  if (device.adapterType === "TCP_PROBE") {
    await prisma.attendanceDevice.update({
      where: { id: deviceId },
      data: result.online
        ? { lastSeenAt: new Date(result.checkedAt), lastError: null }
        : { lastError: result.message }
    });
  }
  response.json({ data: result });
});

router.get("/:deviceId/mappings", requirePermission("devices:read"), async (request, response) => {
  const deviceId = parseBody(z.string().min(1), request.params.deviceId);
  await findDeviceOrThrow(deviceId);
  const mappings = await prisma.deviceEmployeeMapping.findMany({
    where: { deviceId },
    include: { employee: { select: { id: true, employeeCode: true, fullName: true } } },
    orderBy: { deviceUserId: "asc" }
  });
  response.json({ data: mappings });
});

router.put("/:deviceId/mappings/:deviceUserId", requirePermission("devices:manage"), async (request, response) => {
  const deviceId = parseBody(z.string().min(1), request.params.deviceId);
  const deviceUserId = parseBody(z.string().trim().min(1).max(120), request.params.deviceUserId);
  const body = parseBody(z.object({ employeeId: z.string().min(1) }), request.body);
  await findDeviceOrThrow(deviceId);
  if (!(await prisma.employee.findUnique({ where: { id: body.employeeId }, select: { id: true } }))) {
    throw new HttpError(404, "EMPLOYEE_NOT_FOUND", "The requested employee was not found.");
  }
  const mapping = await prisma.deviceEmployeeMapping.upsert({
    where: { deviceId_deviceUserId: { deviceId, deviceUserId } },
    update: { employeeId: body.employeeId },
    create: { deviceId, deviceUserId, employeeId: body.employeeId },
    include: { employee: { select: { id: true, employeeCode: true, fullName: true } } }
  });
  await prisma.devicePunchLog.updateMany({
    where: { deviceId, deviceUserId, status: "UNMAPPED" },
    data: { employeeId: body.employeeId, status: "PENDING", errorMessage: null }
  });
  response.json({ data: mapping });
});

router.get("/:deviceId/punch-logs", requirePermission("devices:read"), async (request, response) => {
  const deviceId = parseBody(z.string().min(1), request.params.deviceId);
  await findDeviceOrThrow(deviceId);
  const status = typeof request.query.status === "string"
    ? z.enum(["PENDING", "PROCESSED", "DUPLICATE", "UNMAPPED", "FAILED"]).safeParse(request.query.status)
    : null;
  const logs = await prisma.devicePunchLog.findMany({
    where: { deviceId, ...(status?.success ? { status: status.data } : {}) },
    include: { employee: { select: { id: true, employeeCode: true, fullName: true } } },
    orderBy: { punchedAt: "desc" },
    take: 500
  });
  response.json({ data: logs });
});

router.post("/:deviceId/sync", requirePermission("devices:manage"), async (request, response) => {
  const deviceId = parseBody(z.string().min(1), request.params.deviceId);
  const device = await findDeviceOrThrow(deviceId);
  if (device.status !== "ACTIVE") throw new HttpError(409, "DEVICE_DISABLED", "Enable the device before synchronization.");
  const result = await syncPendingPunches(deviceId);
  response.json({
    data: {
      syncRun: result.syncRun,
      processed: result.processed,
      duplicates: result.duplicates,
      unmapped: result.unmapped,
      failed: result.failed
    }
  });
});

router.get("/punch-logs", requirePermission("devices:read"), async (request, response) => {
  const status = typeof request.query.status === "string"
    ? z.enum(["PENDING", "PROCESSED", "DUPLICATE", "UNMAPPED", "FAILED"]).safeParse(request.query.status)
    : null;
  const logs = await prisma.devicePunchLog.findMany({
    where: {
      ...(status?.success ? { status: status.data } : {}),
      ...(typeof request.query.deviceId === "string" ? { deviceId: request.query.deviceId } : {})
    },
    include: {
      device: { select: { id: true, code: true, name: true } },
      employee: { select: { id: true, employeeCode: true, fullName: true } }
    },
    orderBy: { punchedAt: "desc" },
    take: 500
  });
  response.json({ data: logs });
});

router.get("/sync-history", requirePermission("devices:read"), async (_request, response) => {
  const runs = await prisma.deviceSyncRun.findMany({
    include: { device: { select: { id: true, code: true, name: true } } },
    orderBy: { startedAt: "desc" },
    take: 200
  });
  response.json({ data: runs });
});

router.get("/monitoring", requirePermission("devices:read"), async (_request, response) => {
  const devices = await prisma.attendanceDevice.findMany({
    include: {
      _count: { select: { punchLogs: true, syncRuns: true, mappings: true } },
      syncRuns: { orderBy: { startedAt: "desc" }, take: 1 }
    },
    orderBy: { name: "asc" }
  });
  const now = Date.now();
  response.json({
    data: devices.map((device) => ({
      id: device.id,
      code: device.code,
      name: device.name,
      manufacturer: device.manufacturer,
      model: device.model,
      host: device.host,
      port: device.port,
      adapterType: device.adapterType,
      status: device.status,
      lastSeenAt: device.lastSeenAt,
      lastSyncAt: device.lastSyncAt,
      lastError: device.lastError,
      lastSyncRun: device.syncRuns[0] ?? null,
      connectivity: device.status === "DISABLED" ? "DISABLED" :
        device.lastSeenAt && now - device.lastSeenAt.getTime() < 15 * 60 * 1000 ? "ONLINE" : "STALE",
      counts: device._count
    }))
  });
});

export default router;
