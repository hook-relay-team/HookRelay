import { existsSync } from 'node:fs';
import { z } from 'zod';

if (existsSync('.env')) process.loadEnvFile('.env');

const bool = z.enum(['true', 'false']).transform((v) => v === 'true');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  MONGO_URI: z.string().min(1).default('mongodb://localhost:27017/hookrelay'),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:5173')
    .transform((v) =>
      v
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  APP_URL: z.string().url().default('http://localhost:5173'),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 chars'),
  ENCRYPTION_KEY: z
    .string()
    .refine(
      (v) => Buffer.from(v, 'base64').length === 32,
      'ENCRYPTION_KEY must be 32 bytes, base64',
    ),
  ACCESS_TOKEN_TTL_MIN: z.coerce.number().int().positive().default(15),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  SMTP_URL: z.string().optional().default(''),
  MAIL_FROM: z.string().default('HookRelay <no-reply@hookrelay.local>'),
  ALLOW_PRIVATE_TARGETS: bool.default(false),
  MAX_PAYLOAD_BYTES: z.coerce.number().int().positive().default(262_144),
  API_KEY_RATE_LIMIT_PER_MIN: z.coerce.number().int().positive().default(600),
  // For hosts with a single process (free tiers); otherwise run src/worker.ts separately.
  RUN_WORKER_IN_API: bool.default(false),
  WORKER_CONCURRENCY: z.coerce.number().int().positive().default(20),
  MAX_ENDPOINT_CONCURRENCY: z.coerce.number().int().positive().default(5),
  MOCK_RECEIVER_PORT: z.coerce.number().int().default(4100),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:');
  for (const issue of parsed.error.issues) {
    console.error(`  ${issue.path.join('.')}: ${issue.message}`);
  }
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === 'production';
