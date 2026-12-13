import Redis from 'ioredis';
import { env } from './env';
import { logger } from './logger';

let redisClient: Redis | null = null;
let redisConnectPromise: Promise<Redis | null> | null = null;
let lastConnectFailureAt = 0;
const RECONNECT_COOLDOWN_MS = 5000;
const memoryFallback = new Map<string, { value: string; expiresAt: number }>();

export function getRedisClient(): Redis | null {
  if (!env.REDIS_ENABLED) return null;
  if (redisClient?.status === 'end') {
    redisClient = null;
    redisConnectPromise = null;
  }
  if (!redisClient) {
    redisClient = new Redis(env.REDIS_URL, {
      lazyConnect: true,
      connectTimeout: 2500,
      commandTimeout: 2000,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      retryStrategy: (times) => {
        if (times > 5) return null;
        return Math.min(times * 250, 2000);
      },
    });
    redisClient.on('ready', () => {
      lastConnectFailureAt = 0;
      logger.info('Connected to Redis');
    });
    redisClient.on('error', (err) => {
      logger.warn({ err: err.message }, 'Redis error; falling back to in-memory cache');
    });
    redisClient.on('close', () => {
      redisConnectPromise = null;
    });
    redisClient.on('end', () => {
      redisClient = null;
      redisConnectPromise = null;
    });
  }
  return redisClient;
}

async function getReadyRedisClient(): Promise<Redis | null> {
  const client = getRedisClient();
  if (!client) return null;
  if (client.status === 'ready') return client;
  if (Date.now() - lastConnectFailureAt < RECONNECT_COOLDOWN_MS && !redisConnectPromise) {
    return null;
  }

  if (!redisConnectPromise) {
    redisConnectPromise = client
      .connect()
      .then(() => {
        lastConnectFailureAt = 0;
        return client;
      })
      .catch((err) => {
        lastConnectFailureAt = Date.now();
        logger.warn(
          { err: err instanceof Error ? err.message : err },
          'Redis connection unavailable; using in-memory fallback'
        );
        redisConnectPromise = null;
        client.disconnect(false);
        redisClient = null;
        return null;
      });
  }

  return redisConnectPromise;
}

export async function cacheGet(key: string): Promise<string | null> {
  const client = await getReadyRedisClient();
  if (client) {
    try {
      return await client.get(key);
    } catch {
      // Fall back to bounded in-memory cache when Redis temporarily drops
    }
  }
  const entry = memoryFallback.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    memoryFallback.delete(key);
    return null;
  }
  return entry.value;
}

export async function cacheSet(key: string, value: string, ttlSeconds = 30): Promise<void> {
  const client = await getReadyRedisClient();
  if (client) {
    try {
      await client.set(key, value, 'EX', ttlSeconds);
    } catch {
      // Keep local fallback updated as well when Redis drops mid-request
    }
  }
  memoryFallback.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
}

export async function cacheDelPrefix(prefix: string): Promise<void> {
  const client = await getReadyRedisClient();
  if (client) {
    try {
      let cursor = '0';
      do {
        const [nextCursor, keys] = await client.scan(cursor, 'MATCH', `${prefix}*`, 'COUNT', '100');
        cursor = nextCursor;
        if (keys.length > 0) await client.del(...keys);
      } while (cursor !== '0');
    } catch {
      // Fall back cleanly
    }
  }
  for (const key of memoryFallback.keys()) {
    if (key.startsWith(prefix)) memoryFallback.delete(key);
  }
}

export async function checkRedisHealth(): Promise<{
  status: 'UP' | 'DOWN' | 'NOT_CONFIGURED';
  latencyMs?: number;
}> {
  if (!env.REDIS_ENABLED) return { status: 'NOT_CONFIGURED' };
  const start = Date.now();
  try {
    // Allow immediate probe when health check runs instead of masking reconnects
    lastConnectFailureAt = 0;
    const readyClient = await getReadyRedisClient();
    if (!readyClient) return { status: 'DOWN' };
    const pong = await readyClient.ping();
    return pong === 'PONG'
      ? { status: 'UP', latencyMs: Date.now() - start }
      : { status: 'DOWN' };
  } catch {
    return { status: 'DOWN' };
  }
}

export async function disconnectRedis(): Promise<void> {
  if (!redisClient) return;
  try {
    await redisClient.quit();
  } catch {
    redisClient.disconnect(false);
  } finally {
    redisClient = null;
    redisConnectPromise = null;
  }
}
