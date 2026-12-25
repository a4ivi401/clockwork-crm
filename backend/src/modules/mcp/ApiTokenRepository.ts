import type { Database } from '../../core/db/Database.js';
import type { McpScope } from './McpScopes.js';

export interface ApiTokenRecord {
  id: string;
  userId: string;
  name: string;
  tokenPrefix: string;
  scopes: McpScope[];
  expiresAt: Date | null;
  revokedAt: Date | null;
  lastUsedAt: Date | null;
  createdAt: Date;
}

const SELECT = `id, user_id AS "userId", name, token_prefix AS "tokenPrefix", scopes,
  expires_at AS "expiresAt", revoked_at AS "revokedAt", last_used_at AS "lastUsedAt",
  created_at AS "createdAt"`;

export class ApiTokenRepository {
  constructor(private readonly db: Database) {}

  async findActiveByHash(tokenHash: string): Promise<ApiTokenRecord | null> {
    const [row] = await this.db.query<ApiTokenRecord>(
      `SELECT ${SELECT} FROM api_tokens
       WHERE token_hash = $1
         AND revoked_at IS NULL
         AND (expires_at IS NULL OR expires_at > now())
         AND (access_expires_at IS NULL OR access_expires_at > now())`,
      [tokenHash],
    );
    return row ?? null;
  }

  async findById(userId: string, id: string): Promise<ApiTokenRecord | null> {
    const [row] = await this.db.query<ApiTokenRecord>(
      `SELECT ${SELECT} FROM api_tokens WHERE id = $1 AND user_id = $2`,
      [id, userId],
    );
    return row ?? null;
  }

  async create(data: {
    userId: string;
    name: string;
    tokenPrefix: string;
    tokenHash: string;
    scopes: McpScope[];
    expiresAt: Date | null;
  }): Promise<ApiTokenRecord> {
    const [row] = await this.db.query<ApiTokenRecord>(
      `INSERT INTO api_tokens (user_id, name, token_prefix, token_hash, scopes, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${SELECT}`,
      [data.userId, data.name, data.tokenPrefix, data.tokenHash, data.scopes, data.expiresAt],
    );
    return row!;
  }

  listByUser(userId: string): Promise<ApiTokenRecord[]> {
    return this.db.query<ApiTokenRecord>(
      `SELECT ${SELECT} FROM api_tokens
       WHERE user_id = $1
       ORDER BY (revoked_at IS NOT NULL), created_at DESC`,
      [userId],
    );
  }

  async revoke(userId: string, id: string): Promise<ApiTokenRecord | null> {
    const [row] = await this.db.query<ApiTokenRecord>(
      `UPDATE api_tokens SET revoked_at = COALESCE(revoked_at, now())
       WHERE id = $1 AND user_id = $2 RETURNING ${SELECT}`,
      [id, userId],
    );
    return row ?? null;
  }

  async delete(userId: string, id: string): Promise<boolean> {
    const rows = await this.db.query('DELETE FROM api_tokens WHERE id = $1 AND user_id = $2 RETURNING id', [id, userId]);
    return rows.length > 0;
  }

  async touch(id: string): Promise<void> {
    // Throttle updates to at most once per minute per token.
    await this.db.query(
      `UPDATE api_tokens SET last_used_at = now()
       WHERE id = $1 AND (last_used_at IS NULL OR last_used_at < now() - interval '1 minute')`,
      [id],
    );
  }
}
