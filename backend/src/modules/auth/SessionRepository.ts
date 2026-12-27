import type { Database } from '../../core/db/Database.js';

export class SessionRepository {
  constructor(private readonly db: Database) {}

  /**
   * Opens a session, provided the password verified a moment ago is still the current one. FOR SHARE makes this
   * wait for a password change in progress, so an old password can't leave a session behind. Returns null if it changed.
   */
  async create(userId: string, passwordHash: string, ttlMs: number): Promise<string | null> {
    await this.db.query('DELETE FROM sessions WHERE user_id = $1 AND expires_at <= now()', [userId]);
    const [row] = await this.db.query<{ id: string }>(
      `WITH u AS (SELECT id FROM users WHERE id = $1 AND password_hash = $2 FOR SHARE)
       INSERT INTO sessions (user_id, expires_at)
       SELECT id, now() + make_interval(secs => $3::float8 / 1000) FROM u RETURNING id`,
      [userId, passwordHash, ttlMs],
    );
    return row?.id ?? null;
  }

  async isActive(id: string, userId: string): Promise<boolean> {
    const rows = await this.db.query('SELECT 1 FROM sessions WHERE id = $1 AND user_id = $2 AND expires_at > now()', [id, userId]);
    return rows.length > 0;
  }

  async delete(id: string): Promise<void> {
    await this.db.query('DELETE FROM sessions WHERE id = $1', [id]);
  }
}
