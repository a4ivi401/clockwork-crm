import type { Locale } from '../../core/i18n/Locale.js';
import type { Database } from '../../core/db/Database.js';
import { buildSet } from '../../core/db/sql.js';
import type { UserRecord } from './User.js';

interface Row {
  id: string;
  login: string;
  password_hash: string;
  name: string;
  avatar_path: string | null;
  hourly_rate: number;
  payment_details: string;
  locale: Locale;
  created_at: Date;
}

export class UserRepository {
  constructor(private readonly db: Database) {}

  private map(r: Row): UserRecord {
    return {
      id: r.id,
      login: r.login,
      passwordHash: r.password_hash,
      name: r.name,
      avatarPath: r.avatar_path,
      hourlyRate: r.hourly_rate,
      paymentDetails: r.payment_details,
      locale: r.locale,
      createdAt: r.created_at,
    };
  }

  async findById(id: string): Promise<UserRecord | null> {
    const [row] = await this.db.query<Row>('SELECT * FROM users WHERE id = $1', [id]);
    return row ? this.map(row) : null;
  }

  async findByLogin(login: string): Promise<UserRecord | null> {
    const [row] = await this.db.query<Row>('SELECT * FROM users WHERE lower(login) = lower($1)', [login]);
    return row ? this.map(row) : null;
  }

  async list(): Promise<UserRecord[]> {
    const rows = await this.db.query<Row>('SELECT * FROM users ORDER BY created_at');
    return rows.map((r) => this.map(r));
  }

  async create(data: { login: string; passwordHash: string; name: string }): Promise<UserRecord> {
    const [row] = await this.db.query<Row>(
      'INSERT INTO users(login, password_hash, name) VALUES ($1, $2, $3) RETURNING *',
      [data.login, data.passwordHash, data.name],
    );
    return this.map(row!);
  }

  async update(
    id: string,
    patch: Partial<Pick<UserRecord, 'name' | 'hourlyRate' | 'paymentDetails' | 'avatarPath' | 'locale'>>,
  ): Promise<UserRecord | null> {
    const set = buildSet(
      {
        name: 'name',
        hourlyRate: 'hourly_rate',
        paymentDetails: 'payment_details',
        locale: 'locale',
        avatarPath: 'avatar_path',
      },
      patch,
    );
    if (!set.sql) return this.findById(id);
    const [row] = await this.db.query<Row>(
      `UPDATE users SET ${set.sql}, updated_at = now() WHERE id = $${set.values.length + 1} RETURNING *`,
      [...set.values, id],
    );
    return row ? this.map(row) : null;
  }

  /** Sets the password and revokes the user's sessions, except `keepSessionId`. */
  async changePassword(id: string, passwordHash: string, keepSessionId?: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.query('UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1', [id, passwordHash]);
      await tx.query('DELETE FROM sessions WHERE user_id = $1 AND id IS DISTINCT FROM $2::uuid', [id, keepSessionId ?? null]);
    });
  }

  async delete(id: string): Promise<boolean> {
    const rows = await this.db.query('DELETE FROM users WHERE id = $1 RETURNING id', [id]);
    return rows.length > 0;
  }
}
