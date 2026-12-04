import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const DEFAULT_JWT_ACCESS = 'chinaeasy_super_secret_access_jwt_key_2026_xyz';
const DEFAULT_JWT_REFRESH = 'chinaeasy_super_secret_refresh_jwt_key_2026_abc';

/**
 * Giá trị mẫu trong .env.example. Nếu người dùng copy .env.example -> .env mà chưa điền,
 * các giá trị này (hoặc chuỗi rỗng) sẽ bị bỏ qua để hệ thống dùng cấu hình mặc định.
 */
const PLACEHOLDER_VALUES = new Set([
  'your_email@gmail.com',
  'your_16_digit_gmail_app_password',
  'ChinaEasy <your_email@gmail.com>',
  'mock-google-client-id-chinaeasy.apps.googleusercontent.com',
  'mock-google-client-secret',
]);

export function cleanEnvValue(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed || PLACEHOLDER_VALUES.has(trimmed)) return undefined;
  return trimmed;
}

const baseEnvSchema = z.object({
  PORT: z.string().default('5000').transform((v) => parseInt(v, 10)),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),

  // Database Switch: 'sqlite' (dev/test local) | 'turso' (cloud libSQL)
  DATABASE_BACKEND: z.enum(['sqlite', 'turso']).default('sqlite'),
  DATABASE_URL: z.string().default('file:./dev.db'),
  TURSO_DATABASE_URL: z.string().optional(),
  TURSO_AUTH_TOKEN: z.string().optional(),

  JWT_ACCESS_SECRET: z.string().default(DEFAULT_JWT_ACCESS),
  JWT_REFRESH_SECRET: z.string().default(DEFAULT_JWT_REFRESH),
  JWT_ACCESS_EXPIRES_IN: z.string().default('1h'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('30d'),
  MAX_CONCURRENT_SESSIONS: z
    .string()
    .default('3')
    .transform((v) => {
      const parsed = parseInt(v, 10);
      return Number.isFinite(parsed) && parsed >= 1 ? parsed : 3;
    }),

  REDIS_URL: z.string().default('redis://127.0.0.1:6379'),
  USE_MEMORY_REDIS: z
    .string()
    .default('true')
    .transform((v) => v === 'true'),
  GOOGLE_CLIENT_ID: z
    .string()
    .default('236710689789-ipu0ad4sdke0paakb5ujmu0ukq9b4mc9.apps.googleusercontent.com'),
  GOOGLE_CLIENT_SECRET: z.string().default(''),
  GOOGLE_CALLBACK_URL: z
    .string()
    .default('http://localhost:5000/api/v1/auth/google/callback'),
  CLIENT_URL: z.string().default('http://localhost:5173'),

  SMTP_HOST: z.string().default('smtp.gmail.com'),
  SMTP_PORT: z.string().default('465').transform((v) => parseInt(v, 10)),
  SMTP_USER: z.string().default('hieuhoanghuu436@gmail.com'),
  SMTP_PASS: z.string().default('nxax fptz ldpt txyu'),
  SMTP_FROM: z.string().default('ChinaEasy <hieuhoanghuu436@gmail.com>'),
  VAPID_PUBLIC_KEY: z
    .string()
    .default('BLmqwm52lA6xZWyp7WxNYRXDfmHsEjTh5f-JwC3QJpDxHfHtu6PWiQ9S0bhKIIuKEfdxadViQXrzsfffHSpsryg'),
  VAPID_PRIVATE_KEY: z.string().default('cOlOhSiSVwi5z7VyYHhemkhRWWGJbIfRxR-pWrfM1k8'),
  VAPID_SUBJECT: z.string().default('mailto:hieuhoanghuu436@gmail.com'),

  // Media Storage Switch: 'local' | 'r2' | 'supabase'
  MEDIA_BACKEND: z.enum(['local', 'r2', 'supabase']).default('local'),

  // Cloudflare R2 Object Storage (Server-only — tương thích cả exam & practice)
  CF_ACCOUNT_ID: z.string().optional(),
  R2_ACCOUNT_ID: z.string().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  R2_BUCKET_NAME: z.string().optional(),
  R2_PUBLIC_URL: z.string().optional(),

  // Supabase Storage Fallback (Free 1GB, không cần thẻ tín dụng)
  SUPABASE_URL: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  SUPABASE_BUCKET_NAME: z.string().optional(),
});

const envSchema = baseEnvSchema.superRefine((data, ctx) => {
  if (data.NODE_ENV === 'production') {
    if (data.JWT_ACCESS_SECRET === DEFAULT_JWT_ACCESS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_ACCESS_SECRET'],
        message: 'JWT_ACCESS_SECRET must not use the default value in production.',
      });
    }
    if (data.JWT_REFRESH_SECRET === DEFAULT_JWT_REFRESH) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_REFRESH_SECRET'],
        message: 'JWT_REFRESH_SECRET must not use the default value in production.',
      });
    }
  }
});

const parsed = envSchema.safeParse(
  Object.fromEntries(
    Object.keys(baseEnvSchema.shape).map((key) => [key, cleanEnvValue(process.env[key])])
  )
);

if (!parsed.success) {
  console.error('Invalid environment variables:', parsed.error.format());
  process.exit(1);
}

export const env = parsed.data;
