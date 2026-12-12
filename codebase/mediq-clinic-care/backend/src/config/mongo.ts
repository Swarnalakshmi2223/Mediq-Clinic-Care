import mongoose from 'mongoose';
import { env } from './env';
import { logger } from './logger';

let connected = false;

export async function connectMongo(): Promise<boolean> {
  if (connected && mongoose.connection.readyState === 1) return true;
  try {
    await mongoose.connect(env.MONGODB_URI, {
      serverSelectionTimeoutMS: 3000,
    });
    connected = true;
    logger.info('Connected to MongoDB');
    return true;
  } catch (err) {
    connected = false;
    logger.warn({ err }, 'MongoDB connection failed; document features will operate in degraded mode');
    return false;
  }
}

export function isMongoConnected(): boolean {
  return mongoose.connection.readyState === 1;
}

export async function checkMongoHealth(): Promise<{ status: 'up' | 'down'; latencyMs?: number }> {
  const start = Date.now();
  try {
    if (mongoose.connection.readyState !== 1) {
      await connectMongo();
    }
    if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
      await mongoose.connection.db.admin().ping();
      return { status: 'up', latencyMs: Date.now() - start };
    }
    return { status: 'down' };
  } catch {
    return { status: 'down' };
  }
}

export async function disconnectMongo(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    connected = false;
  }
}
