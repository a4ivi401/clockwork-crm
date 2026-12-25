import { createHash, randomBytes } from 'node:crypto';
import { NotFoundError, UnauthorizedError, ValidationError } from '../../core/errors/AppError.js';
import type { ApiTokenRecord, ApiTokenRepository } from './ApiTokenRepository.js';
import { MCP_SCOPES, type McpPrincipal, type McpScope } from './McpScopes.js';

const TOKEN_PREFIX = 'cw_pat_';

export const OAUTH_ACCESS_PREFIX = 'cw_oat_';

// Saving a report requires previewing it first, and the preview is a `read` tool.
export const normalizeScopes = (scopes: McpScope[]): McpScope[] => [
  ...new Set<McpScope>(scopes.includes('reports:write') ? ['read', ...scopes] : scopes),
];

export function hashToken(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

export class ApiTokenService {
  constructor(private readonly tokens: ApiTokenRepository) {}

  async issue(
    userId: string,
    name: string,
    scopes: McpScope[],
    expiresInDays?: number,
  ): Promise<{ plainToken: string; record: ApiTokenRecord }> {
    const uniqueScopes = normalizeScopes(scopes);
    if (uniqueScopes.length === 0) {
      throw new ValidationError('validation.invalidData');
    }
    const plainToken = `${TOKEN_PREFIX}${randomBytes(24).toString('base64url')}`;
    const expiresAt = expiresInDays ? new Date(Date.now() + expiresInDays * 86_400_000) : null;
    const record = await this.tokens.create({
      userId,
      name,
      tokenPrefix: plainToken.slice(0, 12),
      tokenHash: hashToken(plainToken),
      scopes: uniqueScopes,
      expiresAt,
    });
    return { plainToken, record };
  }

  async authenticate(bearerHeader: string | undefined): Promise<McpPrincipal> {
    if (!bearerHeader?.startsWith('Bearer ')) throw new UnauthorizedError('auth.required');
    const raw = bearerHeader.slice(7).trim();
    if (!raw.startsWith(TOKEN_PREFIX) && !raw.startsWith(OAUTH_ACCESS_PREFIX)) throw new UnauthorizedError('auth.invalidToken');

    const record = await this.tokens.findActiveByHash(hashToken(raw));
    if (!record) throw new UnauthorizedError('auth.invalidToken');

    void this.tokens.touch(record.id).catch(() => undefined);
    const allowed = new Set<string>(MCP_SCOPES);
    const scopes = new Set(record.scopes.filter((s): s is McpScope => allowed.has(s)));
    return { userId: record.userId, tokenId: record.id, scopes };
  }

  list(userId: string): Promise<ApiTokenRecord[]> {
    return this.tokens.listByUser(userId);
  }

  async revoke(userId: string, id: string): Promise<ApiTokenRecord> {
    const updated = await this.tokens.revoke(userId, id);
    if (!updated) throw new NotFoundError('notFound.apiToken');
    return updated;
  }

  async delete(userId: string, id: string): Promise<void> {
    if (!(await this.tokens.delete(userId, id))) throw new NotFoundError('notFound.apiToken');
  }
}
