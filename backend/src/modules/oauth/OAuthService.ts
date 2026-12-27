import { createHash, randomBytes } from 'node:crypto';
import { ValidationError } from '../../core/errors/AppError.js';
import { MCP_SCOPES, type McpScope } from '../mcp/McpScopes.js';
import { hashToken, normalizeScopes, OAUTH_ACCESS_PREFIX } from '../mcp/ApiTokenService.js';
import { OAuthError } from './OAuthError.js';
import type { OAuthClient, OAuthRepository, TokenPair } from './OAuthRepository.js';
import { isAllowedRedirectUri, matchesRedirectUri } from './redirectUris.js';

const CODE_TTL_MS = 5 * 60_000;
const ACCESS_TTL_S = 3600;
/** Sliding: every refresh extends the connection. */
const REFRESH_TTL_MS = 90 * 86_400_000;
/** Clients nobody approved yet. Over the total the oldest are dropped, so nobody can block registration for others. */
const UNUSED_CLIENTS = { perIp: 20, total: 500 };

export interface AuthorizationRequest {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  state?: string;
  scope?: string;
  resource?: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  refresh_token: string;
  scope: string;
}

const secret = (prefix: string) => `${prefix}${randomBytes(32).toString('base64url')}`;
const sameResource = (a: string, b: string) => a.replace(/\/$/, '') === b.replace(/\/$/, '');

/** Authorization code flow with PKCE for public clients. */
export class OAuthService {
  constructor(private readonly repo: OAuthRepository) {}

  async register(name: string, redirectUris: string[], ip: string): Promise<OAuthClient> {
    if (!redirectUris.every(isAllowedRedirectUri)) {
      throw new OAuthError('invalid_redirect_uri', 'Only Claude redirect URIs are accepted');
    }
    const client = await this.repo.registerClient(name, redirectUris, ip, UNUSED_CLIENTS);
    if (!client) throw new OAuthError('temporarily_unavailable', 'Too many pending registrations');
    return client;
  }

  /** What the consent screen shows. Rejects anything that must never be redirected to. */
  async describe(request: AuthorizationRequest, resource: string) {
    const client = await this.repo.findClient(request.clientId);
    if (!client || !matchesRedirectUri(client.redirectUris, request.redirectUri)) {
      throw new ValidationError('oauth.invalidRequest');
    }
    if (request.resource && !sameResource(request.resource, resource)) throw new ValidationError('oauth.invalidRequest');
    const asked = new Set(request.scope?.split(' ') ?? MCP_SCOPES);
    return {
      client,
      clientName: client.name,
      redirectHost: new URL(request.redirectUri).host,
      requestedScopes: MCP_SCOPES.filter((s) => asked.has(s)),
    };
  }

  /** Returns the URL to send the browser back to. An empty scope list means the user declined. */
  async decide(userId: string, request: AuthorizationRequest, scopes: McpScope[], resource: string): Promise<string> {
    const { client } = await this.describe(request, resource);
    const target = new URL(request.redirectUri);
    if (request.state) target.searchParams.set('state', request.state);
    if (scopes.length === 0) {
      target.searchParams.set('error', 'access_denied');
      return target.toString();
    }
    const code = secret('cw_code_');
    await this.repo.saveCode(
      hashToken(code),
      {
        clientId: client.id,
        userId,
        redirectUri: request.redirectUri,
        codeChallenge: request.codeChallenge,
        scopes: normalizeScopes(scopes),
      },
      new Date(Date.now() + CODE_TTL_MS),
    );
    target.searchParams.set('code', code);
    return target.toString();
  }

  async exchangeCode(input: { code: string; clientId: string; redirectUri: string; codeVerifier: string }): Promise<TokenResponse> {
    const grant = await this.repo.takeCode(hashToken(input.code));
    const challenge = createHash('sha256').update(input.codeVerifier).digest('base64url');
    if (!grant || grant.clientId !== input.clientId || grant.redirectUri !== input.redirectUri || grant.codeChallenge !== challenge) {
      throw new OAuthError('invalid_grant', 'Authorization code is invalid or expired');
    }
    const client = (await this.repo.findClient(grant.clientId))!;
    const { pair, response } = this.issue(grant.scopes);
    await this.repo.createGrant(client, grant.userId, grant.scopes, pair);
    return response;
  }

  async refresh(clientId: string, refreshToken: string): Promise<TokenResponse> {
    const used = hashToken(refreshToken);
    const { pair, response } = this.issue([]);
    const scopes = await this.repo.rotate(clientId, used, pair);
    if (!scopes) {
      await this.repo.revokeReplayed(used);
      throw new OAuthError('invalid_grant', 'Refresh token is invalid or expired');
    }
    return { ...response, scope: scopes.join(' ') };
  }

  private issue(scopes: McpScope[]): { pair: TokenPair; response: TokenResponse } {
    const access = secret(OAUTH_ACCESS_PREFIX);
    const refresh = secret('cw_ort_');
    return {
      pair: {
        accessHash: hashToken(access),
        refreshHash: hashToken(refresh),
        accessExpiresAt: new Date(Date.now() + ACCESS_TTL_S * 1000),
        expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
      },
      response: { access_token: access, token_type: 'Bearer', expires_in: ACCESS_TTL_S, refresh_token: refresh, scope: scopes.join(' ') },
    };
  }
}
