import assert from "node:assert/strict";
import { test } from "node:test";
import bcrypt from "bcryptjs";
import { prisma } from "../src/config/database";
import { checkDeviceHealth } from "../src/jobs/device-health.job";

const apiUrl = (process.env.PHASE1_API_URL ?? "http://localhost:4000").replace(/\/+$/, "");
const webOrigin = process.env.PHASE1_WEB_ORIGIN ?? "http://localhost:3000";
const adminEmail = process.env.BOOTSTRAP_ADMIN_EMAIL ?? "admin@example.com";
const adminPassword = process.env.BOOTSTRAP_ADMIN_PASSWORD;

type ApiResult = {
  response: Response;
  body: unknown;
  cookie: string;
};

function setCookies(response: Response): string {
  const getSetCookie = (response.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie;
  if (!getSetCookie) return "";
  return getSetCookie.call(response.headers).map((cookie) => cookie.split(";")[0]).join("; ");
}

async function request(
  path: string,
  options: { method?: string; cookie?: string; body?: unknown; headers?: Record<string, string> } = {}
): Promise<ApiResult> {
  const response = await fetch(`${apiUrl}${path}`, {
    method: options.method ?? "GET",
    headers: {
      Origin: webOrigin,
      ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(options.cookie ? { Cookie: options.cookie } : {}),
      ...options.headers
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: AbortSignal.timeout(15000)
  });
  const contentType = response.headers.get("content-type") ?? "";
  const body = contentType.includes("application/json") ? await response.json() : await response.text();
  return { response, body, cookie: setCookies(response) };
}

async function login(email: string, password: string): Promise<string> {
  const result = await request("/api/auth/login", {
    method: "POST",
    body: { email, password }
  });
  assert.equal(result.response.status, 200, `Login failed for ${email}: ${JSON.stringify(result.body)}`);
  assert.ok(result.cookie.includes("attendance_access="), "Login did not return an access cookie.");
  return result.cookie;
}

function requireData(result: ApiResult): unknown {
  assert.ok(result.response.ok, `${result.response.status}: ${JSON.stringify(result.body)}`);
  return (result.body as { data: unknown }).data;
}

test("Phase 1: live database operations, permissions, modules, and concurrent users", async () => {
  assert.ok(adminPassword, "BOOTSTRAP_ADMIN_PASSWORD must be set before running Phase 1 integration tests.");

  const suffix = `${Date.now()}-${process.pid}`;
  const employeeEmail = `phase1-employee-${suffix}@example.com`;
  const employeePassword = "Phase1Employee@123456";
  const concurrentPassword = "Phase1Concurrent@123456";
  const tempIds: {
    departmentId?: string;
    employeeId?: string;
    otherEmployeeId?: string;
    leaveTypeId?: string;
    shiftId?: string;
    nextShiftId?: string;
    deviceId?: string;
    leaveRequestId?: string;
    recruitmentCandidateId?: string;
    overtimeRequestId?: string;
    calendarDate?: string;
    payrollMonthClosed?: boolean;
    payrollReconciled?: boolean;
    userIds: string[];
  } = { userIds: [] };

  try {
    const adminCookie = await login(adminEmail, adminPassword);

    const rolesResult = await request("/api/roles", { cookie: adminCookie });
    const roles = requireData(rolesResult) as Array<{ id: string; name: string }>;
    const employeeRole = roles.find((role) => role.name === "Employee");
    assert.ok(employeeRole, "Employee role was not seeded.");

    const userResult = await request("/api/users", {
      method: "POST",
      cookie: adminCookie,
      body: {
        email: employeeEmail,
        fullName: "Phase 1 Employee",
        password: employeePassword,
        roleIds: [employeeRole.id]
      }
    });
    const employeeUser = requireData(userResult) as { id: string };
    tempIds.userIds.push(employeeUser.id);

    const employeeCookie = await login(employeeEmail, employeePassword);
    assert.equal((await request("/api/self-service/attendance?month=2026-12", { cookie: employeeCookie })).response.status, 403);
    const deniedDashboard = await request("/api/dashboard/overview", { cookie: employeeCookie });
    assert.equal(deniedDashboard.response.status, 403);
    const deniedUsers = await request("/api/users", { cookie: employeeCookie });
    assert.equal(deniedUsers.response.status, 403);
    const deniedPayroll = await request("/api/payroll/monthly?month=2026-12", { cookie: employeeCookie });
    assert.equal(deniedPayroll.response.status, 403);
    assert.equal((await request("/api/audit-logs", { cookie: employeeCookie })).response.status, 403);
    assert.equal((await request("/api/recruitment/candidates", { cookie: employeeCookie })).response.status, 403);

    const recruitmentCandidate = await prisma.recruitmentCandidate.create({
      data: {
        sourceSerial: 999999,
        fullName: "Phase 1 Recruitment Candidate",
        joiningStatus: "YET_TO_JOIN",
        sourceJoiningStatus: "Yet to join"
      },
      select: { id: true }
    });
    tempIds.recruitmentCandidateId = recruitmentCandidate.id;
    const recruitmentList = await request("/api/recruitment/candidates?search=Phase%201%20Recruitment", {
      cookie: adminCookie
    });
    assert.equal(recruitmentList.response.status, 200);
    const recruitmentItems = (requireData(recruitmentList) as {
      items: Array<{ sourceSerial: number; joiningStatus: string }>;
      meta: { total: number };
    });
    assert.equal(recruitmentItems.meta.total, 1);
    assert.equal(recruitmentItems.items[0].sourceSerial, 999999);
    assert.equal(recruitmentItems.items[0].joiningStatus, "YET_TO_JOIN");

    const dashboard = await request("/api/dashboard/overview", { cookie: adminCookie });
    assert.equal(dashboard.response.status, 200);
    const dashboardSummary = (requireData(dashboard) as {
      summary: { exitedEmployeeCount: number };
    }).summary;
    const exitedEmployeesBefore = dashboardSummary.exitedEmployeeCount;
    assert.ok(Number.isInteger(exitedEmployeesBefore));

    const department = await prisma.department.create({
      data: { name: `Phase1 Department ${suffix}` }
    });
    tempIds.departmentId = department.id;

    const employeeCreate = await request("/api/employees", {
      method: "POST",
      cookie: adminCookie,
      body: {
        employeeCode: `P1-${suffix}`,
        fullName: "Phase 1 Test Employee",
        email: `phase1-${suffix}@example.com`,
        phoneNumber: "9876543210",
        gender: "MALE",
        employmentCategory: "ON_ROLE",
        dateOfJoining: "2026-01-01",
        departmentId: department.id
      }
    });
    const employee = requireData(employeeCreate) as { id: string };
    tempIds.employeeId = employee.id;
    assert.equal(employeeCreate.response.status, 201);
    const employeeProfile = await request(`/api/employees/${employee.id}`, { cookie: adminCookie });
    assert.equal(employeeProfile.response.status, 200);
    assert.equal((requireData(employeeProfile) as { employmentStatus: string }).employmentStatus, "ACTIVE");
    const employeeLink = await request(`/api/users/${employeeUser.id}/employee`, {
      method: "PATCH",
      cookie: adminCookie,
      body: { employeeId: employee.id }
    });
    assert.equal(employeeLink.response.status, 200);
    assert.equal((requireData(employeeLink) as { employee: { id: string } }).employee.id, employee.id);
    const otherEmployee = await prisma.employee.create({
      data: {
        employeeCode: `P1X-${suffix}`,
        fullName: "Phase 1 Other Employee",
        gender: "FEMALE",
        employmentCategory: "OFF_ROLE",
        employmentStatus: "INACTIVE"
      }
    });
    tempIds.otherEmployeeId = otherEmployee.id;
    const publicQrLookup = await request(`/api/employees/qr-public?code=P1-${suffix}`);
    const publicQrEmployee = requireData(publicQrLookup) as Record<string, unknown>;
    assert.equal(publicQrLookup.response.status, 200);
    assert.equal(publicQrLookup.response.headers.get("cache-control"), "no-store");
    assert.deepEqual(Object.keys(publicQrEmployee).sort(), ["department", "employeeCode", "fullName"]);
    assert.equal(publicQrEmployee.employeeCode, `P1-${suffix}`);
    assert.equal((await request(`/api/employees/qr-public?code=missing-${suffix}`)).response.status, 404);
    assert.equal((await request(`/api/employees/qr-attendance?code=P1-${suffix}&month=2026-12`)).response.status, 401);
    const qrAttendance = await request(`/api/employees/qr-attendance?code=P1-${suffix}&month=2026-12`, { cookie: adminCookie });
    const employeeQrAttendance = requireData(qrAttendance) as { employee: { employeeCode: string }; month: string; records: unknown[] };
    assert.equal(qrAttendance.response.status, 200);
    assert.equal(employeeQrAttendance.employee.employeeCode, `P1-${suffix}`);
    assert.equal(employeeQrAttendance.month, "2026-12");
    assert.deepEqual(employeeQrAttendance.records, []);
    assert.equal((await request(`/api/employees/qr-attendance?code=P1-${suffix}&month=2026-99`, { cookie: adminCookie })).response.status, 400);
    assert.equal((await request(`/api/employees/qr-attendance?code=P1-${suffix}&month=2026-12`, { cookie: employeeCookie })).response.status, 403);
    const otherEmployeeNotification = await prisma.automationNotification.create({
      data: {
        type: "PHASE1_SCOPE_TEST",
        title: "Other employee alert",
        message: "Must not appear in another employee's notification list.",
        employeeId: otherEmployee.id,
        dedupeKey: `phase1-notification-${suffix}`
      }
    });
    const qrLookup = await request(`/api/employees/qr-lookup?code=P1-${suffix}`, { cookie: adminCookie });
    const qrEmployee = requireData(qrLookup) as Record<string, unknown>;
    assert.equal(qrLookup.response.status, 200);
    assert.equal(qrEmployee.employeeCode, `P1-${suffix}`);
    assert.equal("email" in qrEmployee, false);
    assert.equal("monthlyBaseSalary" in qrEmployee, false);
    assert.equal((await request(`/api/employees/qr-lookup?code=P1-${suffix}`, { cookie: employeeCookie })).response.status, 403);
    const ownAttendance = await request(`/api/self-service/attendance?month=2026-12&employeeId=${otherEmployee.id}`, { cookie: employeeCookie });
    assert.equal(ownAttendance.response.status, 200);
    assert.ok(((requireData(ownAttendance) as { records: Array<{ employeeId: string }> }).records)
      .every((record) => record.employeeId === employee.id));
    assert.equal((await request("/api/self-service/leave", { cookie: employeeCookie })).response.status, 200);
    assert.equal((await request("/api/notifications", { cookie: employeeCookie })).response.status, 403);
    const ownNotifications = await request("/api/self-service/notifications?unread=true", { cookie: employeeCookie });
    assert.equal(ownNotifications.response.status, 200);
    assert.ok(!JSON.stringify(requireData(ownNotifications)).includes(otherEmployeeNotification.id));
    assert.equal((await request(`/api/self-service/notifications/${otherEmployeeNotification.id}/read`, {
      method: "PATCH",
      cookie: employeeCookie,
      body: {}
    })).response.status, 404);
    const salaryUpdate = await request(`/api/payroll/employees/${employee.id}/salary`, {
      method: "PATCH",
      cookie: adminCookie,
      body: { monthlyBaseSalary: 31000 }
    });
    assert.equal(salaryUpdate.response.status, 200);

    const employeeRead = await request(`/api/employees/${employee.id}`, { cookie: adminCookie });
    assert.equal(employeeRead.response.status, 200);
    assert.equal("monthlyBaseSalary" in (requireData(employeeRead) as object), false, "Employee profile must not expose payroll salary.");

    const shiftCreate = await request("/api/shifts", {
      method: "POST",
      cookie: adminCookie,
      body: {
        name: `Phase1 Shift ${suffix}`,
        code: `P1S${suffix.slice(-8)}`,
        startTime: "09:00",
        endTime: "18:00",
        breakMinutes: 60,
        graceMinutes: 15,
        color: "#2563eb"
      }
    });
    const shift = requireData(shiftCreate) as { id: string };
    tempIds.shiftId = shift.id;

    const assignment = await request("/api/shifts/assignments", {
      method: "POST",
      cookie: adminCookie,
      body: {
        employeeId: employee.id,
        shiftId: shift.id,
        effectiveFrom: "2026-12-01",
        effectiveTo: null,
        reason: "Phase 1 integration test"
      }
    });
    assert.equal(assignment.response.status, 201);

    const nextShiftCreate = await request("/api/shifts", {
      method: "POST",
      cookie: adminCookie,
      body: {
        name: `Phase1 Next Shift ${suffix}`,
        code: `P1N${suffix.slice(-8)}`,
        startTime: "10:00",
        endTime: "19:00",
        breakMinutes: 60,
        graceMinutes: 10,
        color: "#16a34a"
      }
    });
    const nextShift = requireData(nextShiftCreate) as { id: string };
    tempIds.nextShiftId = nextShift.id;
    const shiftChange = await request("/api/shifts/assignments", {
      method: "POST",
      cookie: adminCookie,
      body: {
        employeeId: employee.id,
        shiftId: nextShift.id,
        effectiveFrom: "2026-12-10",
        effectiveTo: null,
        reason: "Phase 1 shift change test"
      }
    });
    assert.equal(shiftChange.response.status, 201);
    const shiftHistory = await request(`/api/shifts/history?search=P1-${suffix}`, { cookie: adminCookie });
    const shiftHistoryItems = requireData(shiftHistory) as Array<{
      previousShift: { id: string } | null;
      newShift: { id: string };
      reason: string;
    }>;
    assert.ok(shiftHistoryItems.some((item) =>
      item.previousShift?.id === shift.id &&
      item.newShift.id === nextShift.id &&
      item.reason === "Phase 1 shift change test"
    ));

    const attendance = await request("/api/attendance/records", {
      method: "POST",
      cookie: adminCookie,
      body: {
        employeeId: employee.id,
        attendanceDate: "2026-12-05",
        status: "PRESENT",
        checkIn: "2026-12-05T09:20:00.000Z",
        checkOut: "2026-12-05T18:15:00.000Z",
        correctionReason: "Phase 1 accuracy test"
      }
    });
    const attendanceRecord = requireData(attendance) as {
      workedMinutes: number;
      lateMinutes: number;
      overtimeMinutes: number;
    };
    assert.equal(attendanceRecord.workedMinutes, 475);
    assert.equal(attendanceRecord.lateMinutes, 5);
    assert.equal(attendanceRecord.overtimeMinutes, 15);

    for (const [attendanceDate, status] of [
      ["2026-12-06", "ABSENT"],
      ["2026-12-07", "HALF_DAY"],
      ["2026-12-08", "LATE"]
    ] as const) {
      const attendanceResult = await request("/api/attendance/records", {
        method: "POST",
        cookie: adminCookie,
        body: { employeeId: employee.id, attendanceDate, status }
      });
      assert.equal(attendanceResult.response.status, 200);
      assert.equal("monthlyBaseSalary" in ((requireData(attendanceResult) as { employee: object }).employee), false);
    }

    await request("/api/attendance/working-days", {
      method: "POST",
      cookie: adminCookie,
      body: { calendarDate: "2026-12-25", dayType: "HOLIDAY", name: "Phase 1 Test Holiday" }
    }).then((result) => assert.equal(result.response.status, 200));
    tempIds.calendarDate = "2026-12-25";

    const monthly = await request("/api/attendance/monthly?month=2026-12", { cookie: adminCookie });
    assert.equal(monthly.response.status, 200);
    const monthlyEmployee = (requireData(monthly) as {
      monthData: Array<{ employee: { id: string }; totals: { absent: number } }>;
    }).monthData.find(({ employee: item }) => item.id === employee.id);
    assert.equal(monthlyEmployee?.totals.absent, 1);
    assert.equal((await prisma.employee.findUnique({
      where: { id: employee.id },
      select: { employmentStatus: true }
    }))?.employmentStatus, "ACTIVE");

    const leaveTypeCreate = await request("/api/leave/types", {
      method: "POST",
      cookie: adminCookie,
      body: {
        name: `Phase1 Leave ${suffix}`,
        code: `P1L${suffix.slice(-8)}`,
        annualAllowance: 12,
        carryForwardLimit: 0,
        isPaid: true,
        isActive: true
      }
    });
    const leaveType = requireData(leaveTypeCreate) as { id: string };
    tempIds.leaveTypeId = leaveType.id;

    const selfLeave = await request("/api/self-service/leave", {
      method: "POST",
      cookie: employeeCookie,
      body: {
        employeeId: otherEmployee.id,
        leaveTypeId: leaveType.id,
        startDate: "2026-12-30",
        endDate: "2026-12-31",
        reason: "Personal leave request"
      }
    });
    assert.equal(selfLeave.response.status, 201);
    const selfLeaveData = requireData(selfLeave) as { id: string; employeeId: string };
    assert.equal(selfLeaveData.employeeId, employee.id, "Self-service must ignore caller-supplied employee IDs.");
    const selfLeaveCancel = await request(`/api/self-service/leave/${selfLeaveData.id}/cancel`, {
      method: "PATCH",
      cookie: employeeCookie,
      body: {}
    });
    assert.equal(selfLeaveCancel.response.status, 200);

    const leaveCreate = await request("/api/leave/requests", {
      method: "POST",
      cookie: adminCookie,
      body: {
        employeeId: employee.id,
        leaveTypeId: leaveType.id,
        startDate: "2026-12-28",
        endDate: "2026-12-29",
        reason: "Phase 1 leave test"
      }
    });
    const leaveRequest = requireData(leaveCreate) as { id: string; totalDays: number };
    tempIds.leaveRequestId = leaveRequest.id;
    assert.equal(Number(leaveRequest.totalDays), 2);

    const leaveApprove = await request(`/api/leave/requests/${leaveRequest.id}/status`, {
      method: "PATCH",
      cookie: adminCookie,
      body: { status: "APPROVED", reviewNote: "Approved in integration test" }
    });
    assert.equal(leaveApprove.response.status, 200);
    const monthlyAfterLeave = await request("/api/attendance/monthly?month=2026-12", { cookie: adminCookie });
    const leaveSummary = (requireData(monthlyAfterLeave) as {
      monthData: Array<{
        employee: { id: string };
        totals: { leave: number };
        daily: Array<{ date: string; record: { status: string } | null }>;
      }>;
    }).monthData.find(({ employee: item }) => item.id === employee.id);
    assert.equal(leaveSummary?.totals.leave, 2);
    assert.equal(leaveSummary?.daily.find(({ date }) => date === "2026-12-28")?.record?.status, "ON_LEAVE");
    assert.equal(leaveSummary?.daily.find(({ date }) => date === "2026-12-29")?.record?.status, "ON_LEAVE");
    const ownAlertsAfterLeave = await request("/api/self-service/notifications?unread=true", { cookie: employeeCookie });
    assert.equal(ownAlertsAfterLeave.response.status, 200);
    const ownAlertItems = requireData(ownAlertsAfterLeave) as Array<{ id: string; employeeId: string }>;
    assert.ok(ownAlertItems.some((item) => item.employeeId === employee.id));
    const ownAlert = ownAlertItems[0];
    assert.ok(ownAlert);
    assert.equal((await request(`/api/self-service/notifications/${ownAlert.id}/read`, {
      method: "PATCH",
      cookie: employeeCookie,
      body: {}
    })).response.status, 200);
    const employeeUnreadAfterRead = await request("/api/self-service/notifications?unread=true", { cookie: employeeCookie });
    assert.ok(!(requireData(employeeUnreadAfterRead) as Array<{ id: string }>).some(({ id }) => id === ownAlert.id));
    const adminAlerts = await request("/api/notifications?unread=true", { cookie: adminCookie });
    assert.equal(adminAlerts.response.status, 200);
    const adminAlert = (requireData(adminAlerts) as Array<{ id: string; isRead: boolean }>)
      .find(({ id }) => id === ownAlert.id);
    assert.equal(adminAlert?.isRead, false, "One user's read state must not mark the alert read for another account.");

    const overtimeCreate = await request("/api/overtime/requests", {
      method: "POST",
      cookie: adminCookie,
      body: {
        employeeId: employee.id,
        overtimeDate: "2026-12-30",
        startTime: "2026-12-30T18:00:00.000Z",
        endTime: "2026-12-30T21:30:00.000Z",
        reason: "Phase 1 overtime test",
        breakMinutes: 30
      }
    });
    const overtime = requireData(overtimeCreate) as { id: string; requestedMinutes: number };
    tempIds.overtimeRequestId = overtime.id;
    assert.equal(overtime.requestedMinutes, 180);

    const overtimeApprove = await request(`/api/overtime/requests/${overtime.id}/status`, {
      method: "PATCH",
      cookie: adminCookie,
      body: { status: "APPROVED", approvedMinutes: 180, multiplier: 1.5 }
    });
    assert.equal(overtimeApprove.response.status, 200);

    const payrollPending = await request("/api/payroll/monthly?month=2026-12", { cookie: adminCookie });
    assert.equal(payrollPending.response.status, 200);
    const payrollPendingData = requireData(payrollPending) as {
      approvalStatus: string;
      payrollReady: boolean;
      rows: Array<{ employeeId: string; lopDays: number; overtimePay: number | null }>;
    };
    assert.equal(payrollPendingData.approvalStatus, "PENDING_ATTENDANCE_CLOSE");
    assert.equal(payrollPendingData.payrollReady, false);
    assert.equal((await request("/api/payroll/reconciliation", {
      method: "POST",
      cookie: adminCookie,
      body: { month: "2026-12" }
    })).response.status, 409);
    const ownPayrollPending = await request(`/api/self-service/payroll?month=2026-12&employeeId=${otherEmployee.id}`, { cookie: employeeCookie });
    assert.equal(ownPayrollPending.response.status, 200);
    assert.equal((requireData(ownPayrollPending) as { approvalStatus: string; summary: unknown }).summary, null);
    const payrollRow = payrollPendingData.rows.find((row) => row.employeeId === employee.id);
    assert.ok(payrollRow);
    assert.equal(payrollRow.lopDays, 2);
    assert.equal(payrollRow.overtimePay, 562.5);
    const attendanceExportPending = await request("/api/payroll/attendance/export?month=2026-12", { cookie: adminCookie });
    assert.equal(attendanceExportPending.response.status, 409);

    const deviceCreate = await request("/api/devices", {
      method: "POST",
      cookie: adminCookie,
      body: {
        code: `P1-D-${suffix.slice(-8)}`,
        name: `Phase1 Device ${suffix}`,
        manufacturer: "Test Manufacturer",
        model: "P1",
        serialNumber: `P1-${suffix}`,
        adapterType: "PUSH_API",
        host: "192.168.10.20"
      }
    });
    const devicePayload = requireData(deviceCreate) as {
      device: { id: string };
      integrationKey: string;
    };
    tempIds.deviceId = devicePayload.device.id;

    const mapping = await request(`/api/devices/${devicePayload.device.id}/mappings/P1-DEVICE-USER`, {
      method: "PUT",
      cookie: adminCookie,
      body: { employeeId: employee.id }
    });
    assert.equal(mapping.response.status, 200);

    const punchBody = {
      punches: [{
        deviceUserId: "P1-DEVICE-USER",
        punchKey: `P1-PUNCH-${suffix}`,
        punchedAt: "2026-12-05T09:10:00.000Z",
        direction: "IN"
      }]
    };
    const ingestHeaders = { "X-Device-Integration-Key": devicePayload.integrationKey };
    const firstPunch = await request(`/api/devices/ingest/${devicePayload.device.id}/punches`, {
      method: "POST",
      body: punchBody,
      headers: ingestHeaders
    });
    assert.equal(firstPunch.response.status, 202);
    assert.equal((requireData(firstPunch) as { automaticSync: { processed: number } }).automaticSync.processed, 1);
    const duplicatePunch = await request(`/api/devices/ingest/${devicePayload.device.id}/punches`, {
      method: "POST",
      body: punchBody,
      headers: ingestHeaders
    });
    assert.equal(duplicatePunch.response.status, 202);
    assert.equal((requireData(duplicatePunch) as { duplicates: number }).duplicates, 1);
    assert.equal(await prisma.devicePunchLog.count({
      where: { deviceId: devicePayload.device.id, punchKey: punchBody.punches[0].punchKey }
    }), 1, "The duplicate punch must not create another punch-log event.");

    await prisma.attendanceDevice.update({
      where: { id: devicePayload.device.id },
      data: { lastSeenAt: new Date(0), lastError: null }
    });
    await checkDeviceHealth(devicePayload.device.id);
    const monitoring = await request("/api/devices/monitoring", { cookie: adminCookie });
    const monitoredDevice = (requireData(monitoring) as Array<{
      id: string;
      connectivity: string;
      lastError: string | null;
    }>).find(({ id }) => id === devicePayload.device.id);
    assert.equal(monitoredDevice?.connectivity, "STALE");
    assert.match(monitoredDevice?.lastError ?? "", /Device disconnected/);

    await prisma.devicePunchLog.create({
      data: {
        deviceId: devicePayload.device.id,
        deviceUserId: "P1-DEVICE-USER",
        employeeId: employee.id,
        punchKey: `P1-RECONNECT-${suffix}`,
        punchedAt: new Date("2026-12-05T18:30:00.000Z"),
        direction: "OUT",
        status: "PENDING"
      }
    });
    await prisma.attendanceDevice.update({
      where: { id: devicePayload.device.id },
      data: { lastSeenAt: new Date() }
    });

    const sync = await request(`/api/devices/${devicePayload.device.id}/sync`, {
      method: "POST",
      cookie: adminCookie,
      body: {}
    });
    assert.equal(sync.response.status, 200);
    assert.equal((requireData(sync) as { processed: number }).processed, 1);
    const recoveredPunch = await prisma.devicePunchLog.findUnique({
      where: { deviceId_punchKey: { deviceId: devicePayload.device.id, punchKey: `P1-RECONNECT-${suffix}` } }
    });
    assert.equal(recoveredPunch?.status, "PROCESSED");
    assert.equal((await prisma.attendanceDevice.findUnique({
      where: { id: devicePayload.device.id },
      select: { lastError: true }
    }))?.lastError, null);

    for (const path of [
      "/api/reports/analytics",
      "/api/reports/attendance",
      "/api/reports/exits",
      "/api/reports/shifts",
      "/api/reports/manpower",
      "/api/reports/workforce-intelligence"
    ]) {
      assert.equal((await request(path, { cookie: adminCookie })).response.status, 200);
    }
    const exportResult = await request("/api/reports/attendance/export?format=xlsx&month=2026-12", { cookie: adminCookie });
    assert.equal(exportResult.response.status, 200);

    const monthClose = await request("/api/attendance/close-month", {
      method: "POST",
      cookie: adminCookie,
      body: { month: "2026-12" }
    });
    assert.equal(monthClose.response.status, 200);
    const closedMonth = requireData(monthClose) as { month: string; recordCount: number };
    assert.match(closedMonth.month, /^2026-12/);
    assert.ok(closedMonth.recordCount >= 6);
    tempIds.payrollMonthClosed = true;
    const closedAttendance = await request("/api/attendance/monthly?month=2026-12", { cookie: adminCookie });
    const closedEmployee = (requireData(closedAttendance) as {
      monthData: Array<{ employee: { id: string }; totals: { absent: number; leave: number } }>;
    }).monthData.find(({ employee: item }) => item.id === employee.id);
    assert.equal(closedEmployee?.totals.absent, 1);
    assert.equal(closedEmployee?.totals.leave, 2);
    const payrollReady = await request("/api/payroll/monthly?month=2026-12", { cookie: adminCookie });
    const payrollReadyData = requireData(payrollReady) as {
      payrollReady: boolean;
      reconciliation: { status: string; canReconcile: boolean };
    };
    assert.equal(payrollReadyData.payrollReady, true);
    assert.equal(payrollReadyData.reconciliation.status, "NOT_RECONCILED");
    assert.equal(payrollReadyData.reconciliation.canReconcile, true);
    assert.equal((await request("/api/payroll/monthly/export?month=2026-12", { cookie: adminCookie })).response.status, 409);
    const reconcile = await request("/api/payroll/reconciliation", {
      method: "POST",
      cookie: adminCookie,
      body: { month: "2026-12" }
    });
    assert.equal(reconcile.response.status, 200, JSON.stringify(reconcile.body));
    tempIds.payrollReconciled = true;
    const salaryChange = await request(`/api/payroll/employees/${employee.id}/salary`, {
      method: "PATCH",
      cookie: adminCookie,
      body: { monthlyBaseSalary: 32000 }
    });
    assert.equal(salaryChange.response.status, 200);
    const stalePayroll = await request("/api/payroll/monthly?month=2026-12", { cookie: adminCookie });
    assert.equal((requireData(stalePayroll) as { reconciliation: { status: string } }).reconciliation.status, "STALE");
    assert.equal((await request("/api/payroll/monthly/export?month=2026-12", { cookie: adminCookie })).response.status, 409);
    const restoreSalary = await request(`/api/payroll/employees/${employee.id}/salary`, {
      method: "PATCH",
      cookie: adminCookie,
      body: { monthlyBaseSalary: 31000 }
    });
    assert.equal(restoreSalary.response.status, 200);
    const payrollExport = await request("/api/payroll/monthly/export?month=2026-12", { cookie: adminCookie });
    assert.equal(payrollExport.response.status, 200);
    assert.match(payrollExport.response.headers.get("content-type") ?? "", /spreadsheetml/);
    const approvedAttendanceExport = await request("/api/payroll/attendance/export?month=2026-12", { cookie: adminCookie });
    assert.equal(approvedAttendanceExport.response.status, 200);
    const ownPayrollReady = await request(`/api/self-service/payroll?month=2026-12&employeeId=${otherEmployee.id}`, { cookie: employeeCookie });
    const ownSummary = (requireData(ownPayrollReady) as {
      summary: { employeeId: string; employeeCode: string; netPay: number };
    }).summary;
    assert.equal(ownSummary.employeeId, employee.id);
    assert.equal(ownSummary.employeeCode, `P1-${suffix}`);
    const ownPayrollPdf = await request("/api/self-service/payroll/export?month=2026-12&format=pdf", { cookie: employeeCookie });
    assert.equal(ownPayrollPdf.response.status, 200);
    assert.match(ownPayrollPdf.response.headers.get("content-type") ?? "", /application\/pdf/);

    const employeeExit = await request(`/api/employees/${employee.id}/status`, {
      method: "PATCH",
      cookie: adminCookie,
      body: {
        employmentStatus: "EXITED",
        exitDate: "2026-12-31",
        exitReason: "Phase 1 exit test"
      }
    });
    assert.equal(employeeExit.response.status, 200);
    assert.equal((requireData(employeeExit) as { employmentStatus: string }).employmentStatus, "EXITED");
    const dashboardAfterExit = await request("/api/dashboard/overview", { cookie: adminCookie });
    const exitedEmployeeCountAfter = (requireData(dashboardAfterExit) as {
      summary: { exitedEmployeeCount: number };
    }).summary.exitedEmployeeCount;
    assert.equal(exitedEmployeeCountAfter, exitedEmployeesBefore + 1);
    const exitHistory = await request(`/api/employees/exit-history?search=P1-${suffix}`, { cookie: adminCookie });
    const exitItems = (requireData(exitHistory) as {
      items: Array<{ reason: string; employee: { id: string } }>;
    }).items;
    assert.ok(exitItems.some((item) => item.employee.id === employee.id && item.reason === "Phase 1 exit test"));

    const auditSecret = `Phase1AuditBodyMustNotPersist-${suffix}`;
    const invalidMutation = await request("/api/users", {
      method: "POST",
      cookie: adminCookie,
      body: {
        email: `audit-${suffix}@example.com`,
        fullName: "Audit test",
        password: auditSecret,
        roleIds: []
      }
    });
    assert.equal(invalidMutation.response.status, 400);
    let auditRows: Array<{ action: string; resource: string; statusCode: number }> = [];
    for (let attempt = 0; attempt < 8; attempt++) {
      const auditResponse = await request("/api/audit-logs?page=1&pageSize=100", { cookie: adminCookie });
      assert.equal(auditResponse.response.status, 200);
      auditRows = (requireData(auditResponse) as { items: typeof auditRows }).items;
      if (auditRows.some((row) => row.action === "POST" && row.statusCode === 400)) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.ok(auditRows.some((row) => row.action === "POST" && row.statusCode === 400));
    assert.equal(JSON.stringify(auditRows).includes(auditSecret), false);

    const concurrentUsers: string[] = [];
    for (let index = 0; index < 8; index++) {
      const concurrentUser = await prisma.user.create({
        data: {
          email: `phase1-concurrent-${suffix}-${index}@example.com`,
          fullName: `Phase 1 Concurrent ${index}`,
          passwordHash: await bcrypt.hash(concurrentPassword, 4),
          roles: { create: [{ roleId: employeeRole.id }] }
        },
        select: { id: true, email: true }
      });
      concurrentUsers.push(concurrentUser.id);
      tempIds.userIds.push(concurrentUser.id);
    }

    const concurrentLogins = await Promise.all(
      concurrentUsers.map((_, index) => login(
        `phase1-concurrent-${suffix}-${index}@example.com`,
        concurrentPassword
      ))
    );
    assert.equal(concurrentLogins.length, 8);
    assert.ok(concurrentLogins.every((cookie) => cookie.includes("attendance_access=")));

    console.log("Integration checks passed: auth, employee self-service, QR lookup, scoped notifications, leave, attendance, shifts, payroll reconciliation, audit redaction, devices, reports, and concurrent logins.");
  } finally {
    try {
      await prisma.$transaction(async (transaction) => {
        if (tempIds.payrollMonthClosed) {
          if (tempIds.payrollReconciled) {
            await transaction.payrollReconciliation.deleteMany({
              where: { month: new Date("2026-12-01T00:00:00.000Z") }
            });
          }
          await transaction.attendanceMonthClose.deleteMany({
            where: { month: new Date("2026-12-01T00:00:00.000Z") }
          });
        }
        if (tempIds.userIds.length > 0) {
          await transaction.authSession.deleteMany({ where: { userId: { in: tempIds.userIds } } });
        }
        if (tempIds.recruitmentCandidateId) {
          await transaction.recruitmentCandidate.delete({ where: { id: tempIds.recruitmentCandidateId } });
        }
        if (tempIds.deviceId) {
          await transaction.devicePunchLog.deleteMany({ where: { deviceId: tempIds.deviceId } });
          await transaction.deviceSyncRun.deleteMany({ where: { deviceId: tempIds.deviceId } });
          await transaction.deviceEmployeeMapping.deleteMany({ where: { deviceId: tempIds.deviceId } });
          await transaction.attendanceDevice.delete({ where: { id: tempIds.deviceId } });
        }
        if (tempIds.employeeId) {
          await transaction.automationNotification.deleteMany({ where: { employeeId: tempIds.employeeId } });
          await transaction.attendanceRecord.deleteMany({ where: { employeeId: tempIds.employeeId } });
          await transaction.leaveRequest.deleteMany({ where: { employeeId: tempIds.employeeId } });
          await transaction.overtimeRequest.deleteMany({ where: { employeeId: tempIds.employeeId } });
          await transaction.leaveBalance.deleteMany({ where: { employeeId: tempIds.employeeId } });
          await transaction.shiftAssignment.deleteMany({ where: { employeeId: tempIds.employeeId } });
          await transaction.shiftChangeHistory.deleteMany({ where: { employeeId: tempIds.employeeId } });
          await transaction.employeeExit.deleteMany({ where: { employeeId: tempIds.employeeId } });
          await transaction.employee.delete({ where: { id: tempIds.employeeId } });
        }
        if (tempIds.otherEmployeeId) {
          await transaction.automationNotification.deleteMany({ where: { employeeId: tempIds.otherEmployeeId } });
          await transaction.employee.delete({ where: { id: tempIds.otherEmployeeId } });
        }
        if (tempIds.leaveTypeId) {
          await transaction.leaveType.delete({ where: { id: tempIds.leaveTypeId } });
        }
        if (tempIds.shiftId) {
          await transaction.shift.delete({ where: { id: tempIds.shiftId } });
        }
        if (tempIds.nextShiftId) {
          await transaction.shift.delete({ where: { id: tempIds.nextShiftId } });
        }
        if (tempIds.calendarDate) {
          await transaction.workCalendarOverride.deleteMany({
            where: { calendarDate: new Date(`${tempIds.calendarDate}T00:00:00.000Z`) }
          });
        }
        if (tempIds.departmentId) {
          await transaction.department.delete({ where: { id: tempIds.departmentId } });
        }
        if (tempIds.userIds.length > 0) {
          await transaction.user.deleteMany({ where: { id: { in: tempIds.userIds } } });
        }
      });
    } catch (error) {
      console.error("Phase 1 cleanup failed.", error instanceof Error ? error.name : "UnknownError");
    } finally {
      await prisma.$disconnect();
    }
  }
});
