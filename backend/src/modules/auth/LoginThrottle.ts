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
  /** Failures allowed from one address before it gets locked. */
  maxFailures: number;
  /** Failures allowed for one login across all addresses. High, because this lock also hits the account's owner. */
  maxLoginFailures: number;
  lockMs: number;
  /** Failure counter is forgotten after this much quiet time. */
  resetAfterMs: number;
}

export interface LoginAttempt {
  ipKey: string;
  loginKey: string;
  /** Keys this attempt was counted against. */
  counted: string[];
}

interface Row {
  key: string;
  failures: number;
  lockedForSec: number | null;
  stale: boolean;
}

/**
 * Brute-force protection for login, persisted in Postgres so restarts don't reset it.
 * An attempt is counted as a failure before the password is checked and taken back on success, so parallel
 * requests can't slip past the limit. After `maxFailures` the address is locked for `lockMs`; every further
 * attempt while still over the limit locks it again, leaving one guess per lock period.
 *
 * Failures from one address never lock the login itself, otherwise anyone could keep a user out by knowing their
 * login. The login has its own much higher limit against distributed guessing, and an address stops adding to it
 * once it is over its own limit, so reaching it takes many addresses.
 */
export class LoginThrottle {
  constructor(
    private readonly db: Database,
    private readonly policy: ThrottlePolicy = {
      maxFailures: 15,
      maxLoginFailures: 300,
      lockMs: 15 * 60_000,
      resetAfterMs: 24 * 3600_000,
    },
  ) {}

  /** Counts the attempt up front. Throws TooManyAttemptsError if the address or the login is locked. */
  async reserve(login: string, ip: string): Promise<LoginAttempt> {
    const { maxFailures, maxLoginFailures, lockMs, resetAfterMs } = this.policy;
    const ipKey = `ip:${ip}`;
    const loginKey = `login:${login.trim().toLowerCase()}`;

    return this.db.transaction(async (tx) => {
      // Both statements take the keys in the same order in every transaction, so they can't deadlock.
      await tx.query('INSERT INTO login_throttle (key) VALUES ($1), ($2) ON CONFLICT DO NOTHING', [ipKey, loginKey]);
      const { rows } = await tx.query<Row>(
        `SELECT key, failures, CEIL(EXTRACT(EPOCH FROM (locked_until - now())))::int AS "lockedForSec",
           last_failure < now() - make_interval(secs => $2::float8 / 1000) AS stale
         FROM login_throttle WHERE key = ANY($1) ORDER BY key FOR UPDATE`,
        [[ipKey, loginKey], resetAfterMs],
      );
      const wait = Math.max(...rows.map((r) => r.lockedForSec ?? 0));
      if (wait > 0) throw new TooManyAttemptsError(wait);

      const count = async (key: string, limit: number): Promise<number> => {
        const row = rows.find((r) => r.key === key)!;
        const failures = row.stale ? 1 : row.failures + 1;
        await tx.query(
          `UPDATE login_throttle SET failures = $2,
             locked_until = CASE WHEN $3 THEN now() + make_interval(secs => $4::float8 / 1000) END,
             last_failure = CASE WHEN $5 THEN now() ELSE last_failure END
           WHERE key = $1`,
          [key, failures, failures >= limit, lockMs, row.stale],
        );
        return failures;
      };

      const counted = [ipKey];
      if ((await count(ipKey, maxFailures)) <= maxFailures) {
        await count(loginKey, maxLoginFailures);
        counted.push(loginKey);
      }
      return { ipKey, loginKey, counted };
    });
  }

  // Below, one row per statement: locking both at once in an unspecified order could deadlock with `reserve`.

  /** The failure is already counted; this only restarts the quiet period. */
  async registerFailure(attempt: LoginAttempt): Promise<void> {
    for (const key of attempt.counted) {
      await this.db.query('UPDATE login_throttle SET last_failure = now() WHERE key = $1', [key]);
    }
  }

  /** Clears the login's failures and takes this attempt back from the address, along with a lock it caused. */
  async registerSuccess(attempt: LoginAttempt): Promise<void> {
    await this.db.query('UPDATE login_throttle SET failures = GREATEST(failures - 1, 0), locked_until = NULL WHERE key = $1', [
      attempt.ipKey,
    ]);
    await this.db.query('UPDATE login_throttle SET failures = 0, locked_until = NULL WHERE key = $1', [attempt.loginKey]);
  }
}
