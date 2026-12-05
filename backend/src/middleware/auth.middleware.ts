import type { RequestHandler } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { prisma } from "../config/database";
import { env } from "../config/environment";
import { HttpError } from "../utils/http-error";

export const ACCESS_COOKIE = "attendance_access";

type AccessClaims = JwtPayload & {
  sub: string;
  sid: string;
  type: "access";
};

export const requireAuth: RequestHandler = async (request, response, next) => {
  const token = request.cookies?.[ACCESS_COOKIE];
  if (typeof token !== "string") {
    next(new HttpError(401, "UNAUTHENTICATED", "Please sign in to continue."));
    return;
  }

  let claims: AccessClaims;
  try {
    const decoded = jwt.verify(token, env.accessTokenSecret, {
      algorithms: ["HS256"],
      issuer: "employee-attendance-api",
      audience: "employee-attendance-web"
    });

    if (
      typeof decoded === "string" ||
      typeof decoded.sub !== "string" ||
      typeof decoded.sid !== "string" ||
      decoded.type !== "access"
    ) {
      throw new Error("Invalid access token claims.");
    }

    claims = decoded as AccessClaims;
  } catch {
    next(new HttpError(401, "UNAUTHENTICATED", "Your session is invalid or has expired."));
    return;
  }

  const session = await prisma.authSession.findFirst({
    where: {
      id: claims.sid,
      userId: claims.sub,
      revokedAt: null,
      expiresAt: { gt: new Date() },
      user: { status: "ACTIVE" }
    },
    select: { id: true, userId: true }
  });

  if (!session) {
    next(new HttpError(401, "UNAUTHENTICATED", "Your session is invalid or has expired."));
    return;
  }

  response.locals.userId = session.userId;
  response.locals.sessionId = session.id;
  next();
};
