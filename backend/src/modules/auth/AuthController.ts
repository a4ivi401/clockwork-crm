import { z } from 'zod';
import { BaseController } from '../../core/http/BaseController.js';
import { SESSION_COOKIE } from './AuthMiddleware.js';
import { TooManyAttemptsError } from './LoginThrottle.js';
import type { AuthService } from './AuthService.js';
import type { TokenService } from './TokenService.js';

const LoginSchema = z.object({
  login: z.string().trim().min(1).max(100),
  password: z.string().min(1).max(200),
});

export class AuthController extends BaseController {
  constructor(
    private readonly auth: AuthService,
    private readonly tokens: TokenService,
    private readonly cookieSecure: boolean,
  ) {
    super();
  }

  protected registerRoutes(): void {
    this.router.post(
      '/login',
      this.handle(async (req, res) => {
        const { login, password } = this.parse(LoginSchema, req.body);
        let result;
        try {
          result = await this.auth.login(login, password, req.ip ?? 'unknown');
        } catch (err) {
          if (err instanceof TooManyAttemptsError) res.setHeader('Retry-After', String(err.retryAfterSec));
          throw err;
        }
        const { token, user } = result;
        res.cookie(SESSION_COOKIE, token, {
          httpOnly: true,
          sameSite: 'lax',
          secure: this.cookieSecure,
          maxAge: this.tokens.ttlMs,
          path: '/',
        });
        return { user };
      }),
    );

    this.router.post(
      '/logout',
      this.handle(async (_req, res) => {
        res.clearCookie(SESSION_COOKIE, { path: '/' });
      }),
    );
  }
}
