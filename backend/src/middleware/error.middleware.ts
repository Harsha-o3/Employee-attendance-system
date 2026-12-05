import type { ErrorRequestHandler } from "express";
import { HttpError } from "../utils/http-error";

export const errorMiddleware: ErrorRequestHandler = (error, _request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }

  if (error instanceof HttpError) {
    response.status(error.statusCode).json({
      error: {
        code: error.code,
        message: error.message,
        ...(error.details === undefined ? {} : { details: error.details })
      }
    });
    return;
  }

  if (typeof error === "object" && error !== null && "type" in error) {
    const bodyParserError = error as { type?: unknown };
    if (bodyParserError.type === "entity.parse.failed") {
      response.status(400).json({
        error: { code: "INVALID_JSON", message: "Request body must contain valid JSON." }
      });
      return;
    }
    if (bodyParserError.type === "entity.too.large") {
      response.status(413).json({
        error: { code: "PAYLOAD_TOO_LARGE", message: "Request body exceeds the allowed size." }
      });
      return;
    }
  }

  const prismaCode = typeof error === "object" && error !== null && "code" in error ? error.code : null;
  if (prismaCode === "P2002") {
    response.status(409).json({
      error: { code: "CONFLICT", message: "A record with the supplied unique value already exists." }
    });
    return;
  }

  console.error("Unhandled API error", error instanceof Error ? error.name : "UnknownError");
  response.status(500).json({
    error: { code: "INTERNAL_SERVER_ERROR", message: "An unexpected error occurred." }
  });
};
