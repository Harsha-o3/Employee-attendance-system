const assert = require("node:assert/strict");
const test = require("node:test");
const { isPrivateDeviceAddress, parsePunchBatch } = require("../dist/index.js");

test("accepts only RFC1918 IPv4 addresses for TCP device probes", () => {
  for (const address of ["10.0.0.1", "172.16.0.1", "172.31.255.254", "192.168.1.50"]) {
    assert.equal(isPrivateDeviceAddress(address), true);
  }
  for (const address of ["8.8.8.8", "172.32.0.1", "127.0.0.1", "169.254.1.1", "::1", "192.168.1"]) {
    assert.equal(isPrivateDeviceAddress(address), false);
  }
});

test("normalizes punch batches and defaults the direction", () => {
  const punches = parsePunchBatch([{
    deviceUserId: "  user-17 ",
    punchKey: "  punch-1 ",
    punchedAt: "2026-03-20T08:30:00+05:30",
    raw: "preserved"
  }]);

  assert.equal(punches[0].deviceUserId, "user-17");
  assert.equal(punches[0].punchKey, "punch-1");
  assert.equal(punches[0].punchedAt, "2026-03-20T03:00:00.000Z");
  assert.equal(punches[0].direction, "UNKNOWN");
  assert.equal(punches[0].rawPayload.raw, "preserved");
});

test("rejects malformed or oversized punch batches", () => {
  assert.throws(() => parsePunchBatch({}), /array/);
  assert.throws(() => parsePunchBatch(new Array(1001).fill({})), /at most 1000/);
  assert.throws(() => parsePunchBatch([{ deviceUserId: " ", punchKey: "k", punchedAt: "2026-01-01" }]), /user ID/);
  assert.throws(() => parsePunchBatch([{ deviceUserId: "u", punchKey: "k", punchedAt: "not-a-date" }]), /timestamp/);
  assert.throws(() => parsePunchBatch([{ deviceUserId: "u", punchKey: "k", punchedAt: "2026-01-01", direction: "SIDEWAYS" }]), /direction/);
});
