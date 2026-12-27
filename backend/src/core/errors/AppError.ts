import { translate, type MessageKey } from '../i18n/messages.js';

type Params = Record<string, string | number>;

/**
 * Base class for errors that map to an HTTP response. Carries a message key; the error handler renders it
 * in the request's language. `message` holds the Russian text for logs.
 */
export abstract class AppError extends Error {
  abstract readonly status: number;
  abstract readonly code: string;

  constructor(
    readonly key: MessageKey,
    readonly details?: unknown,
    readonly params?: Params,
  ) {
    super(translate(key, 'ru', params));
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  readonly status = 400;
  readonly code = 'VALIDATION_ERROR';
}

export class UnauthorizedError extends AppError {
  readonly status = 401;
  readonly code = 'UNAUTHORIZED';
  constructor(key: MessageKey = 'auth.required') {
    super(key);
  }
}

export type NotFoundKey = Extract<MessageKey, `notFound.${string}`>;

export class NotFoundError extends AppError {
  readonly status = 404;
  readonly code = 'NOT_FOUND';
  constructor(key: NotFoundKey) {
    super(key);
  }
}

export class ConflictError extends AppError {
  readonly status = 409;
  readonly code = 'CONFLICT';
}

export class ExternalServiceError extends AppError {
  readonly status = 502;
  readonly code = 'EXTERNAL_SERVICE_ERROR';
}

/** The request came to a host that is neither PUBLIC_URL nor SITE_ADDRESS. */
export class MisconfiguredHostError extends AppError {
  readonly status = 421;
  readonly code = 'UNKNOWN_HOST';
}
