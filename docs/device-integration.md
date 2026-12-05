# Device Integration

## Supported connection models

- **Authenticated push API:** a device connector sends punch batches to
  `POST /api/devices/ingest/:deviceId/punches` with its `X-Device-Integration-Key`.
- **TCP probe:** checks connectivity to one explicitly registered private IPv4 address and
  port. It does not implement a vendor protocol or download punches, and it never scans a
  network. A vendor-specific adapter is required for direct device synchronization.

The integration currently stores punch metadata and the vendor-provided event payload only.
It does not capture or retain face images, face templates, or other biometric data.

## Register and configure

1. A user with `devices:manage` registers a device in **Device registration & mapping**.
2. The integration key is shown once; the server stores only its SHA-256 digest. Copy the
   key into the trusted device connector and protect it as a secret.
3. Map each device user ID to an active employee. Unmapped events remain available for
   mapping and later synchronization.
4. Configure the connector to send batches of at most 1,000 punches. Each event requires a
   `deviceUserId`, unique device-side `punchKey`, ISO-8601 `punchedAt`, and optional
   `direction` (`IN`, `OUT`, or `UNKNOWN`).
5. A mapped punch is synchronized into attendance immediately when it is ingested. Unmapped
   and failed punches remain queued and are retried by the automatic sync job.

Example request body:

```json
{
  "punches": [
    {
      "deviceUserId": "terminal-user-17",
      "punchKey": "event-000123",
      "punchedAt": "2026-03-20T08:30:00+05:30",
      "direction": "IN"
    }
  ]
}
```

The device key is sent in the `X-Device-Integration-Key` header. The ingestion response
includes accepted, duplicate, and unmapped counts. Repeated device keys are idempotently
ignored. A punch for an employee and timestamp already recorded is retained as a duplicate
log. After mapping or receiving punches, attendance is updated automatically; **Sync punches**
remains available for a manual retry.

## Monitoring and permissions

`devices:read` grants access to the device inventory, mappings, punch logs, sync history, and
monitoring view. `devices:manage` is required to register or disable devices, create mappings,
probe registered TCP endpoints, and synchronize queued punches. Server-side checks are
authoritative.

Push device connectivity is based on the time of its most recent authenticated upload;
running a push receiver check does not create a device heartbeat. Devices seen within the configured stale timeout appear online. TCP probe results apply only
to the explicitly configured private address and port. The monitoring page refreshes every
30 seconds and displays a device disconnect or synchronization error in `lastError`.

The API starts automatic punch and health jobs at process startup. Configure intervals with:

- `DEVICE_AUTO_SYNC_INTERVAL_MS` — pending-punch retry interval (default 30 seconds).
- `DEVICE_HEALTH_INTERVAL_MS` — registered-device health-check interval (default 60 seconds).
- `DEVICE_STALE_AFTER_MS` — push-device inactivity timeout (default 15 minutes).

## Limitations

No manufacturer-specific polling, face matching, biometric template storage, offline device
queue, or time-zone configuration is included. Integration with a specific terminal requires
its supported SDK/protocol, network configuration, and vendor documentation.
