import { UnauthorizedError } from '../../core/errors/AppError.js';
import type { UserRepository } from '../users/UserRepository.js';
import { toProfile, type UserProfile } from '../users/User.js';
import type { PasswordHasher } from './PasswordHasher.js';
import type { LoginThrottle } from './LoginThrottle.js';
import type { SessionRepository } from './SessionRepository.js';
import type { SessionClaims, TokenService } from './TokenService.js';

export class AuthService {
  /** Real hash of a random value, compared against when the login is unknown to equalize timing. */
  private readonly dummyHash: Promise<string>;

  constructor(
    private readonly users: UserRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
    private readonly throttle: LoginThrottle,
    private readonly sessions: SessionRepository,
  ) {
    this.dummyHash = hasher.hash(crypto.randomUUID());
  }

  async login(login: string, password: string, ip: string): Promise<{ token: string; user: UserProfile }> {
    const attempt = await this.throttle.reserve(login, ip);
    const user = await this.users.findByLogin(login);
    const ok = await this.hasher.verify(password, user?.passwordHash ?? (await this.dummyHash));
    const sessionId = user && ok ? await this.sessions.create(user.id, user.passwordHash, this.tokens.ttlMs) : null;
    if (!user || !sessionId) {
      await this.throttle.registerFailure(attempt);
      throw new UnauthorizedError('auth.invalidCredentials');
    }
    await this.throttle.registerSuccess(attempt);
    return { token: this.tokens.issue({ userId: user.id, sessionId }), user: toProfile(user) };
  }

  async authenticate(token: string | undefined): Promise<SessionClaims> {
    if (!token) throw new UnauthorizedError();
    const claims = this.tokens.verify(token);
    // Sessions are deleted together with their user, so an active one implies the user exists.
    if (!(await this.sessions.isActive(claims.sessionId, claims.userId))) throw new UnauthorizedError('auth.sessionExpired');
    return claims;
  }

  /** Revokes the session behind the token; a missing or invalid token has nothing to revoke. */
  async logout(token: string | undefined): Promise<void> {
    if (!token) return;
    let claims: SessionClaims;
    try {
      claims = this.tokens.verify(token);
    } catch {
      return;
    }
    await this.sessions.delete(claims.sessionId);
  }
}
