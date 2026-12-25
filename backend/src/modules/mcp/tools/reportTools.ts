import type { McpServer } from '@modelcontextprotocol/server';
import type { Locale } from '../../../core/i18n/Locale.js';
import type { McpDeps } from '../McpServerFactory.js';
import { createRunner } from '../McpToolError.js';
import { ReportArgsSchema } from './readTools.js';

export function registerReportTools(server: McpServer, deps: McpDeps, userId: string, locale: Locale): void {
  const run = createRunner(locale, deps.logger);
  const { exports, timer } = deps;

  server.registerTool(
    'export_create',
    {
      description:
        'Persist an immutable report snapshot (invoice). NOT idempotent. Always call export_preview and confirm totals with the user first. Fails if period has no closed time entries. For a UAH total, pass exchangeRate (get it with exchange_rate_get); without it the saved report has no UAH amount (warning NO_EXCHANGE_RATE).',
      inputSchema: ReportArgsSchema,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    (req) =>
      run(async () => {
        const [record, running] = await Promise.all([
          exports.create(userId, req),
          timer.current(userId),
        ]);
        const warnings: string[] = [];
        if (running?.projectId === req.projectId) warnings.push('RUNNING_TIMER_EXCLUDED');
        if (record.exchangeRate === null) warnings.push('NO_EXCHANGE_RATE');
        return {
          export: record,
          downloadPath: `/api/exports/${record.id}/download`,
          warnings,
        };
      }),
  );
}
