import { Router } from 'express';
import { checkPostgresHealth } from '../../config/prisma';
import { checkMongoHealth } from '../../config/mongo';
import { checkRedisHealth } from '../../config/redis';
import { env } from '../../config/env';
import { asyncHandler } from '../../utils/errors';

export const healthRouter = Router();

healthRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const [postgres, mongodb, redis] = await Promise.all([
      checkPostgresHealth(),
      checkMongoHealth(),
      checkRedisHealth(),
    ]);

    const overallHealthy = postgres.status === 'up';
    res.status(overallHealthy ? 200 : 503).json({
      status: overallHealthy ? 'ok' : 'degraded',
      service: 'mediq-bff',
      timestamp: new Date().toISOString(),
      dependencies: {
        postgres,
        mongodb,
        redis,
        kafka: { status: env.KAFKA_ENABLED ? 'configured' : 'outbox-local' },
        ai: {
          provider: env.AI_PROVIDER,
          configured:
            (env.AI_PROVIDER === 'openai' && Boolean(env.OPENAI_API_KEY)) ||
            (env.AI_PROVIDER === 'gemini' && Boolean(env.GEMINI_API_KEY)),
        },
      },
    });
  })
);
