import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client.js";
import { getConfig } from "./config.js";

// One shared client per process. Connection details come from DATABASE_URL only.
export const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: getConfig().DATABASE_URL }),
});

export type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

export async function disconnectDb(): Promise<void> {
  await prisma.$disconnect();
}
