import assert from "node:assert/strict";
import { test } from "node:test";
import jwt from "jsonwebtoken";
import { defaultRoles, permissionCatalog } from "../src/modules/roles/permission-catalog";
import { newPasswordSchema } from "../src/utils/password";

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = "mysql://test:test@localhost:3306/test";
process.env.ACCESS_TOKEN_SECRET = "stage-two-test-secret-that-is-long-enough";

const authTokens: typeof import("../src/modules/auth/auth.service") =
  require("../src/modules/auth/auth.service");

test("refresh tokens are random and stored as fixed-length SHA-256 digests", () => {
  const first = authTokens.createRefreshToken();
  const second = authTokens.createRefreshToken();

  assert.notEqual(first, second);
  assert.match(authTokens.hashRefreshToken(first), /^[a-f0-9]{64}$/);
  assert.equal(authTokens.hashRefreshToken(first), authTokens.hashRefreshToken(first));
});

test("access tokens are signed for the expected audience and session", () => {
  const token = authTokens.createAccessToken("user-id", "session-id");
  const claims = jwt.verify(token, process.env.ACCESS_TOKEN_SECRET as string, {
    algorithms: ["HS256"],
    issuer: "employee-attendance-api",
    audience: "employee-attendance-web"
  });

  assert.equal(typeof claims, "object");
  if (typeof claims === "string") {
    throw new Error("JWT payload should be an object.");
  }
  assert.equal(claims.sub, "user-id");
  assert.equal(claims.sid, "session-id");
  assert.equal(claims.type, "access");
});

test("seeded roles use known permissions and employee roles cannot access global dashboards", () => {
  const knownPermissions = new Set(permissionCatalog.map(({ key }) => key));
  const superAdmin = defaultRoles.find(({ name }) => name === "Super Admin");
  const employee = defaultRoles.find(({ name }) => name === "Employee");

  assert.ok(superAdmin);
  assert.ok(employee);
  assert.equal(superAdmin.permissions.length, knownPermissions.size);
  for (const role of defaultRoles) {
    for (const permission of role.permissions) {
      assert.ok(knownPermissions.has(permission), `${role.name} references unknown permission ${permission}`);
    }
  }
  assert.ok(!employee.permissions.includes("dashboard:read"));
  assert.ok(!employee.permissions.includes("users:read"));
  assert.ok(employee.permissions.includes("attendance:read:self"));
  assert.ok(employee.permissions.includes("leave:request:self"));
  assert.ok(employee.permissions.includes("shifts:read:self"));
  assert.ok(employee.permissions.includes("payroll:read:self"));
  assert.ok(employee.permissions.includes("notifications:read:self"));
  assert.ok(!employee.permissions.includes("payroll:read"));
  assert.ok(!employee.permissions.includes("notifications:read"));
  assert.ok(!employee.permissions.includes("employees:qr:read"));
  const hrAdmin = defaultRoles.find(({ name }) => name === "HR Admin");
  assert.ok(hrAdmin?.permissions.includes("payroll:reconcile"));
  assert.ok(hrAdmin?.permissions.includes("notifications:manage"));
  assert.ok(hrAdmin?.permissions.includes("audit:read"));
});

test("new passwords meet the minimum and bcrypt byte-length limits", () => {
  assert.equal(newPasswordSchema.safeParse("a-secure-password").success, true);
  assert.equal(newPasswordSchema.safeParse("a".repeat(73)).success, false);
  assert.equal(newPasswordSchema.safeParse("😀".repeat(18)).success, true);
  assert.equal(newPasswordSchema.safeParse("😀".repeat(19)).success, false);
});
