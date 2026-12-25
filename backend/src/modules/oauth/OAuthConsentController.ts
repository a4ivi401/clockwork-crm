import { z } from 'zod';
import { BaseController } from '../../core/http/BaseController.js';
import type { PublicUrl } from '../../core/http/publicUrl.js';
import { MCP_SCOPES } from '../mcp/McpScopes.js';
import type { OAuthService } from './OAuthService.js';

/** Query parameters of the authorization request, under their OAuth names. */
const Params = z.object({
  response_type: z.literal('code'),
  client_id: z.string().max(100),
  redirect_uri: z.string().max(500),
  code_challenge: z.string().min(43).max(128),
  code_challenge_method: z.literal('S256'),
  state: z.string().max(1000).optional(),
  scope: z.string().max(500).optional(),
  resource: z.string().max(500).optional(),
});
const Decision = z.object({ params: Params, scopes: z.array(z.enum(MCP_SCOPES)) });

const toRequest = (p: z.infer<typeof Params>) => ({
  clientId: p.client_id,
  redirectUri: p.redirect_uri,
  codeChallenge: p.code_challenge,
  state: p.state,
  scope: p.scope,
  resource: p.resource,
});

/** Mounted at /api/oauth behind cookie auth: the signed-in user approves or declines. */
export class OAuthConsentController extends BaseController {
  constructor(
    private readonly service: OAuthService,
    private readonly publicUrl: PublicUrl,
  ) {
    super();
  }

  protected registerRoutes(): void {
    this.router.get(
      '/request',
      this.handle(async (req) => {
        const request = toRequest(this.parse(Params, req.query));
        const { client: _client, ...shown } = await this.service.describe(request, `${this.publicUrl(req)}/api/mcp`);
        return shown;
      }),
    );
    this.router.post(
      '/consent',
      this.handle(async (req) => {
        const { params, scopes } = this.parse(Decision, req.body);
        const redirectTo = await this.service.decide(
          this.userId(req),
          toRequest(params),
          scopes,
          `${this.publicUrl(req)}/api/mcp`,
        );
        return { redirectTo };
      }),
    );
  }
}
