import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 chars'),
  JWT_TTL_HOURS: z.coerce.number().int().positive().default(24 * 7),
  UPLOAD_DIR: z.string().default('./uploads'),
  MAX_UPLOAD_MB: z.coerce.number().int().positive().max(2048).default(50),
  APP_TIMEZONE: z.string().default('Europe/Kyiv'),
  // Needed when the proxy chain does not forward the real scheme/host (used in OAuth discovery).
  PUBLIC_URL: z.preprocess((v) => v || undefined, z.url().optional()),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});

/** Immutable, validated application configuration. */
export class Config {
  readonly env: 'development' | 'production' | 'test';
  readonly port: number;
  readonly databaseUrl: string;
  readonly jwtSecret: string;
  readonly jwtTtlHours: number;
  readonly uploadDir: string;
  /** Size limit for artifact files. */
  readonly maxUploadBytes: number;
  readonly timezone: string;
  readonly cookieSecure: boolean;
  readonly publicUrl: string | undefined;

  private constructor(env: z.infer<typeof EnvSchema>) {
    this.env = env.NODE_ENV;
    this.port = env.PORT;
    this.databaseUrl = env.DATABASE_URL;
    this.jwtSecret = env.JWT_SECRET;
    this.jwtTtlHours = env.JWT_TTL_HOURS;
    this.uploadDir = env.UPLOAD_DIR;
    this.maxUploadBytes = env.MAX_UPLOAD_MB * 1024 * 1024;
    this.timezone = env.APP_TIMEZONE;
    this.cookieSecure = env.COOKIE_SECURE;
    this.publicUrl = env.PUBLIC_URL;
    Object.freeze(this);
  }

  static fromEnv(source: NodeJS.ProcessEnv = process.env): Config {
    const parsed = EnvSchema.safeParse(source);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      throw new Error(`Invalid environment: ${issues}`);
    }
    return new Config(parsed.data);
  }
}
