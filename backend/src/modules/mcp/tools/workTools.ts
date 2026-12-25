import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { ValidationError } from '../../../core/errors/AppError.js';
import type { Locale } from '../../../core/i18n/Locale.js';
import type { McpDeps } from '../McpServerFactory.js';
import { createRunner } from '../McpToolError.js';

const Uuid = z.uuid();
const Name = z.string().trim().min(1).max(300);
const Position = z.number().int().min(0).max(1_000_000);
const Coord = z.number().finite().min(-1e6).max(1e6);
const HexColor = z.string().regex(/^#[0-9a-f]{6}$/i);

// Separate defaults-free patch schemas (zod 4 applies .default() even inside .partial()).
const ProjectUpdateSchema = z.object({
  projectId: Uuid,
  name: z.string().trim().min(1).max(200).optional(),
  clientName: z.string().trim().max(200).optional(),
  description: z.string().max(5000).optional(),
  color: HexColor.optional(),
  hourlyRate: z.number().min(0).max(100_000).nullable().optional(),
});

const StageUpdateSchema = z.object({
  stageId: Uuid,
  name: Name.optional(),
  position: Position.optional(),
});

const TaskUpdateSchema = z.object({
  taskId: Uuid,
  title: Name.optional(),
  description: z.string().max(20_000).optional(),
  isDone: z.boolean().optional(),
  position: Position.optional(),
  stageId: Uuid.optional(),
});

const SubtaskUpdateSchema = z.object({
  subtaskId: Uuid,
  title: Name.optional(),
  isDone: z.boolean().optional(),
  position: Position.optional(),
  taskId: Uuid.optional(),
});

const ArtifactUpdateSchema = z.object({
  artifactId: Uuid,
  title: Name.optional(),
  kind: z.enum(['doc', 'note', 'link', 'other']).optional(),
  content: z.string().max(1_000_000).optional(),
  posX: Coord.optional(),
  posY: Coord.optional(),
});

const ensureNonEmpty = (patch: Record<string, unknown>) => {
  if (Object.values(patch).every((v) => v === undefined)) {
    throw new ValidationError('validation.emptyPatch');
  }
};

export function registerWorkTools(server: McpServer, deps: McpDeps, userId: string, locale: Locale): void {
  const run = createRunner(locale, deps.logger);
  const { projects, workItems, artifacts } = deps;

  server.registerTool(
    'project_create',
    {
      description: 'Create a new project (with an initial default stage). NOT idempotent.',
      inputSchema: z.object({
        name: z.string().trim().min(1).max(200),
        clientName: z.string().trim().max(200).default(''),
        description: z.string().max(5000).default(''),
        color: HexColor.default('#6366f1'),
        hourlyRate: z.number().min(0).max(100_000).nullable().default(null),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    (input) => run(async () => ({ project: await projects.create(userId, input, locale) })),
  );

  server.registerTool(
    'project_update',
    {
      description: 'Update project metadata (name, clientName, description, color, hourlyRate). Requires at least one field.',
      inputSchema: ProjectUpdateSchema,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    ({ projectId, ...patch }) =>
      run(async () => {
        ensureNonEmpty(patch);
        return { project: await projects.update(userId, projectId, patch) };
      }),
  );

  server.registerTool(
    'stage_create',
    {
      description: 'Create a stage inside a project. NOT idempotent.',
      inputSchema: z.object({ projectId: Uuid, name: Name }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    ({ projectId, name }) =>
      run(async () => ({ stage: await workItems.createStage(userId, projectId, name) })),
  );

  server.registerTool(
    'stage_update',
    {
      description: 'Rename or reorder a stage. Requires at least one field.',
      inputSchema: StageUpdateSchema,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    ({ stageId, ...patch }) =>
      run(async () => {
        ensureNonEmpty(patch);
        return { stage: await workItems.updateStage(userId, stageId, patch) };
      }),
  );

  server.registerTool(
    'task_create',
    {
      description: 'Create a task inside a stage. NOT idempotent.',
      inputSchema: z.object({
        stageId: Uuid,
        title: Name,
        description: z.string().max(20_000).default(''),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    ({ stageId, title, description }) =>
      run(async () => ({ task: await workItems.createTask(userId, stageId, { title, description }) })),
  );

  server.registerTool(
    'task_update',
    {
      description:
        'Update a task (title, description, isDone, position, or move to another stage within the same project). Requires at least one field.',
      inputSchema: TaskUpdateSchema,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    ({ taskId, ...patch }) =>
      run(async () => {
        ensureNonEmpty(patch);
        return { task: await workItems.updateTask(userId, taskId, patch) };
      }),
  );

  server.registerTool(
    'subtask_create',
    {
      description: 'Create a subtask inside a task (time tracking runs on subtasks). NOT idempotent.',
      inputSchema: z.object({ taskId: Uuid, title: Name }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    ({ taskId, title }) =>
      run(async () => ({ subtask: await workItems.createSubtask(userId, taskId, title) })),
  );

  server.registerTool(
    'subtask_update',
    {
      description: 'Update a subtask (title, isDone, position, taskId). Requires at least one field.',
      inputSchema: SubtaskUpdateSchema,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    ({ subtaskId, ...patch }) =>
      run(async () => {
        ensureNonEmpty(patch);
        return { subtask: await workItems.updateSubtask(userId, subtaskId, patch) };
      }),
  );

  server.registerTool(
    'artifact_create',
    {
      description: 'Create a markdown artifact (note, doc, link or other) on a task graph. NOT idempotent.',
      inputSchema: z.object({
        taskId: Uuid,
        title: Name,
        kind: z.enum(['doc', 'note', 'link', 'other']).default('note'),
        content: z.string().max(1_000_000).default(''),
        posX: Coord.default(0),
        posY: Coord.default(0),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    ({ taskId, ...input }) =>
      run(async () => ({ artifact: await artifacts.create(userId, taskId, input) })),
  );

  server.registerTool(
    'artifact_update',
    {
      description: 'Update an artifact (title, kind, content, posX, posY). Requires at least one field.',
      inputSchema: ArtifactUpdateSchema,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    ({ artifactId, ...patch }) =>
      run(async () => {
        ensureNonEmpty(patch);
        return { artifact: await artifacts.update(userId, artifactId, patch) };
      }),
  );

  server.registerTool(
    'artifact_link',
    {
      description: 'Create or update a labeled directed link between two artifacts belonging to the same task.',
      inputSchema: z.object({
        taskId: Uuid,
        sourceId: Uuid,
        targetId: Uuid,
        label: z.string().max(200).default(''),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    ({ taskId, sourceId, targetId, label }) =>
      run(async () => ({ link: await artifacts.link(userId, taskId, sourceId, targetId, label) })),
  );

  server.registerTool(
    'artifact_unlink',
    {
      description: 'Delete a link between two artifacts.',
      inputSchema: z.object({ linkId: Uuid }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
    },
    ({ linkId }) =>
      run(async () => {
        await artifacts.unlink(userId, linkId);
        return { deleted: true, linkId };
      }),
  );
}
