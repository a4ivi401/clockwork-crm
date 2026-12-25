import type { ErrorRequestHandler } from 'express';
import type { Logger } from 'pino';
import { AppError } from '../errors/AppError.js';
import { resolveLocale } from '../i18n/Locale.js';
import { translate } from '../i18n/messages.js';

export function createErrorHandler(logger: Logger): ErrorRequestHandler {
  return (err, req, res, _next) => {
    const locale = resolveLocale(req.headers['accept-language']);
    if (err instanceof AppError) {
      res
        .status(err.status)
        .json({ error: { code: err.code, message: translate(err.key, locale, err.params), details: err.details } });
      return;
    }
    // Postgres: invalid uuid / FK violation surfaced from user input
    if (err?.code === '22P02') {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: translate('validation.invalidId', locale) } });
      return;
    }
    if (err?.code === '23505') {
      // unique violation, e.g. two timers started concurrently
      res.status(409).json({ error: { code: 'CONFLICT', message: translate('http.conflict', locale) } });
      return;
    }
    if (err?.type === 'entity.parse.failed') {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: translate('validation.invalidData', locale) } });
      return;
    }
    if (err?.type === 'entity.too.large' || err?.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({ error: { code: 'TOO_LARGE', message: translate('http.tooLarge', locale) } });
      return;
    }
    if (err?.name === 'MulterError') {
      // wrong field name, too many files/fields, …
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: translate('validation.invalidData', locale) } });
      return;
    }
    logger.error({ err }, 'unhandled error');
    res.status(500).json({ error: { code: 'INTERNAL', message: translate('http.internal', locale) } });
  };
}
