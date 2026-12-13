import Redis from 'ioredis';
import { env } from './env';
import { logger } from './logger';

let redisClient: Redis | null = null;
let redisConnectPromise: Promise<Redis | null> | null = null;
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
      maxRetriesPerRequest: 1,
      retryStrategy: () => null,
    });
    redisClient.on('error', (err) => {
      logger.warn({ err: err.message }, 'Redis error; falling back to in-memory cache');
    });
  }
  return redisClient;
}

async function getReadyRedisClient(): Promise<Redis | null> {
  const client = getRedisClient();
  if (!client) return null;
  if (client.status === 'ready') return client;

  if (!redisConnectPromise) {
    redisConnectPromise = client
      .connect()
      .then(() => client)
      .catch((err) => {
        logger.warn({ err: err instanceof Error ? err.message : err }, 'Redis connection unavailable; using local fallback');
        redisConnectPromise = null;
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
      // fall back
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
      return;
    } catch {
      // fall back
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
      // fall back
    }
  }
  for (const key of memoryFallback.keys()) {
    if (key.startsWith(prefix)) memoryFallback.delete(key);
  }
}

export async function checkRedisHealth(): Promise<{ status: 'up' | 'disabled' | 'down' }> {
  if (!env.REDIS_ENABLED) return { status: 'disabled' };
  const client = getRedisClient();
  if (!client) return { status: 'disabled' };
  try {
    const readyClient = await getReadyRedisClient();
    if (!readyClient) return { status: 'down' };
    await readyClient.ping();
    return { status: 'up' };
  } catch {
    return { status: 'down' };
  }
}
