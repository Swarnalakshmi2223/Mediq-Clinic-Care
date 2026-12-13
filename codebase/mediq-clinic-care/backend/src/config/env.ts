import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

// Load from backend/.env or codebase root .env if present
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  API_PREFIX: z.string().default('/api/v1'),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:8081,http://localhost:19006,http://localhost:3000,http://localhost:4174'),
  DATABASE_URL: z
    .string()
    .default('postgresql://postgres:postgres@localhost:5432/mediq?schema=public'),
  MONGODB_URI: z.string().default('mongodb://localhost:27017/mediq'),
  REDIS_ENABLED: z
    .string()
    .transform((v) => v === 'true')
    .default('false'),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  KAFKA_ENABLED: z
    .string()
    .transform((v) => v === 'true')
    .default('false'),
  KAFKA_BROKERS: z.string().default('localhost:9092'),
  KAFKA_CLIENT_ID: z.string().default('mediq-bff'),
  KAFKA_TOPIC: z.string().default('mediq.domain.events'),
  CDC_ENABLED: z
    .string()
    .transform((v) => v === 'true')
    .default('false'),
  CDC_GROUP_ID: z.string().default('mediq-cdc-consumer'),
  CDC_TOPIC_PREFIX: z.string().default('mediq.cdc'),
  CDC_TABLES: z
    .string()
    .default('Appointment,QueueToken,DoctorAvailabilityEvent,LabRequest,OutboxEvent'),
  JWT_ACCESS_SECRET: z
    .string()
    .min(16)
    .default('mediq-dev-access-secret-please-replace-in-prod'),
  JWT_REFRESH_SECRET: z
    .string()
    .min(16)
    .default('mediq-dev-refresh-secret-please-replace-in-prod'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  TRUST_PROXY: z
    .string()
    .transform((v) => v === 'true')
    .default('false'),
  STORAGE_PROVIDER: z.enum(['local', 's3']).default('local'),
  LOCAL_STORAGE_DIR: z.string().default('./storage/private'),
  MAX_UPLOAD_SIZE_BYTES: z.coerce.number().int().positive().default(10 * 1024 * 1024),
  AI_PROVIDER: z.enum(['none', 'openai', 'gemini']).default('none'),
  OPENAI_API_KEY: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  AI_MODEL: z.string().default('gpt-4o-mini'),
  AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().max(120_000).default(15_000),
  METRICS_ENABLED: z
    .string()
    .transform((v) => v === 'true')
    .default('true'),
  METRICS_TOKEN: z.string().optional(),
  ALLOW_DEMO_SEED: z
    .string()
    .transform((v) => v === 'true')
    .default('true'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const weakSecretMarkers = ['change-me', 'replace', 'mediq-dev'];
const isWeakSecret = (value: string) =>
  value.length < 32 || weakSecretMarkers.some((marker) => value.toLowerCase().includes(marker));

if (parsed.data.NODE_ENV === 'production') {
  if (isWeakSecret(parsed.data.JWT_ACCESS_SECRET) || isWeakSecret(parsed.data.JWT_REFRESH_SECRET)) {
    throw new Error('Production startup blocked: JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be strong, unique secrets of at least 32 characters.');
  }
  if (parsed.data.ALLOW_DEMO_SEED) {
    throw new Error('Production startup blocked: ALLOW_DEMO_SEED must be false.');
  }
}

const runtimeData =
  parsed.data.NODE_ENV === 'test'
    ? { ...parsed.data, REDIS_ENABLED: false, KAFKA_ENABLED: false, CDC_ENABLED: false }
    : parsed.data;

export const env = {
  ...runtimeData,
  corsOriginsList: runtimeData.CORS_ORIGINS.split(',')
    .map((s) => s.trim())
    .filter(Boolean),
};
