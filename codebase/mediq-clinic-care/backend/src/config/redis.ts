import Redis from 'ioredis';
import { env } from './env';
import { logger } from './logger';

let redisClient: Redis | null = null;
const memoryFallback = new Map<string, { value: string; expiresAt: number }>();

export function getRedisClient(): Redis | null {
  if (!env.REDIS_ENABLED) return null;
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

export async function cacheGet(key: string): Promise<string | null> {
  const client = getRedisClient();
  if (client && client.status === 'ready') {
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
  const client = getRedisClient();
  if (client && client.status === 'ready') {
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
  const client = getRedisClient();
  if (client && client.status === 'ready') {
    try {
      const keys = await client.keys(`${prefix}*`);
      if (keys.length > 0) await client.del(...keys);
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
    if (client.status !== 'ready') await client.connect();
    await client.ping();
    return { status: 'up' };
  } catch {
    return { status: 'down' };
  }
}
