import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  prismaInstanceCount: number | undefined;
};

function instantiate(): PrismaClient {
  if (process.env.NODE_ENV === "development") {
    // Bump a global counter so we can detect HMR-driven re-instantiation in
    // .dev-profile/prisma.log. If this number climbs over a long dev session,
    // the singleton pattern is being defeated by Turbopack's module isolation.
    globalForPrisma.prismaInstanceCount =
      (globalForPrisma.prismaInstanceCount ?? 0) + 1;
    const count = globalForPrisma.prismaInstanceCount;
    void (async () => {
      try {
        const { mkdir, appendFile } = await import("node:fs/promises");
        const { PROFILE_DIR, PRISMA_LOG } = await import("./profile/paths");
        await mkdir(PROFILE_DIR, { recursive: true });
        await appendFile(
          PRISMA_LOG,
          `${new Date().toISOString()} instantiate #${count}\n`
        );
      } catch {
        // best-effort
      }
    })();
  }

  return new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

export const db = globalForPrisma.prisma ?? instantiate();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
