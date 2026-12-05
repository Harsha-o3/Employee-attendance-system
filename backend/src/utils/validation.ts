import { z } from "zod";
import { HttpError } from "./http-error";

export function parseBody<Schema extends z.ZodType>(schema: Schema, body: unknown): z.output<Schema> {
  const result = schema.safeParse(body);

  if (!result.success) {
    throw new HttpError(400, "VALIDATION_ERROR", "Request validation failed", z.treeifyError(result.error));
  }

  return result.data;
}
