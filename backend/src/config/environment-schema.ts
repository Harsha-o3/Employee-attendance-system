import { z } from "zod";

function parsedUrl(value: string): URL | undefined {
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}

const corsOriginSchema = z.string().url().refine((value) => {
  const parsed = parsedUrl(value);
  return parsed !== undefined && parsed.origin === value;
}, "must be an origin without a path, query, or fragment");

export const environmentSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().url().refine((value) => parsedUrl(value)?.protocol === "mysql:", {
    message: "must use a mysql:// connection URL"
  }),
  CORS_ORIGIN: corsOriginSchema.default("http://localhost:3000"),
  ACCESS_TOKEN_SECRET: z.string().min(32).refine(
    (value) => !value.toLowerCase().includes("replace_with"),
    "must not use the example placeholder secret"
  ),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(7),
  DEVICE_AUTO_SYNC_INTERVAL_MS: z.coerce.number().int().min(5000).max(3600000).default(30000),
  DEVICE_HEALTH_INTERVAL_MS: z.coerce.number().int().min(5000).max(3600000).default(60000),
  DEVICE_STALE_AFTER_MS: z.coerce.number().int().min(60000).max(86400000).default(900000),
  AUTOMATION_INTERVAL_MS: z.coerce.number().int().min(60000).max(86400000).default(3600000),
  ABSENT_MARK_CUTOFF: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "must use HH:mm").default("18:00"),
  CONTRACT_REMINDER_DAYS: z.string().default("30,14,7").refine((value) => value.split(",").every((item) => /^\d+$/.test(item.trim()) && Number(item) >= 0), "must contain comma-separated day counts")
}).superRefine((value, context) => {
  if (value.NODE_ENV === "production" && parsedUrl(value.CORS_ORIGIN)?.protocol !== "https:") {
    context.addIssue({
      code: "custom",
      path: ["CORS_ORIGIN"],
      message: "must use HTTPS in production"
    });
  }
});
