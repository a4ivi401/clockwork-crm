import { Router, type Request, type Response, type NextFunction, type RequestHandler } from 'express';
import type { ZodType } from 'zod';
import { UnauthorizedError, ValidationError } from '../errors/AppError.js';
import { resolveLocale, type Locale } from '../i18n/Locale.js';

export type AuthedRequest = Request & { userId?: string; sessionId?: string };

/**
 * Base for all HTTP controllers. Subclasses register routes in `registerRoutes`
 * and use the helpers for validation and async error propagation.
 */
export abstract class BaseController {
  readonly router = Router();

  protected abstract registerRoutes(): void;

  /** Must be called by the composition root after construction. */
  build(): Router {
    this.registerRoutes();
    return this.router;
  }

  /** UI language of the request (the SPA sends it as Accept-Language). */
  protected locale(req: Request): Locale {
    return resolveLocale(req.headers['accept-language']);
  }

  protected handle(fn: (req: AuthedRequest, res: Response) => Promise<unknown>): RequestHandler {
    return (req: Request, res: Response, next: NextFunction) => {
      fn(req as AuthedRequest, res).then(
        (result) => {
          if (res.headersSent) return;
          if (result === undefined) res.status(204).end();
          else res.json(result);
        },
        next,
      );
    };
  }

  protected parse<T>(schema: ZodType<T>, data: unknown): T {
    const result = schema.safeParse(data);
    if (!result.success) {
      throw new ValidationError('validation.invalidData', result.error.issues);
    }
    return result.data;
  }

  protected userId(req: AuthedRequest): string {
    if (!req.userId) throw new UnauthorizedError();
    return req.userId;
  }

  protected param(req: Request, name: string): string {
    const value = req.params[name];
    if (typeof value !== 'string' || !/^[0-9a-f-]{36}$/i.test(value)) {
      throw new ValidationError('validation.invalidParam', undefined, { name });
    }
    return value;
  }
}
