import { PrismaClient } from '@prisma/client';
import { logger } from './logger';

export const prisma = new PrismaClient({
  log: [{ emit: 'event', level: 'error' }],
});

prisma.$on('error', (e) => {
  logger.error({ err: e.message }, 'Prisma error');
});

export async function checkPostgresHealth(): Promise<{ status: 'up' | 'down'; latencyMs?: number }> {
  const start = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    return { status: 'up', latencyMs: Date.now() - start };
  } catch (err) {
    logger.warn({ err }, 'PostgreSQL health check failed');
    return { status: 'down' };
  }
}
