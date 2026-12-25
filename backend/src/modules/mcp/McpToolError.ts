import { AppError } from '../../core/errors/AppError.js';
import type { Locale } from '../../core/i18n/Locale.js';
import { translate } from '../../core/i18n/messages.js';

export type McpToolResult = {
  content: Array<{ type: 'text'; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

export function ok(data: Record<string, unknown>): McpToolResult {
  const text = JSON.stringify(data);
  return {
    content: [{ type: 'text', text }],
    // Normalize Date and other non-plain values so structuredContent matches serialized JSON.
    structuredContent: JSON.parse(text) as Record<string, unknown>,
  };
}

export function fail(code: string, message: string, details?: unknown): McpToolResult {
  const payload = details === undefined ? { code, message } : { code, message, details };
  return {
    isError: true,
    content: [{ type: 'text', text: JSON.stringify(payload) }],
  };
}

export interface ErrorLogger {
  error(details: object, message: string): void;
}

/** Binds `runTool` to the request's locale and the server log. */
export const createRunner = (locale: Locale, logger: ErrorLogger) => (fn: () => Promise<Record<string, unknown>>) =>
  runTool(locale, logger, fn);

export async function runTool(
  locale: Locale,
  logger: ErrorLogger,
  fn: () => Promise<Record<string, unknown>>,
): Promise<McpToolResult> {
  try {
    return ok(await fn());
  } catch (err) {
    if (err instanceof AppError) {
      return fail(err.code, translate(err.key, locale, err.params), err.details);
    }
    const pgCode = (err as { code?: string })?.code;
    if (pgCode === '22P02') return fail('VALIDATION_ERROR', translate('validation.invalidId', locale));
    if (pgCode === '23505') return fail('CONFLICT', translate('http.conflict', locale));
    // Anything else is a bug or an outage: keep the details in the log, not in the client's chat.
    logger.error({ err }, 'mcp tool failed');
    return fail('INTERNAL', translate('http.internal', locale));
  }
}
