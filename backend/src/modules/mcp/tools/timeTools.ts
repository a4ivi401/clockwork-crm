import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { ValidationError } from '../../../core/errors/AppError.js';
import type { Locale } from '../../../core/i18n/Locale.js';
import { hasScope } from '../McpScopes.js';
import type { McpDeps } from '../McpServerFactory.js';
import { createRunner } from '../McpToolError.js';

const Uuid = z.uuid();
const IsoDateTime = z.iso.datetime({ offset: true }).transform((v) => new Date(v));

// No .default() on patch fields (zod 4 applies defaults even when keys are omitted).
const TimeUpdateSchema = z.object({
  entryId: Uuid,
  subtaskId: Uuid.optional(),
  startedAt: IsoDateTime.optional(),
  endedAt: IsoDateTime.nullable().optional(),
  note: z.string().max(1000).optional(),
});

export function registerTimeTools(
  server: McpServer,
  deps: McpDeps,
  userId: string,
  scopes: ReadonlySet<string>,
  locale: Locale,
): void {
  const run = createRunner(locale, deps.logger);
  const { timer } = deps;

  if (hasScope(scopes, 'time:write')) {
    server.registerTool(
      'timer_start',
      {
        description:
          'Start timer on a subtask. Atomically stops any previously running timer in the same transaction and returns both `started` and `stopped`.',
        inputSchema: z.object({
          subtaskId: Uuid,
          note: z.string().max(1000).default(''),
        }),
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
      },
      ({ subtaskId, note }) =>
        run(async () => {
          const { started, stopped } = await timer.startWithPrev(userId, subtaskId, note);
          return { started, stopped };
        }),
    );

    server.registerTool(
      'timer_stop',
      {
        description: 'Stop the currently running timer. Safe when idle (returns wasRunning: false).',
        inputSchema: z.object({}),
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
      },
      () =>
        run(async () => {
          const stopped = await timer.stop(userId);
          return { stopped, wasRunning: stopped !== null };
        }),
    );

    server.registerTool(
      'time_add',
      {
        description:
          'Add a completed manual time entry (max 24h, endedAt <= now). NOT idempotent — do not retry blindly. Check returned warnings for overlaps.',
        inputSchema: z.object({
          subtaskId: Uuid,
          startedAt: IsoDateTime,
          endedAt: IsoDateTime,
          note: z.string().max(1000).default(''),
        }),
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
      },
      (input) =>
        run(async () => {
          const entry = await timer.addManual(userId, input);
          const overlappingEntryIds = await timer.findOverlappingIds(userId, input.startedAt, input.endedAt, entry.id);
          return {
            entry,
            warnings: overlappingEntryIds.length > 0 ? ['OVERLAP'] : [],
            overlappingEntryIds,
          };
        }),
    );

    server.registerTool(
      'time_update',
      {
        description:
          'Patch an existing time entry. Requires at least one field. Pass endedAt: null to resume a stopped entry (fails with CONFLICT if another timer is running).',
        inputSchema: TimeUpdateSchema,
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
      },
      ({ entryId, ...patch }) =>
        run(async () => {
          if (Object.values(patch).every((v) => v === undefined)) {
            throw new ValidationError('validation.emptyPatch');
          }
          return { entry: await timer.update(userId, entryId, patch) };
        }),
    );
  }

  if (hasScope(scopes, 'time:delete')) {
    server.registerTool(
      'time_delete',
      {
        description: 'Permanently delete a time entry. Destructive — always confirm with the user first.',
        inputSchema: z.object({ entryId: Uuid }),
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
      },
      ({ entryId }) =>
        run(async () => {
          await timer.delete(userId, entryId);
          return { deleted: true, entryId };
        }),
    );
  }
}
