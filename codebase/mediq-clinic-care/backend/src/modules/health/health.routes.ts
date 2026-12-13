import { Router } from 'express';
import { checkPostgresHealth } from '../../config/prisma';
import { checkMongoHealth } from '../../config/mongo';
import { checkRedisHealth } from '../../config/redis';
import { env } from '../../config/env';
import { isAiProviderConfigured } from '../../services/aiLabSummary.service';
import { checkKafkaHealth } from '../../config/kafka';
import { recordDependencyStatus } from '../../config/metrics';
import { asyncHandler } from '../../utils/errors';

export const healthRouter = Router();

healthRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const [postgres, mongodb, redis, kafka] = await Promise.all([
      checkPostgresHealth(),
      checkMongoHealth(),
      checkRedisHealth(),
      checkKafkaHealth(),
    ]);

    recordDependencyStatus('postgres', postgres.status);
    recordDependencyStatus('mongodb', mongodb.status);
    recordDependencyStatus('redis', redis.status);
    recordDependencyStatus('kafka', kafka.status);

    const overallHealthy = postgres.status === 'up';
    res.status(overallHealthy ? 200 : 503).json({
      status: overallHealthy ? 'ok' : 'degraded',
      service: 'mediq-bff',
      timestamp: new Date().toISOString(),
      dependencies: {
        postgres,
        mongodb,
        redis,
        kafka,
        ai: {
          provider: env.AI_PROVIDER,
          configured: isAiProviderConfigured(),
        },
      },
    });
  })
);
