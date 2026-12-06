import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const cachedClient = globalForPrisma.prisma as
  | (PrismaClient & Record<string, unknown>)
  | undefined;
const hasLatestModels =
  cachedClient !== undefined &&
  typeof cachedClient.projectVersion === "object" &&
  typeof cachedClient.projectNotionConfig === "object";

if (cachedClient && !hasLatestModels) {
  void cachedClient.$disconnect().catch(() => {});
}

/**
 * @description Singleton PrismaClient yang otomatis menyegarkan instance jika schema baru belum termuat pada globalThis
 */
export const prisma: PrismaClient =
  (hasLatestModels ? cachedClient : undefined) ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
