import { z } from 'zod';

/** Host names from Caddy's SITE_ADDRESS ("crm.example.com", "https://a.com, b.com"); ":80" names no host. */
function siteHosts(address: string): string[] {
  return address
    .split(/[\s,]+/)
    .map((a) => a.replace(/^https?:\/\//, '').replace(/[:/].*$/, '').toLowerCase())
    .filter((h) => h && !h.includes('*'));
}

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 chars'),
  JWT_TTL_HOURS: z.coerce.number().int().positive().default(24 * 7),
  UPLOAD_DIR: z.string().default('./uploads'),
  MAX_UPLOAD_MB: z.coerce.number().int().positive().max(2048).default(50),
  APP_TIMEZONE: z.string().default('Europe/Kyiv'),
  // Public origin for OAuth discovery. In production, required unless SITE_ADDRESS names the domain.
  PUBLIC_URL: z.preprocess((v) => v || undefined, z.url().optional()),
  SITE_ADDRESS: z.string().default(''),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .optional(), // defaults to true in production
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
  /** Hosts a public URL may be derived from when PUBLIC_URL is unset; undefined = any (development only). */
  readonly trustedHosts: readonly string[] | undefined;

  private constructor(env: z.infer<typeof EnvSchema>) {
    this.env = env.NODE_ENV;
    this.port = env.PORT;
    this.databaseUrl = env.DATABASE_URL;
    this.jwtSecret = env.JWT_SECRET;
    this.jwtTtlHours = env.JWT_TTL_HOURS;
    this.uploadDir = env.UPLOAD_DIR;
    this.maxUploadBytes = env.MAX_UPLOAD_MB * 1024 * 1024;
    this.timezone = env.APP_TIMEZONE;
    this.cookieSecure = env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : env.NODE_ENV === 'production';
    this.publicUrl = env.PUBLIC_URL;
    this.trustedHosts =
      env.NODE_ENV === 'production' ? [...siteHosts(env.SITE_ADDRESS), 'localhost', '127.0.0.1'] : undefined;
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
