import type { Database } from '../../core/db/Database.js';
import type { McpScope } from '../mcp/McpScopes.js';

export interface OAuthClient {
  id: string;
  name: string;
  redirectUris: string[];
}

export interface OAuthCode {
  clientId: string;
  userId: string;
  redirectUri: string;
  codeChallenge: string;
  scopes: McpScope[];
}

export interface TokenPair {
  accessHash: string;
  refreshHash: string;
  accessExpiresAt: Date;
  expiresAt: Date;
}

const UNUSED_CLIENT = 'NOT EXISTS (SELECT 1 FROM api_tokens t WHERE t.oauth_client_id = c.id)';

export class OAuthRepository {
  constructor(private readonly db: Database) {}

  /**
   * Registration is anonymous, so clients nobody ever approved are dropped after a day, and their number is limited:
   * over `perIp` returns null, over `total` the oldest make room. The advisory lock makes count-and-insert atomic.
   */
  async registerClient(
    name: string,
    redirectUris: string[],
    ip: string,
    limits: { perIp: number; total: number },
  ): Promise<OAuthClient | null> {
    return this.db.transaction(async (tx) => {
      await tx.query(`SELECT pg_advisory_xact_lock(hashtext('oauth_clients.register'))`);
      await tx.query(`DELETE FROM oauth_clients c WHERE c.created_at < now() - interval '1 day' AND ${UNUSED_CLIENT}`);
      await tx.query('DELETE FROM oauth_codes WHERE expires_at < now()');
      const { rows: counted } = await tx.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM oauth_clients c WHERE c.registered_ip = $1 AND ${UNUSED_CLIENT}`,
        [ip],
      );
      if (counted[0]!.n >= limits.perIp) return null;
      await tx.query(
        `DELETE FROM oauth_clients WHERE id IN (
           SELECT c.id FROM oauth_clients c WHERE ${UNUSED_CLIENT} ORDER BY c.created_at DESC OFFSET $1)`,
        [limits.total - 1],
      );
      const { rows } = await tx.query<OAuthClient>(
        `INSERT INTO oauth_clients (name, redirect_uris, registered_ip) VALUES ($1, $2, $3)
         RETURNING id, name, redirect_uris AS "redirectUris"`,
        [name, redirectUris, ip],
      );
      return rows[0]!;
    });
  }

  async findClient(id: string): Promise<OAuthClient | null> {
    const [row] = await this.db.query<OAuthClient>(
      'SELECT id, name, redirect_uris AS "redirectUris" FROM oauth_clients WHERE id::text = $1',
      [id],
    );
    return row ?? null;
  }

  async saveCode(codeHash: string, code: OAuthCode, expiresAt: Date): Promise<void> {
    await this.db.query(
      `INSERT INTO oauth_codes (code_hash, client_id, user_id, redirect_uri, code_challenge, scopes, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [codeHash, code.clientId, code.userId, code.redirectUri, code.codeChallenge, code.scopes, expiresAt],
    );
  }

  /** Codes are single use: reading one removes it. */
  async takeCode(codeHash: string): Promise<OAuthCode | null> {
    const [row] = await this.db.query<OAuthCode>(
      `DELETE FROM oauth_codes WHERE code_hash = $1 AND expires_at > now()
       RETURNING client_id AS "clientId", user_id AS "userId", redirect_uri AS "redirectUri",
         code_challenge AS "codeChallenge", scopes`,
      [codeHash],
    );
    return row ?? null;
  }

  async createGrant(client: OAuthClient, userId: string, scopes: McpScope[], pair: TokenPair): Promise<void> {
    await this.db.query(
      `INSERT INTO api_tokens (user_id, name, token_prefix, token_hash, scopes, expires_at,
         oauth_client_id, access_expires_at, refresh_hash)
       VALUES ($1, $2, 'OAuth', $3, $4, $5, $6, $7, $8)`,
      [userId, client.name, pair.accessHash, scopes, pair.expiresAt, client.id, pair.accessExpiresAt, pair.refreshHash],
    );
  }

  /** Atomically swaps both tokens of a live grant; returns its scopes, or null if the refresh token is not current. */
  async rotate(clientId: string, refreshHash: string, pair: TokenPair): Promise<McpScope[] | null> {
    const [row] = await this.db.query<{ scopes: McpScope[] }>(
      `UPDATE api_tokens SET token_hash = $3, refresh_hash = $4, previous_refresh_hash = $2,
         access_expires_at = $5, expires_at = $6
       WHERE oauth_client_id::text = $1 AND refresh_hash = $2 AND revoked_at IS NULL AND expires_at > now()
       RETURNING scopes`,
      [clientId, refreshHash, pair.accessHash, pair.refreshHash, pair.accessExpiresAt, pair.expiresAt],
    );
    return row?.scopes ?? null;
  }

  async revokeReplayed(refreshHash: string): Promise<void> {
    await this.db.query('UPDATE api_tokens SET revoked_at = now() WHERE previous_refresh_hash = $1 AND revoked_at IS NULL', [
      refreshHash,
    ]);
  }
}
