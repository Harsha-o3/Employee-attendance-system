import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "../generated/prisma/client";
import { env } from "./environment";

const databaseUrl = new URL(env.databaseUrl);
const isLoopbackDatabase = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(databaseUrl.hostname.toLowerCase());

const adapter = new PrismaMariaDb({
  host: databaseUrl.hostname,
  port: Number(databaseUrl.port || 3306),
  user: decodeURIComponent(databaseUrl.username),
  password: decodeURIComponent(databaseUrl.password),
  database: decodeURIComponent(databaseUrl.pathname.slice(1)),
  connectionLimit: 5,
  allowPublicKeyRetrieval: env.nodeEnv !== "production" && isLoopbackDatabase
});

export const prisma = new PrismaClient({
  adapter,
  omit: { employee: { monthlyBaseSalary: true } }
});
