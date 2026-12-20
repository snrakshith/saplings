import {config as loadDotEnv} from 'dotenv';
import {resolve} from 'node:path';
loadDotEnv({path:resolve(process.cwd(),'../../.env')});
import { z } from 'zod';

const booleanString = z.enum(['true','false']).default('false').transform(v => v === 'true');
const schema = z.object({
  NODE_ENV: z.enum(['development','test','production']).default('development'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  WEB_ORIGIN: z.string().url().default('http://localhost:5173'),
  MONGODB_URI: z.string().min(1),
  JWT_SECRET: z.string().min(32),
  COOKIE_SECURE: booleanString,
  REDIS_URL: z.string().url().optional(),
  CACHE_ENABLED: booleanString,
  QUEUE_ENABLED: booleanString,
  OTEL_ENABLED: booleanString,
  OTEL_SERVICE_NAME: z.string().default('sapling-api'),
  OTEL_EXPORTER_OTLP_ENDPOINT: z.string().url().optional(),
  METRICS_TOKEN: z.string().min(32),
});
const parsed = schema.safeParse(process.env);
if (!parsed.success) throw new Error(`Configuration error: ${parsed.error.message}`);
export const env = parsed.data;
if (env.NODE_ENV === 'production' && !env.COOKIE_SECURE) {
  throw new Error('COOKIE_SECURE must be enabled in production');
}
if ((env.CACHE_ENABLED || env.QUEUE_ENABLED) && !env.REDIS_URL) {
  throw new Error('REDIS_URL is required when caching or background jobs are enabled');
}
