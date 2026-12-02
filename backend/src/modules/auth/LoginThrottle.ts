import type { Database } from '../../core/db/Database.js';
import { AppError } from '../../core/errors/AppError.js';

export class TooManyAttemptsError extends AppError {
  readonly status = 429;
  readonly code = 'TOO_MANY_ATTEMPTS';
  constructor(readonly retryAfterSec: number) {
    super('auth.tooManyAttempts', { retryAfterSec });
  }
}

export interface ThrottlePolicy {
  /** Failures allowed before the key gets locked. */
  maxFailures: number;
  lockMs: number;
  /** Failure counter is forgotten after this much quiet time. */
  resetAfterMs: number;
}

/**
 * Brute-force protection for login, persisted in Postgres so restarts don't reset it.
 * Tracks failures per login and per IP. After `maxFailures` failures the key is locked for `lockMs`;
 * every further failure while still over the limit locks it again, so an attacker gets at most
 * one guess per lock period. A successful login clears the login key.
 */
export class LoginThrottle {
  constructor(
    private readonly db: Database,
    private readonly policy: ThrottlePolicy = { maxFailures: 15, lockMs: 15 * 60_000, resetAfterMs: 24 * 3600_000 },
  ) {}

  private keys(login: string, ip: string): string[] {
    return [`login:${login.trim().toLowerCase()}`, `ip:${ip}`];
  }

  /** Throws TooManyAttemptsError if any key is currently locked. */
  async assertAllowed(login: string, ip: string): Promise<void> {
    const rows = await this.db.query<{ seconds: number }>(
      `SELECT CEIL(EXTRACT(EPOCH FROM (MAX(locked_until) - now())))::int AS seconds
       FROM login_throttle WHERE key = ANY($1) AND locked_until > now()`,
      [this.keys(login, ip)],
    );
    const seconds = rows[0]?.seconds;
    if (seconds && seconds > 0) throw new TooManyAttemptsError(seconds);
  }

  async registerFailure(login: string, ip: string): Promise<void> {
    const { maxFailures, lockMs, resetAfterMs } = this.policy;
    await this.db.query(
      `INSERT INTO login_throttle AS t (key, failures, last_failure)
       SELECT k, 1, now() FROM unnest($1::text[]) AS k
       ON CONFLICT (key) DO UPDATE SET
         failures = CASE WHEN t.last_failure < now() - make_interval(secs => $2::float8 / 1000) THEN 1 ELSE t.failures + 1 END,
         last_failure = now()`,
      [this.keys(login, ip), resetAfterMs],
    );
    await this.db.query(
      `UPDATE login_throttle SET locked_until = now() + make_interval(secs => $3::float8 / 1000)
       WHERE key = ANY($1) AND failures >= $2::int`,
      [this.keys(login, ip), maxFailures, lockMs],
    );
  }

  async registerSuccess(login: string): Promise<void> {
    await this.db.query('DELETE FROM login_throttle WHERE key = $1', [this.keys(login, '')[0]]);
  }
}
