import type { RequestHandler } from "express";
import { env } from "../config/environment";
import { HttpError } from "../utils/http-error";

export const requireTrustedOrigin: RequestHandler = (request, _response, next) => {
  const origin = request.get("origin");
  if (origin && origin !== env.corsOrigin) {
    next(new HttpError(403, "UNTRUSTED_ORIGIN", "This origin is not allowed to perform this action."));
    return;
  }

  next();
};
