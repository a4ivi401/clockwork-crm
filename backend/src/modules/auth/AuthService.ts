import { UnauthorizedError } from '../../core/errors/AppError.js';
import type { UserRepository } from '../users/UserRepository.js';
import { toProfile, type UserProfile } from '../users/User.js';
import type { PasswordHasher } from './PasswordHasher.js';
import type { LoginThrottle } from './LoginThrottle.js';
import type { TokenService } from './TokenService.js';

export class AuthService {
  /** Real hash of a random value, compared against when the login is unknown to equalize timing. */
  private readonly dummyHash: Promise<string>;

  constructor(
    private readonly users: UserRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
    private readonly throttle: LoginThrottle,
  ) {
    this.dummyHash = hasher.hash(crypto.randomUUID());
  }

  async login(login: string, password: string, ip: string): Promise<{ token: string; user: UserProfile }> {
    await this.throttle.assertAllowed(login, ip);
    const user = await this.users.findByLogin(login);
    const ok = await this.hasher.verify(password, user?.passwordHash ?? (await this.dummyHash));
    if (!user || !ok) {
      await this.throttle.registerFailure(login, ip);
      throw new UnauthorizedError('auth.invalidCredentials');
    }
    await this.throttle.registerSuccess(login);
    return { token: this.tokens.issue(user.id), user: toProfile(user) };
  }

  async authenticate(token: string | undefined): Promise<string> {
    if (!token) throw new UnauthorizedError();
    const userId = this.tokens.verify(token);
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedError();
    return user.id;
  }
}
