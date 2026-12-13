import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

// Load from backend/.env or codebase root .env if present. The backend-local
// file remains the source for database and service settings, while a usable AI
// configuration in the workspace root is used when the backend-local file has
// the default AI_PROVIDER=none. This keeps `npm run dev` working from either
// the backend directory or the monorepo root without copying secrets.
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
const rootEnv = dotenv.config({ path: path.resolve(process.cwd(), '../.env') }).parsed ?? {};

if (process.env.NODE_ENV !== 'test') {
  const localProvider = process.env.AI_PROVIDER?.trim();
  const rootProvider = rootEnv.AI_PROVIDER?.trim();
  const rootKey =
    rootProvider === 'gemini' ? rootEnv.GEMINI_API_KEY?.trim() : rootEnv.OPENAI_API_KEY?.trim();

  if (
    (localProvider === undefined || localProvider === 'none') &&
    (rootProvider === 'openai' || rootProvider === 'gemini') &&
    rootKey
  ) {
    process.env.AI_PROVIDER = rootProvider;
    process.env.AI_MODEL = rootEnv.AI_MODEL ?? process.env.AI_MODEL;
    process.env.AI_REQUEST_TIMEOUT_MS =
      rootEnv.AI_REQUEST_TIMEOUT_MS ?? process.env.AI_REQUEST_TIMEOUT_MS;
    if (rootProvider === 'openai') {
      process.env.OPENAI_API_KEY = rootKey;
    } else {
      process.env.GEMINI_API_KEY = rootKey;
    }
  }
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  API_PREFIX: z.string().default('/api/v1'),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:8081,http://localhost:19006,http://localhost:3000,http://localhost:4174'),
  DATABASE_URL: z
    .string()
    .default('postgresql://postgres:postgres@localhost:5433/mediq?schema=public'),
  MONGODB_URI: z.string().default('mongodb://localhost:27018/mediq'),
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

export type AiConfigStatus = {
  status: 'UP' | 'NOT_CONFIGURED';
  provider: 'none' | 'openai' | 'gemini';
  model: string;
  configured: boolean;
  message: string;
};

export function isUsableSecretValue(value?: string): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (trimmed.length < 16) return false;
  const lower = trimmed.toLowerCase();
  return !(
    trimmed === 'sk-...' ||
    lower.includes('your-') ||
    lower.includes('placeholder') ||
    lower.includes('replace')
  );
}

export function getAiConfigStatus(config: {
  AI_PROVIDER: 'none' | 'openai' | 'gemini';
  OPENAI_API_KEY?: string;
  GEMINI_API_KEY?: string;
  AI_MODEL: string;
}): AiConfigStatus {
  if (config.AI_PROVIDER === 'openai') {
    const ok = isUsableSecretValue(config.OPENAI_API_KEY);
    return {
      status: ok ? 'UP' : 'NOT_CONFIGURED',
      provider: 'openai',
      model: config.AI_MODEL || 'gpt-4o-mini',
      configured: ok,
      message: ok
        ? 'OpenAI provider configured.'
        : 'AI_PROVIDER=openai requires a valid OPENAI_API_KEY in backend/.env.',
    };
  }
  if (config.AI_PROVIDER === 'gemini') {
    const ok = isUsableSecretValue(config.GEMINI_API_KEY);
    const model =
      config.AI_MODEL && config.AI_MODEL.toLowerCase().includes('gemini')
        ? config.AI_MODEL
        : 'gemini-2.0-flash';
    return {
      status: ok ? 'UP' : 'NOT_CONFIGURED',
      provider: 'gemini',
      model,
      configured: ok,
      message: ok
        ? 'Gemini provider configured.'
        : 'AI_PROVIDER=gemini requires a valid GEMINI_API_KEY in backend/.env.',
    };
  }
  return {
    status: 'NOT_CONFIGURED',
    provider: 'none',
    model: config.AI_MODEL || 'gpt-4o-mini',
    configured: false,
    message: 'Set AI_PROVIDER=openai or AI_PROVIDER=gemini with a valid API key to enable AI lab explanations.',
  };
}

export const env = {
  ...runtimeData,
  corsOriginsList: runtimeData.CORS_ORIGINS.split(',')
    .map((s) => s.trim())
    .filter(Boolean),
};

const startupAiStatus = getAiConfigStatus(env);
if (env.NODE_ENV !== 'test' && env.AI_PROVIDER !== 'none' && !startupAiStatus.configured) {
  console.warn(`[MediQ Config Warning] ${startupAiStatus.message}`);
}
