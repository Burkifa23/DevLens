import { PrismaPg } from "@prisma/adapter-pg";
import { instrumentPrisma } from "@devlenshq/sdk-node";
import { PrismaClient } from "@/generated/prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: ReturnType<typeof createClient> };

/**
 * Builds the demo's Prisma client and wraps it with `instrumentPrisma`, so every query
 * becomes a `database` span (model + operation only, never the query's data).
 */
function createClient() {
  return instrumentPrisma(
    new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) }),
  );
}

/**
 * The one Prisma client for the demo app, connected to its own `demo` database
 * (DATABASE_URL). In development, Next.js reloads modules on every edit; caching
 * the client on `globalThis` stops each reload from opening a new connection pool.
 */
export const prisma = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
