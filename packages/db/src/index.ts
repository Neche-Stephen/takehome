import { PrismaClient } from "@prisma/client";

/**
 * Singleton Prisma client. Reuse across the API process to avoid re-creating
 * connection pools on every request (and on hot reload during tsx watch).
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma: PrismaClient =
  globalForPrisma.prisma ?? new PrismaClient({ log: ["warn", "error"] });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

export type { Brand as DbBrand, Promotion as DbPromotion } from "@prisma/client";
export { Prisma } from "@prisma/client";
