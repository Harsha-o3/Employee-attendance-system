import type { RequestHandler } from "express";
import { prisma } from "../config/database";
import { HttpError } from "../utils/http-error";

export function requirePermission(permissionKey: string): RequestHandler {
  return async (_request, response, next) => {
    const userId = response.locals.userId;
    if (!userId) {
      next(new HttpError(401, "UNAUTHENTICATED", "Please sign in to continue."));
      return;
    }

    const assignments = await prisma.userRole.findMany({
      where: { userId },
      select: {
        role: {
          select: {
            permissions: {
              where: { permission: { key: permissionKey } },
              select: { permissionId: true }
            }
          }
        }
      }
    });

    if (!assignments.some(({ role }) => role.permissions.length > 0)) {
      next(new HttpError(403, "FORBIDDEN", "You do not have permission to perform this action."));
      return;
    }

    next();
  };
}
