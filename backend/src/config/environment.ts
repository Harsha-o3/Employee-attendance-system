import "dotenv/config";
import { environmentSchema } from "./environment-schema";

const result = environmentSchema.safeParse(process.env);

if (!result.success) {
  throw new Error(`Invalid environment configuration: ${JSON.stringify(result.error.issues.map(({ path, message }) => ({ path, message })))}`);
}

export const env = {
  nodeEnv: result.data.NODE_ENV,
  port: result.data.PORT,
  databaseUrl: result.data.DATABASE_URL,
  corsOrigin: result.data.CORS_ORIGIN,
  accessTokenSecret: result.data.ACCESS_TOKEN_SECRET,
  refreshTokenTtlDays: result.data.REFRESH_TOKEN_TTL_DAYS,
  deviceAutoSyncIntervalMs: result.data.DEVICE_AUTO_SYNC_INTERVAL_MS,
  deviceHealthIntervalMs: result.data.DEVICE_HEALTH_INTERVAL_MS,
  deviceStaleAfterMs: result.data.DEVICE_STALE_AFTER_MS,
  automationIntervalMs: result.data.AUTOMATION_INTERVAL_MS,
  absentMarkCutoff: result.data.ABSENT_MARK_CUTOFF,
  contractReminderDays: result.data.CONTRACT_REMINDER_DAYS.split(",").map((item) => Number(item.trim())).filter((item) => Number.isInteger(item))
};
