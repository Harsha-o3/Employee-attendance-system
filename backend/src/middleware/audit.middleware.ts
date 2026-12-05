import type { RequestHandler } from "express";
import { prisma } from "../config/database";

export function auditResource(pathname: string): string {
  const pathOnly = pathname.split("?")[0];
  const segments = pathOnly.split("/").filter(Boolean).map((segment) => (
    segment.length >= 20 || /^\d+$/.test(segment) ? ":id" : segment
  ));
  return `/${segments.join("/")}`.slice(0, 160);
}

export const auditMiddleware: RequestHandler = (request, response, next) => {
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(request.method)) {
    next();
    return;
  }

  response.once("finish", () => {
    const actorId = response.locals.userId;
    if (typeof actorId !== "string") return;

    void prisma.auditLog.create({
      data: {
        actorId,
        action: request.method,
        resource: auditResource(request.path),
        statusCode: response.statusCode
      }
    }).catch((error: unknown) => {
      console.error("Failed to persist an API audit event.", error);
    });
  });
  next();
};
