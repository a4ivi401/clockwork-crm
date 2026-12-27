import { toNodeHandler, type NodeIncomingMessageLike } from '@modelcontextprotocol/node';
import { createMcpHandler, type McpHttpHandler } from '@modelcontextprotocol/server';
import { Router, type Request } from 'express';
import { UnauthorizedError } from '../../core/errors/AppError.js';
import type { PublicUrl } from '../../core/http/publicUrl.js';
import { DEFAULT_LOCALE, resolveLocale, type Locale } from '../../core/i18n/Locale.js';
import type { UserRepository } from '../users/UserRepository.js';
import type { ApiTokenService } from './ApiTokenService.js';
import { MCP_SCOPES, type McpScope } from './McpScopes.js';
import type { McpServerFactory } from './McpServerFactory.js';

interface McpAuthExtra {
  userId: string;
  tokenId: string;
  locale: Locale;
}

const VALID_SCOPES = new Set<string>(MCP_SCOPES);

/** Mounted at /api/mcp BEFORE the cookie auth middleware; uses Bearer PAT authentication. */
export class McpController {
  readonly router = Router();
  private readonly mcpHandler: McpHttpHandler;
  private readonly nodeHandler: ReturnType<typeof toNodeHandler>;

  constructor(
    private readonly tokens: ApiTokenService,
    private readonly users: UserRepository,
    private readonly factory: McpServerFactory,
    private readonly publicUrl: PublicUrl,
  ) {
    this.mcpHandler = createMcpHandler(({ authInfo }) => {
      const extra = authInfo?.extra as Partial<McpAuthExtra> | undefined;
      if (!authInfo || !extra?.userId || !extra?.tokenId) {
        throw new UnauthorizedError('auth.required');
      }
      const scopes = new Set(authInfo.scopes.filter((s): s is McpScope => VALID_SCOPES.has(s)));
      return this.factory.build(
        { userId: extra.userId, tokenId: extra.tokenId, scopes },
        extra.locale ?? DEFAULT_LOCALE,
      );
    });
    this.nodeHandler = toNodeHandler(this.mcpHandler);
  }

  build(): Router {
    this.router.all('/', (req, res, next) => {
      this.authenticate(req).then(
        () => next(),
        (err) => {
          // Points OAuth clients (claude.ai, Claude Code) to the sign-in discovery.
          const metadata = `${this.publicUrl(req)}/.well-known/oauth-protected-resource/api/mcp`;
          res.setHeader('WWW-Authenticate', `Bearer resource_metadata="${metadata}"`);
          next(err);
        },
      ).catch(next); // publicUrl may refuse the host
    });

    this.router.all('/', (req, res, next) => {
      void this.nodeHandler(req as NodeIncomingMessageLike, res, req.body).catch(next);
    });

    return this.router;
  }

  close(): Promise<void> {
    return this.mcpHandler.close();
  }

  private async authenticate(req: Request): Promise<void> {
    const principal = await this.tokens.authenticate(req.headers.authorization);
    const user = await this.users.findById(principal.userId);
    if (!user) throw new UnauthorizedError('auth.invalidToken');

    const locale = resolveLocale(req.headers['accept-language'], user.locale);

    (req as NodeIncomingMessageLike).auth = {
      token: principal.tokenId,
      clientId: principal.tokenId,
      scopes: [...principal.scopes],
      extra: { userId: principal.userId, tokenId: principal.tokenId, locale } satisfies McpAuthExtra,
    };
  }
}
