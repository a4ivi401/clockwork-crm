import jwt from 'jsonwebtoken';
import { UnauthorizedError } from '../../core/errors/AppError.js';

export interface SessionClaims {
  userId: string;
  sessionId: string;
}

export class TokenService {
  constructor(
    private readonly secret: string,
    private readonly ttlHours: number,
  ) {}

  get ttlMs(): number {
    return this.ttlHours * 3600 * 1000;
  }

  issue({ userId, sessionId }: SessionClaims): string {
    return jwt.sign({}, this.secret, { subject: userId, jwtid: sessionId, expiresIn: `${this.ttlHours}h`, algorithm: 'HS256' });
  }

  verify(token: string): SessionClaims {
    try {
      const payload = jwt.verify(token, this.secret, { algorithms: ['HS256'] });
      if (typeof payload === 'string' || !payload.sub || !payload.jti) throw new Error('bad payload');
      return { userId: payload.sub, sessionId: payload.jti };
    } catch {
      throw new UnauthorizedError('auth.sessionExpired');
    }
  }
}
