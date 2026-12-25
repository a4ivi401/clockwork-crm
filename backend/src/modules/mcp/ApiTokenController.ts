import { z } from 'zod';
import { BaseController } from '../../core/http/BaseController.js';
import type { ApiTokenService } from './ApiTokenService.js';
import { MCP_SCOPES } from './McpScopes.js';

const CreateTokenSchema = z.object({
  name: z.string().trim().min(1).max(100),
  scopes: z.array(z.enum(MCP_SCOPES)).min(1),
  expiresInDays: z.number().int().min(1).max(3650).nullable().optional(),
});

/** Mounted at /api/mcp-tokens behind cookie auth; manages personal access tokens for MCP. */
export class ApiTokenController extends BaseController {
  constructor(private readonly service: ApiTokenService) {
    super();
  }

  protected registerRoutes(): void {
    const r = this.router;

    r.get('/', this.handle((req) => this.service.list(this.userId(req))));

    r.post(
      '/',
      this.handle(async (req, res) => {
        const body = this.parse(CreateTokenSchema, req.body);
        const { plainToken, record } = await this.service.issue(
          this.userId(req),
          body.name,
          body.scopes,
          body.expiresInDays ?? undefined,
        );
        res.status(201);
        return { token: record, plainToken };
      }),
    );

    r.post(
      '/:id/revoke',
      this.handle((req) => this.service.revoke(this.userId(req), this.param(req, 'id'))),
    );

    r.delete(
      '/:id',
      this.handle((req) => this.service.delete(this.userId(req), this.param(req, 'id'))),
    );
  }
}
