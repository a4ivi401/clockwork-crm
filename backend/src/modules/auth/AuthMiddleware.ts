import type { RequestHandler } from 'express';
import type { AuthedRequest } from '../../core/http/BaseController.js';
import type { AuthService } from './AuthService.js';

export const SESSION_COOKIE = 'cw_session';

export class AuthMiddleware {
  constructor(private readonly auth: AuthService) {}

  readonly handler: RequestHandler = (req, _res, next) => {
    this.auth
      .authenticate(req.cookies?.[SESSION_COOKIE])
      .then(({ userId, sessionId }) => {
        (req as AuthedRequest).userId = userId;
        (req as AuthedRequest).sessionId = sessionId;
        next();
      }, next);
  };
}
