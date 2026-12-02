import jwt from 'jsonwebtoken';
import { UnauthorizedError } from '../../core/errors/AppError.js';

export class TokenService {
  constructor(
    private readonly secret: string,
    private readonly ttlHours: number,
  ) {}

  get ttlMs(): number {
    return this.ttlHours * 3600 * 1000;
  }

  issue(userId: string): string {
    return jwt.sign({}, this.secret, { subject: userId, expiresIn: `${this.ttlHours}h`, algorithm: 'HS256' });
  }

  verify(token: string): string {
    try {
      const payload = jwt.verify(token, this.secret, { algorithms: ['HS256'] });
      if (typeof payload === 'string' || !payload.sub) throw new Error('bad payload');
      return payload.sub;
    } catch {
      throw new UnauthorizedError('auth.sessionExpired');
    }
  }
}
