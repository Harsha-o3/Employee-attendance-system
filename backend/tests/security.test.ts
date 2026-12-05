import assert from "node:assert/strict";
import { test } from "node:test";
import type { Request, Response } from "express";
import { environmentSchema } from "../src/config/environment-schema";
import { errorMiddleware } from "../src/middleware/error.middleware";
import { HttpError } from "../src/utils/http-error";

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = "mysql://test:test@localhost:3306/test";
process.env.ACCESS_TOKEN_SECRET = "stage-eight-security-test-secret-long-enough";
process.env.CORS_ORIGIN = "http://localhost:3000";

test("production environment requires HTTPS and rejects example secrets", () => {
  const production = {
    NODE_ENV: "production",
    DATABASE_URL: "mysql://attendance:secret@mysql:3306/attendance",
    CORS_ORIGIN: "https://attendance.example.com",
    ACCESS_TOKEN_SECRET: "production-test-secret-with-at-least-thirty-two-characters",
    REFRESH_TOKEN_TTL_DAYS: "7"
  };
  assert.equal(environmentSchema.safeParse(production).success, true);
  assert.equal(environmentSchema.safeParse({ ...production, CORS_ORIGIN: "http://attendance.example.com" }).success, false);
  assert.equal(environmentSchema.safeParse({ ...production, ACCESS_TOKEN_SECRET: "replace_with_a_random_secret_at_least_32_characters" }).success, false);
  assert.equal(environmentSchema.safeParse({ ...production, CORS_ORIGIN: "https://attendance.example.com/" }).success, false);
  assert.equal(environmentSchema.safeParse({ ...production, DATABASE_URL: "not-a-url" }).success, false);
  assert.equal(environmentSchema.safeParse({ ...production, CORS_ORIGIN: "not-a-url" }).success, false);
});

test("state-changing requests reject untrusted origins", () => {
  const { requireTrustedOrigin } = require("../src/middleware/trusted-origin.middleware") as typeof import("../src/middleware/trusted-origin.middleware");
  let receivedError: unknown;
  const response = {} as Response;
  const next = (error?: unknown) => { receivedError = error; };

  requireTrustedOrigin(
    { get: () => "https://untrusted.example" } as unknown as Request,
    response,
    next
  );
  assert.ok(receivedError instanceof HttpError);
  assert.equal(receivedError.statusCode, 403);

  receivedError = undefined;
  requireTrustedOrigin(
    { get: () => "http://localhost:3000" } as unknown as Request,
    response,
    next
  );
  assert.equal(receivedError, undefined);
});

test("malformed and oversized JSON receive client errors without leaking internals", () => {
  const cases = [
    { type: "entity.parse.failed", status: 400, code: "INVALID_JSON" },
    { type: "entity.too.large", status: 413, code: "PAYLOAD_TOO_LARGE" }
  ];
  for (const testCase of cases) {
    let responseStatus = 0;
    let responseBody: unknown;
    const response = {
      headersSent: false,
      status(code: number) { responseStatus = code; return this; },
      json(body: unknown) { responseBody = body; return this; }
    } as unknown as Response;
    errorMiddleware(
      { type: testCase.type, internalDetail: "must-not-be-returned" } as Error,
      {} as Request,
      response,
      () => undefined
    );
    assert.equal(responseStatus, testCase.status);
    assert.equal(JSON.stringify(responseBody).includes("must-not-be-returned"), false);
    assert.equal((responseBody as { error: { code: string } }).error.code, testCase.code);
  }
});

test("unexpected errors return a generic server message", () => {
  let responseStatus = 0;
  let responseBody: unknown;
  const response = {
    headersSent: false,
    status(code: number) { responseStatus = code; return this; },
    json(body: unknown) { responseBody = body; return this; }
  } as unknown as Response;
  const originalError = console.error;
  console.error = () => undefined;
  try {
    errorMiddleware(
      new Error("database password must not be sent to clients"),
      {} as Request,
      response,
      () => undefined
    );
  } finally {
    console.error = originalError;
  }
  assert.equal(responseStatus, 500);
  assert.equal(JSON.stringify(responseBody).includes("database password"), false);
});

test("audit resource paths redact record identifiers and never retain query values", () => {
  const { auditResource } = require("../src/middleware/audit.middleware") as typeof import("../src/middleware/audit.middleware");
  assert.equal(auditResource("/api/users/cj6m8k4z70000abc123456789/roles"), "/api/users/:id/roles");
  assert.equal(auditResource("/api/auth/reset?token=must-not-be-recorded"), "/api/auth/reset");
});
