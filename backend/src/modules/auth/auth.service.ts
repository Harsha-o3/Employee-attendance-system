import { createHash, randomBytes } from "node:crypto";
import type { Response } from "express";
import jwt from "jsonwebtoken";
import { prisma } from "../../config/database";
import { env } from "../../config/environment";
import { ACCESS_COOKIE } from "../../middleware/auth.middleware";

export const REFRESH_COOKIE = "attendance_refresh";
const ACCESS_TTL_SECONDS = 15 * 60;

export function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function createRefreshToken(): string {
  return randomBytes(32).toString("base64url");
}

export function refreshExpiry(): Date {
  return new Date(Date.now() + env.refreshTokenTtlDays * 24 * 60 * 60 * 1000);
}

export function createAccessToken(userId: string, sessionId: string): string {
  return jwt.sign({ sid: sessionId, type: "access" }, env.accessTokenSecret, {
    algorithm: "HS256",
    subject: userId,
    issuer: "employee-attendance-api",
    audience: "employee-attendance-web",
    expiresIn: ACCESS_TTL_SECONDS
  });
}

export function setAuthCookies(response: Response, accessToken: string, refreshToken: string): void {
  const commonOptions = {
    httpOnly: true,
    secure: env.nodeEnv === "production",
    sameSite: "lax" as const
  };

  response.cookie(ACCESS_COOKIE, accessToken, {
    ...commonOptions,
    path: "/api",
    maxAge: ACCESS_TTL_SECONDS * 1000
  });
  response.cookie(REFRESH_COOKIE, refreshToken, {
    ...commonOptions,
    path: "/api/auth/refresh",
    maxAge: env.refreshTokenTtlDays * 24 * 60 * 60 * 1000
  });
}

export function clearAuthCookies(response: Response): void {
  const commonOptions = {
    httpOnly: true,
    secure: env.nodeEnv === "production",
    sameSite: "lax" as const
  };

  response.clearCookie(ACCESS_COOKIE, { ...commonOptions, path: "/api" });
  response.clearCookie(REFRESH_COOKIE, { ...commonOptions, path: "/api/auth/refresh" });
}

export async function getPublicUser(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      fullName: true,
      status: true,
      roles: {
        select: {
          role: {
            select: {
              id: true,
              name: true,
              permissions: {
                select: { permission: { select: { key: true } } }
              }
            }
          }
        }
      }
    }
  });

  if (!user) {
    return null;
  }

  const roles = user.roles.map(({ role }) => ({
    id: role.id,
    name: role.name,
    permissions: role.permissions.map(({ permission }) => permission.key)
  }));
  const permissions = [...new Set(roles.flatMap((role) => role.permissions))].sort();

  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    status: user.status,
    roles,
    permissions
  };
}
