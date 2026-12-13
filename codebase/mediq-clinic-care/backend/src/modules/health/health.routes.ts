import { Router } from 'express';
import { checkPostgresHealth } from '../../config/prisma';
import { checkMongoHealth } from '../../config/mongo';
import { checkRedisHealth } from '../../config/redis';
import { env, getAiConfigStatus } from '../../config/env';
import { checkKafkaHealth } from '../../config/kafka';
import { recordDependencyStatus } from '../../config/metrics';
import { asyncHandler } from '../../utils/errors';

export type DependencyStatusValue = 'UP' | 'DOWN' | 'NOT_CONFIGURED' | 'DEGRADED';

function normalizeHealthStatus(raw: string): DependencyStatusValue {
  const upper = raw.toUpperCase();
  if (upper === 'UP') return 'UP';
  if (upper === 'DEGRADED') return 'DEGRADED';
  if (upper === 'DISABLED' || upper === 'NOT_CONFIGURED') return 'NOT_CONFIGURED';
  return 'DOWN';
}

export const healthRouter = Router();

healthRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const [pgRaw, mongoRaw, redis, kafka] = await Promise.all([
      checkPostgresHealth(),
      checkMongoHealth(),
      checkRedisHealth(),
      checkKafkaHealth(),
    ]);

    const postgresql = {
      status: normalizeHealthStatus(pgRaw.status),
      ...(pgRaw.latencyMs !== undefined ? { latencyMs: pgRaw.latencyMs } : {}),
    };
    const mongodb = {
      status: normalizeHealthStatus(mongoRaw.status),
      ...(mongoRaw.latencyMs !== undefined ? { latencyMs: mongoRaw.latencyMs } : {}),
    };
    const aiConfig = getAiConfigStatus(env);
    const ai = {
      status: aiConfig.status,
      provider: aiConfig.provider,
      model: aiConfig.model,
      configured: aiConfig.configured,
      message: aiConfig.message,
    };

    recordDependencyStatus('postgres', postgresql.status);
    recordDependencyStatus('mongodb', mongodb.status);
    recordDependencyStatus('redis', redis.status);
    recordDependencyStatus('kafka', kafka.status);
    recordDependencyStatus('ai', ai.status);

    const anyDown =
      postgresql.status === 'DOWN' ||
      mongodb.status === 'DOWN' ||
      redis.status === 'DOWN' ||
      kafka.status === 'DOWN';

    const anyNotConfiguredOrDegraded =
      mongodb.status === 'DEGRADED' ||
      redis.status === 'NOT_CONFIGURED' ||
      kafka.status === 'NOT_CONFIGURED' ||
      kafka.status === 'DEGRADED' ||
      ai.status === 'NOT_CONFIGURED';

    const overallStatus: 'UP' | 'DEGRADED' | 'DOWN' =
      postgresql.status !== 'UP'
        ? 'DOWN'
        : anyDown || anyNotConfiguredOrDegraded
          ? 'DEGRADED'
          : 'UP';

    res.status(postgresql.status === 'UP' ? 200 : 503).json({
      status: overallStatus,
      service: 'mediq-bff',
      timestamp: new Date().toISOString(),
      dependencies: {
        postgresql,
        postgres: postgresql,
        mongodb,
        redis,
        kafka,
        ai,
      },
    });
  })
);
