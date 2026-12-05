import bcrypt from "bcryptjs";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { prisma } from "../../config/database";
import { requireAuth } from "../../middleware/auth.middleware";
import { requireTrustedOrigin } from "../../middleware/trusted-origin.middleware";
import { HttpError } from "../../utils/http-error";
import { loginPasswordSchema } from "../../utils/password";
import { parseBody } from "../../utils/validation";
import {
  clearAuthCookies,
  createAccessToken,
  createRefreshToken,
  getPublicUser,
  hashRefreshToken,
  REFRESH_COOKIE,
  refreshExpiry,
  setAuthCookies
} from "./auth.service";

const router = Router();
const dummyPasswordHash = bcrypt.hashSync("invalid-login-placeholder", 12);
const loginSchema = z.object({
  email: z.string().trim().email().max(255).transform((email) => email.toLowerCase()),
  password: loginPasswordSchema
});

router.use((_request, response, next) => {
  response.setHeader("Cache-Control", "no-store");
  next();
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "Too many sign-in attempts. Try again later." } }
});

router.post("/login", loginLimiter, requireTrustedOrigin, async (request, response) => {
  const { email, password } = parseBody(loginSchema, request.body);
  const user = await prisma.user.findUnique({ where: { email } });
  const passwordMatches = await bcrypt.compare(password, user?.passwordHash ?? dummyPasswordHash);

  if (!user || !passwordMatches || user.status !== "ACTIVE") {
    throw new HttpError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
  }

  response.locals.userId = user.id;
  const refreshToken = createRefreshToken();
  const session = await prisma.authSession.create({
    data: {
      userId: user.id,
      refreshTokenHash: hashRefreshToken(refreshToken),
      expiresAt: refreshExpiry()
    }
  });
  const accessToken = createAccessToken(user.id, session.id);
  const profile = await getPublicUser(user.id);

  if (!profile) {
    throw new HttpError(500, "USER_LOOKUP_FAILED", "Unable to load the signed-in user.");
  }

  response.setHeader("Cache-Control", "no-store");
  setAuthCookies(response, accessToken, refreshToken);
  response.status(200).json({ data: { user: profile } });
});

router.post("/refresh", requireTrustedOrigin, async (request, response) => {
  const currentToken = request.cookies?.[REFRESH_COOKIE];
  if (typeof currentToken !== "string") {
    clearAuthCookies(response);
    throw new HttpError(401, "UNAUTHENTICATED", "Please sign in to continue.");
  }

  const currentHash = hashRefreshToken(currentToken);
  const session = await prisma.authSession.findUnique({
    where: { refreshTokenHash: currentHash },
    include: { user: { select: { id: true, status: true } } }
  });
  const now = new Date();

  if (!session || session.revokedAt || session.expiresAt <= now || session.user.status !== "ACTIVE") {
    clearAuthCookies(response);
    throw new HttpError(401, "UNAUTHENTICATED", "Your session has expired. Please sign in again.");
  }

  const nextRefreshToken = createRefreshToken();
  const updated = await prisma.authSession.updateMany({
    where: {
      id: session.id,
      refreshTokenHash: currentHash,
      revokedAt: null,
      expiresAt: { gt: now }
    },
    data: {
      refreshTokenHash: hashRefreshToken(nextRefreshToken),
      expiresAt: refreshExpiry(),
      lastUsedAt: now
    }
  });

  if (updated.count !== 1) {
    clearAuthCookies(response);
    throw new HttpError(401, "UNAUTHENTICATED", "Your session has expired. Please sign in again.");
  }

  const accessToken = createAccessToken(session.user.id, session.id);
  const profile = await getPublicUser(session.user.id);
  if (!profile) {
    clearAuthCookies(response);
    throw new HttpError(401, "UNAUTHENTICATED", "Your account is no longer available.");
  }

  response.setHeader("Cache-Control", "no-store");
  setAuthCookies(response, accessToken, nextRefreshToken);
  response.status(200).json({ data: { user: profile } });
});

router.post("/logout", requireTrustedOrigin, requireAuth, async (_request, response) => {
  await prisma.authSession.updateMany({
    where: { id: response.locals.sessionId, revokedAt: null },
    data: { revokedAt: new Date() }
  });
  clearAuthCookies(response);
  response.status(200).json({ data: { signedOut: true } });
});

router.get("/me", requireAuth, async (_request, response) => {
  const profile = await getPublicUser(response.locals.userId);
  if (!profile) {
    throw new HttpError(401, "UNAUTHENTICATED", "Your account is no longer available.");
  }

  response.setHeader("Cache-Control", "no-store");
  response.status(200).json({ data: { user: profile } });
});

export default router;
