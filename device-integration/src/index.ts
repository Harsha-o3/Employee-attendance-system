import { Socket } from "node:net";
import {
  isPrivateDeviceAddress,
  type DeviceAdapter,
  type DeviceEndpoint,
  type ProbeResult
} from "./adapters/device-adapter";

export {
  isPrivateDeviceAddress,
  parsePunchBatch,
  type AdapterType,
  type DeviceAdapter,
  type DeviceEndpoint,
  type DevicePunch,
  type ProbeResult,
  type PunchDirection
} from "./adapters/device-adapter";

export class TcpProbeAdapter implements DeviceAdapter {
  async probe(endpoint: DeviceEndpoint): Promise<ProbeResult> {
    const checkedAt = new Date().toISOString();
    if (!endpoint.host || !endpoint.port || !isPrivateDeviceAddress(endpoint.host)) {
      return { online: false, checkedAt, latencyMs: null, message: "Device must use a registered private IPv4 address and port." };
    }

    const start = Date.now();
    return new Promise((resolve) => {
      const socket = new Socket();
      let settled = false;
      const finish = (online: boolean, message: string) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        resolve({
          online,
          checkedAt: new Date().toISOString(),
          latencyMs: online ? Date.now() - start : null,
          message
        });
      };
      socket.setTimeout(2500);
      socket.once("connect", () => finish(true, "TCP connection successful."));
      socket.once("timeout", () => finish(false, "Connection timed out."));
      socket.once("error", () => finish(false, "Device is unreachable."));
      socket.connect(endpoint.port!, endpoint.host!);
    });
  }
}

export class PushApiAdapter implements DeviceAdapter {
  async probe(_endpoint: DeviceEndpoint): Promise<ProbeResult> {
    return {
      online: true,
      checkedAt: new Date().toISOString(),
      latencyMs: null,
      message: "Push receiver is configured; this check does not establish a device connection."
    };
  }
}

export function createDeviceAdapter(adapterType: string): DeviceAdapter {
  if (adapterType === "TCP_PROBE") return new TcpProbeAdapter();
  if (adapterType === "PUSH_API") return new PushApiAdapter();
  throw new Error(`Unsupported device adapter type: ${adapterType}`);
}
