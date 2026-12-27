import { z } from 'zod';
import { BaseController } from '../../core/http/BaseController.js';
import { clientIp } from '../../core/http/clientIp.js';
import { RateLimiter } from '../../core/http/RateLimiter.js';
import { SESSION_COOKIE } from './AuthMiddleware.js';
import { TooManyAttemptsError } from './LoginThrottle.js';
import type { AuthService } from './AuthService.js';
import type { TokenService } from './TokenService.js';

const LoginSchema = z.object({
  login: z.string().trim().min(1).max(100),
  password: z.string().min(1).max(200),
});

export class AuthController extends BaseController {
  /** Caps bcrypt work per address regardless of the outcome; the failure lockout is LoginThrottle. */
  private readonly limiter = new RateLimiter(30, 60_000);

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
          const ip = clientIp(req);
          const wait = this.limiter.hit(ip);
          if (wait > 0) throw new TooManyAttemptsError(wait);
          result = await this.auth.login(login, password, ip);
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
      this.handle(async (req, res) => {
        await this.auth.logout(req.cookies?.[SESSION_COOKIE]);
        res.clearCookie(SESSION_COOKIE, { path: '/' });
      }),
    );
  }
}
