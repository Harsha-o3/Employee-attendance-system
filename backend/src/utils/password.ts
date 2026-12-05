import { z } from "zod";

const bcryptCompatible = (password: string) => Buffer.byteLength(password, "utf8") <= 72;

export const loginPasswordSchema = z.string().min(1).max(128).refine(bcryptCompatible, {
  message: "Password exceeds the supported length."
});

export const newPasswordSchema = z.string().min(12).max(128).refine(bcryptCompatible, {
  message: "Password must be at least 12 characters and no more than 72 UTF-8 bytes."
});
