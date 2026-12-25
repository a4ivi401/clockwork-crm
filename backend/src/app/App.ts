import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import helmet from 'helmet';
import path from 'node:path';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import { createErrorHandler } from '../core/http/errorHandler.js';
import { resolveLocale } from '../core/i18n/Locale.js';
import { translate } from '../core/i18n/messages.js';
import type { Container } from './Container.js';

export class App {
  readonly express: Express;

  constructor(
    private readonly container: Container,
    private readonly logger: Logger,
  ) {
    this.express = express();
    this.configure();
  }

  private configure(): void {
    const app = this.express;
    const { config } = this.container;

    app.disable('x-powered-by');
    app.set('trust proxy', 1); // behind Caddy
    app.use(helmet({ contentSecurityPolicy: false })); // CSP is set by Caddy for the SPA
    app.use(pinoHttp({ logger: this.logger, autoLogging: { ignore: (req) => req.url === '/api/health' } }));
    app.use(express.json({ limit: '2mb' }));
    app.use(cookieParser());

    app.use(this.container.oauthController.discovery());

    const api = express.Router();
    api.get('/health', (_req, res) => {
      this.container.db.query('SELECT 1').then(
        () => res.json({ ok: true }),
        () => res.status(503).json({ ok: false }),
      );
    });

    for (const [path, controller] of Object.entries(this.container.publicControllers)) {
      api.use(path, controller.build());
    }

    // MCP uses Bearer PAT auth rather than the browser cw_session cookie.
    api.use('/mcp', this.container.mcpController.build());

    api.use('/oauth', this.container.oauthController.build());

    api.use(this.container.authMiddleware.handler);
    // Only avatars are public to signed-in users; artifact files go through ArtifactController's ownership check.
    api.use('/uploads/avatars', express.static(path.join(config.uploadDir, 'avatars'), { fallthrough: false, maxAge: '7d' }));
    for (const { path, controller } of this.container.protectedControllers) {
      api.use(path, controller.build());
    }
    api.use((req, res) =>
      res.status(404).json({ error: { code: 'NOT_FOUND', message: translate('notFound.route', resolveLocale(req.headers['accept-language'])) } }),
    );

    app.use('/api', api);
    app.use(createErrorHandler(this.logger));
  }
}
