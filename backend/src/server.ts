import cookieParser from "cookie-parser";
import express from "express";
import helmet from "helmet";
import { prisma } from "./config/database";
import { corsMiddleware } from "./config/cors";
import { env } from "./config/environment";
import { errorMiddleware } from "./middleware/error.middleware";
import { auditMiddleware } from "./middleware/audit.middleware";
import auditRoutes from "./modules/audit/audit.routes";
import authRoutes from "./modules/auth/auth.routes";
import dashboardRoutes from "./modules/analytics/dashboard.routes";
import employeeRoutes from "./modules/employees/employees.routes";
import roleRoutes from "./modules/roles/roles.routes";
import userRoutes from "./modules/users/users.routes";
import attendanceRoutes from "./modules/attendance/attendance.routes";
import shiftRoutes from "./modules/shifts/shifts.routes";
import leaveRoutes from "./modules/leave/leave.routes";
import overtimeRoutes from "./modules/overtime/overtime.routes";
import deviceRoutes from "./modules/devices/devices.routes";
import reportRoutes from "./modules/reports/reports.routes";
import { startDeviceJobs } from "./jobs/device-health.job";
import { syncPendingPunches } from "./services/device-sync";
import notificationRoutes from "./modules/notifications/notifications.routes";
import { startPhase3Automation } from "./jobs/phase3-automation.job";
import payrollRoutes from "./modules/payroll/payroll.routes";
import selfServiceRoutes from "./modules/self-service/self-service.routes";
import recruitmentRoutes from "./modules/recruitment/recruitment.routes";

const app = express();

app.disable("x-powered-by");
if (env.nodeEnv === "production") app.set("trust proxy", 1);
app.use(helmet());
app.use(corsMiddleware);
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
app.use("/api", (_request, response, next) => {
  response.setHeader("Cache-Control", "no-store");
  next();
});
app.use("/api", auditMiddleware);

app.get("/api/health", (_request, response) => {
  response.status(200).json({ status: "ok", service: "employee-attendance-api" });
});

app.get("/api/health/ready", async (_request, response) => {
  await prisma.$queryRaw`SELECT 1`;
  response.status(200).json({ status: "ready", service: "employee-attendance-api" });
});

app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/roles", roleRoutes);
app.use("/api/employees", employeeRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/attendance", attendanceRoutes);
app.use("/api/shifts", shiftRoutes);
app.use("/api/leave", leaveRoutes);
app.use("/api/overtime", overtimeRoutes);
app.use("/api/devices", deviceRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/payroll", payrollRoutes);
app.use("/api/audit-logs", auditRoutes);
app.use("/api/self-service", selfServiceRoutes);
app.use("/api/recruitment", recruitmentRoutes);
app.use(errorMiddleware);

const stopDeviceJobs = startDeviceJobs(syncPendingPunches);
const stopPhase3Automation = startPhase3Automation();

const server = app.listen(env.port, () => {
  console.log(`API listening on port ${env.port}`);
});

let shuttingDown = false;

function shutdown(signal: NodeJS.Signals): void {
  if (shuttingDown) return;
  shuttingDown = true;
  stopDeviceJobs();
  stopPhase3Automation();

  const timeout = setTimeout(() => {
    console.error(`Graceful shutdown timed out after ${signal}.`);
    server.closeAllConnections();
    process.exit(1);
  }, 15000);
  timeout.unref();

  server.close((error) => {
    clearTimeout(timeout);
    if (error) {
      console.error(`HTTP server failed to close after ${signal}.`);
      process.exitCode = 1;
    }
    void prisma.$disconnect().catch(() => {
      console.error("Database connection pool failed to close.");
      process.exitCode = 1;
    });
  });
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => shutdown(signal));
}
