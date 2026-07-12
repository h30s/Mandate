import { PrismaClient } from '@prisma/client';

declare global {
  // eslint-disable-next-line no-var
  var __mandatePrisma: PrismaClient | undefined;
}

export const prisma = globalThis.__mandatePrisma ?? new PrismaClient();

if (process.env.NODE_ENV !== 'production') {
  globalThis.__mandatePrisma = prisma;
}
