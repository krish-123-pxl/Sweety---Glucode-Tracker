import { z } from 'zod';

const environmentSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  CLIENT_ORIGIN: z.url().refine((value) => {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && url.origin === value;
  }, 'CLIENT_ORIGIN must be an HTTP(S) origin without a path or trailing slash'),
  APP_TIMEZONE: z
    .string()
    .default('Asia/Kolkata')
    .refine((value) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: value });
        return true;
      } catch {
        return false;
      }
    }, 'APP_TIMEZONE must be a supported IANA timezone'),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }).optional(),
  REPORT_CACHE_TTL_SECONDS: z.coerce
    .number()
    .int()
    .min(1)
    .max(86400)
    .default(300),
  JWT_SECRET: z
    .string()
    .regex(/^[a-f0-9]{64}$/i, 'JWT_SECRET must be a 32-byte hex string'),
});

export function parseEnvironment(input: Record<string, string | undefined>) {
  return environmentSchema.parse(input);
}

export type Environment = z.infer<typeof environmentSchema>;

export const reminderEnvironment = environmentSchema
  .pick({
    DATABASE_URL: true,
    APP_TIMEZONE: true,
  })
  .extend({
    REMINDER_REDIS_URL: z.url({ protocol: /^rediss?$/ }),
    REMINDER_TIME: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .default('21:00'),
  });
