import express, { Router, type Request, type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import { clientIp } from '../../core/http/clientIp.js';
import type { PublicUrl } from '../../core/http/publicUrl.js';
import { RateLimiter } from '../../core/http/RateLimiter.js';
import { MCP_SCOPES } from '../mcp/McpScopes.js';
import { OAuthError } from './OAuthError.js';
import type { OAuthService } from './OAuthService.js';

const Registration = z.object({
  client_name: z.string().trim().min(1).max(100).default('Claude'),
  redirect_uris: z.array(z.string().max(500)).min(1).max(10),
});
const TokenRequest = z.discriminatedUnion('grant_type', [
  z.object({
    grant_type: z.literal('authorization_code'),
    client_id: z.string(),
    code: z.string(),
    redirect_uri: z.string(),
    code_verifier: z.string().min(43).max(128),
  }),
  z.object({ grant_type: z.literal('refresh_token'), client_id: z.string(), refresh_token: z.string() }),
]);

/** The anonymous side of OAuth: discovery documents, client registration and the token endpoint. */
export class OAuthController {
  private readonly registrations = new RateLimiter(20, 60_000);

  constructor(
    private readonly service: OAuthService,
    private readonly publicUrl: PublicUrl,
  ) {}

  /** Mounted at the site root: `/.well-known/…` (RFC 9728 and RFC 8414). */
  discovery(): Router {
    const router = Router();
    router.get(['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/api/mcp'], (req, res) => {
      const base = this.publicUrl(req);
      res.json({
        resource: `${base}/api/mcp`,
        resource_name: 'Clockwork CRM',
        authorization_servers: [base],
        scopes_supported: MCP_SCOPES,
        bearer_methods_supported: ['header'],
      });
    });
    router.get('/.well-known/oauth-authorization-server', (req, res) => {
      const base = this.publicUrl(req);
      res.json({
        issuer: base,
        authorization_endpoint: `${base}/oauth/authorize`, // the consent page of the SPA
        token_endpoint: `${base}/api/oauth/token`,
        registration_endpoint: `${base}/api/oauth/register`,
        response_types_supported: ['code'],
        grant_types_supported: ['authorization_code', 'refresh_token'],
        code_challenge_methods_supported: ['S256'],
        token_endpoint_auth_methods_supported: ['none'],
        scopes_supported: [...MCP_SCOPES, 'offline_access'],
      });
    });
    return router;
  }

  /** Mounted at /api/oauth before the cookie auth. */
  build(): Router {
    const router = Router();
    router.post(
      '/register',
      this.handle(async (req, res) => {
        const ip = clientIp(req);
        if (this.registrations.hit(ip) > 0) throw new OAuthError('temporarily_unavailable', 'Too many registrations');
        const parsed = Registration.safeParse(req.body);
        if (!parsed.success) throw new OAuthError('invalid_redirect_uri', 'redirect_uris is required');
        const client = await this.service.register(parsed.data.client_name, parsed.data.redirect_uris, ip);
        res.status(201).json({
          client_id: client.id,
          client_name: client.name,
          redirect_uris: client.redirectUris,
          grant_types: ['authorization_code', 'refresh_token'],
          response_types: ['code'],
          token_endpoint_auth_method: 'none',
        });
      }),
    );
    router.post(
      '/token',
      express.urlencoded({ extended: false, limit: '10kb' }),
      this.handle(async (req, res) => {
        const grantType = (req.body as { grant_type?: unknown } | undefined)?.grant_type;
        if (grantType !== 'authorization_code' && grantType !== 'refresh_token') {
          throw new OAuthError('unsupported_grant_type', 'Unsupported grant_type');
        }
        const parsed = TokenRequest.safeParse(req.body);
        if (!parsed.success) throw new OAuthError('invalid_request', 'Missing or malformed parameters');
        const body = parsed.data;
        res.json(
          body.grant_type === 'refresh_token'
            ? await this.service.refresh(body.client_id, body.refresh_token)
            : await this.service.exchangeCode({
                code: body.code,
                clientId: body.client_id,
                redirectUri: body.redirect_uri,
                codeVerifier: body.code_verifier,
              }),
        );
      }),
    );
    return router;
  }

  private handle(fn: (req: Request, res: Response) => Promise<void>): RequestHandler {
    return async (req, res, next) => {
      res.setHeader('Cache-Control', 'no-store');
      try {
        await fn(req, res);
      } catch (err) {
        if (!(err instanceof OAuthError)) return next(err);
        res.status(err.code === 'temporarily_unavailable' ? 503 : 400).json({ error: err.code, error_description: err.message });
      }
    };
  }
}
