import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { NotFoundError, ValidationError } from '../../../core/errors/AppError.js';
import { LOCALES, type Locale } from '../../../core/i18n/Locale.js';
import type { McpDeps } from '../McpServerFactory.js';
import { createRunner } from '../McpToolError.js';

const Uuid = z.uuid();
const IsoDate = z.iso.date();
const IsoDateTime = z.iso.datetime({ offset: true }).transform((v) => new Date(v));

const MAX_ARTIFACT_CHARS = 100_000;

export const ReportArgsSchema = z.object({
  projectId: Uuid,
  from: IsoDate,
  to: IsoDate,
  detail: z.enum(['task', 'subtask']).default('task'),
  language: z.enum(LOCALES).default('uk'),
  reportNumber: z.number().int().positive().max(1_000_000).optional(),
  executor: z.string().max(300).optional(),
  client: z.string().max(300).optional(),
  hourlyRate: z.number().min(0).max(100_000).optional(),
  exchangeRate: z.number().positive().max(10_000).nullable().optional(),
  paymentDetails: z.string().max(2000).optional(),
});

const READ_ONLY = { readOnlyHint: true, idempotentHint: true, openWorldHint: false } as const;

export function registerReadTools(server: McpServer, deps: McpDeps, userId: string, locale: Locale): void {
  const run = createRunner(locale, deps.logger);
  const { users, projects, workItems, timer, artifacts, exports, search, timezone } = deps;

  server.registerTool(
    'profile_get',
    {
      description:
        'Returns current user profile, default hourly rate, locale and server APP_TIMEZONE. Never returns secrets or payment details (those appear only in report tools).',
      inputSchema: z.object({}),
      annotations: READ_ONLY,
    },
    () =>
      run(async () => {
        const u = await users.findById(userId);
        if (!u) throw new NotFoundError('notFound.user');
        return {
          id: u.id,
          login: u.login,
          name: u.name,
          hourlyRate: u.hourlyRate,
          locale: u.locale,
          timezone,
          hasPaymentDetails: u.paymentDetails.trim().length > 0,
        };
      }),
  );

  server.registerTool(
    'search',
    {
      description:
        'Search subtasks, projects and artifacts. Empty query returns most recently tracked subtasks. Call first to resolve IDs.',
      inputSchema: z.object({ q: z.string().trim().max(200).default('') }),
      annotations: READ_ONLY,
    },
    ({ q }) =>
      run(async () => {
        const [subtasks, projectHits, artifactHits] = await Promise.all([
          search.subtasks(userId, q, 15),
          q ? search.projects(userId, q, 10) : Promise.resolve([]),
          q ? search.artifacts(userId, q, 10) : Promise.resolve([]),
        ]);
        return { subtasks, projects: projectHits, artifacts: artifactHits };
      }),
  );

  server.registerTool(
    'projects_list',
    {
      description: 'List all user projects with aggregated trackedSeconds and task/subtask counts.',
      inputSchema: z.object({}),
      annotations: READ_ONLY,
    },
    () => run(async () => ({ projects: await projects.list(userId) })),
  );

  server.registerTool(
    'project_get',
    {
      description: 'Get full project hierarchy (stages -> tasks -> subtasks) with progress and trackedSeconds.',
      inputSchema: z.object({ projectId: Uuid }),
      annotations: READ_ONLY,
    },
    ({ projectId }) => run(async () => ({ project: await projects.tree(userId, projectId) })),
  );

  server.registerTool(
    'task_get',
    {
      description: 'Get task details with subtasks, artifact metadata (without markdown bodies) and graph links.',
      inputSchema: z.object({ taskId: Uuid }),
      annotations: READ_ONLY,
    },
    ({ taskId }) =>
      run(async () => {
        const [task, graph] = await Promise.all([
          workItems.getTask(userId, taskId),
          artifacts.graph(userId, taskId),
        ]);
        return {
          task,
          artifacts: graph.artifacts.map((a) => ({
            id: a.id,
            title: a.title,
            kind: a.kind,
            hasFile: Boolean(a.file),
            file: a.file,
            posX: a.posX,
            posY: a.posY,
            updatedAt: a.updatedAt,
          })),
          links: graph.links,
        };
      }),
  );

  server.registerTool(
    'artifact_get',
    {
      description:
        'Get a single artifact with its markdown content (notes for file artifacts). Large text (>100k chars) is truncated.',
      inputSchema: z.object({ artifactId: Uuid }),
      annotations: READ_ONLY,
    },
    ({ artifactId }) =>
      run(async () => {
        const a = await artifacts.get(userId, artifactId);
        const truncated = a.content.length > MAX_ARTIFACT_CHARS;
        return {
          artifact: {
            id: a.id,
            taskId: a.taskId,
            title: a.title,
            kind: a.kind,
            content: truncated ? a.content.slice(0, MAX_ARTIFACT_CHARS) : a.content,
            truncated,
            file: a.file,
            posX: a.posX,
            posY: a.posY,
            createdAt: a.createdAt,
            updatedAt: a.updatedAt,
          },
        };
      }),
  );

  server.registerTool(
    'timer_get',
    {
      description: 'Get the currently running timer, or null if no timer is active.',
      inputSchema: z.object({}),
      annotations: READ_ONLY,
    },
    () => run(async () => ({ running: await timer.current(userId) })),
  );

  server.registerTool(
    'time_list',
    {
      description:
        'List time entries ordered newest first with exact SQL-aggregated totals. `from` inclusive, `to` exclusive (ISO-8601 with timezone offset).',
      inputSchema: z.object({
        projectId: Uuid.optional(),
        taskId: Uuid.optional(),
        from: IsoDateTime.optional(),
        to: IsoDateTime.optional(),
        limit: z.number().int().min(1).max(200).default(50),
      }),
      annotations: READ_ONLY,
    },
    ({ projectId, taskId, from, to, limit }) =>
      run(async () => {
        if (from && to && from >= to) throw new ValidationError('time.periodOrder');
        const filter = { projectId, taskId, from, to };
        const [entries, agg] = await Promise.all([
          timer.list(userId, { ...filter, limit }),
          timer.summarize(userId, filter),
        ]);
        return {
          entries,
          summary: {
            count: agg.count,
            totalSeconds: Math.round(agg.totalSeconds),
            totalHours: Math.round((agg.totalSeconds / 3600) * 100) / 100,
            hasRunning: agg.hasRunning,
          },
          hasMore: agg.count > entries.length,
        };
      }),
  );

  server.registerTool(
    'exchange_rate_get',
    {
      description: 'Fetch official USD->UAH rate from the National Bank of Ukraine (NBU) for a date (YYYY-MM-DD).',
      inputSchema: z.object({ date: IsoDate }),
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
    },
    ({ date }) => run(async () => ({ date, currency: 'USD', rate: await exports.exchangeRate(date) })),
  );

  server.registerTool(
    'export_defaults',
    {
      description:
        'Get default invoice/report fields for a project (next reportNumber, executor, client, hourlyRate, paymentDetails).',
      inputSchema: z.object({ projectId: Uuid }),
      annotations: READ_ONLY,
    },
    ({ projectId }) => run(async () => ({ defaults: await exports.defaults(userId, projectId) })),
  );

  server.registerTool(
    'export_preview',
    {
      description:
        'Preview a report snapshot without saving it. Running timers are excluded. Pass exchangeRate from exchange_rate_get to include the UAH total. Always call before export_create and confirm totals with the user.',
      inputSchema: ReportArgsSchema,
      annotations: READ_ONLY,
    },
    (req) =>
      run(async () => {
        const [snapshot, running] = await Promise.all([
          exports.preview(userId, req),
          timer.current(userId),
        ]);
        return {
          snapshot,
          hasRunningTimerInProject: running?.projectId === req.projectId,
        };
      }),
  );

  server.registerTool(
    'exports_list',
    {
      description: 'List saved report exports (metadata only, without heavy JSONB snapshots).',
      inputSchema: z.object({ projectId: Uuid.optional() }),
      annotations: READ_ONLY,
    },
    ({ projectId }) => run(async () => ({ exports: await exports.list(userId, projectId) })),
  );

  server.registerTool(
    'export_get',
    {
      description: 'Get a saved export with its immutable snapshot and relative download path.',
      inputSchema: z.object({ exportId: Uuid }),
      annotations: READ_ONLY,
    },
    ({ exportId }) =>
      run(async () => {
        const record = await exports.get(userId, exportId);
        return { export: record, downloadPath: `/api/exports/${record.id}/download` };
      }),
  );
}
