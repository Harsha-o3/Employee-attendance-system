import { isIPv4 } from "node:net";

export type AdapterType = "TCP_PROBE" | "PUSH_API";
export type PunchDirection = "IN" | "OUT" | "UNKNOWN";

export type DeviceEndpoint = {
  adapterType: AdapterType;
  host: string | null;
  port: number | null;
};

export type DevicePunch = {
  deviceUserId: string;
  punchKey: string;
  punchedAt: string;
  direction: PunchDirection;
  rawPayload?: Record<string, unknown>;
};

export type ProbeResult = {
  online: boolean;
  checkedAt: string;
  latencyMs: number | null;
  message: string;
};

export interface DeviceAdapter {
  probe(endpoint: DeviceEndpoint): Promise<ProbeResult>;
}

export function isPrivateDeviceAddress(host: string): boolean {
  if (!isIPv4(host)) return false;
  const octets = host.split(".").map(Number);
  return octets[0] === 10 ||
    (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
    (octets[0] === 192 && octets[1] === 168);
}

export function parsePunchBatch(input: unknown): DevicePunch[] {
  if (!Array.isArray(input) || input.length > 1000) {
    throw new Error("Punch batch must be an array containing at most 1000 records.");
  }
  return input.map((item, index) => {
    if (typeof item !== "object" || item === null || Array.isArray(item)) {
      throw new Error(`Punch at index ${index} must be an object.`);
    }
    const record = item as Record<string, unknown>;
    if (typeof record.deviceUserId !== "string" || record.deviceUserId.trim().length === 0 || record.deviceUserId.length > 120) {
      throw new Error(`Punch at index ${index} has an invalid device user ID.`);
    }
    if (typeof record.punchKey !== "string" || record.punchKey.trim().length === 0 || record.punchKey.length > 160) {
      throw new Error(`Punch at index ${index} has an invalid punch key.`);
    }
    if (typeof record.punchedAt !== "string" || Number.isNaN(Date.parse(record.punchedAt))) {
      throw new Error(`Punch at index ${index} has an invalid timestamp.`);
    }
    const direction = record.direction === undefined ? "UNKNOWN" : record.direction;
    if (direction !== "IN" && direction !== "OUT" && direction !== "UNKNOWN") {
      throw new Error(`Punch at index ${index} has an invalid direction.`);
    }
    return {
      deviceUserId: record.deviceUserId.trim(),
      punchKey: record.punchKey.trim(),
      punchedAt: new Date(record.punchedAt).toISOString(),
      direction,
      rawPayload: record
    };
  });
}
