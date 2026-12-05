import cors from "cors";
import { env } from "./environment";

export const corsMiddleware = cors({
  origin: env.corsOrigin,
  credentials: true
});
