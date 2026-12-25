import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createMcpHandler } from '@modelcontextprotocol/server';
import type { ArtifactService } from '../src/modules/artifacts/ArtifactService.js';
import type { ExportService } from '../src/modules/exports/ExportService.js';
import type { ApiTokenRecord, ApiTokenRepository } from '../src/modules/mcp/ApiTokenRepository.js';
import { ApiTokenService } from '../src/modules/mcp/ApiTokenService.js';
import { MCP_SCOPES, type McpScope } from '../src/modules/mcp/McpScopes.js';
import { McpServerFactory, type McpDeps } from '../src/modules/mcp/McpServerFactory.js';
import { runTool } from '../src/modules/mcp/McpToolError.js';
import type { ProjectService } from '../src/modules/projects/ProjectService.js';
import type { SearchRepository } from '../src/modules/search/SearchRepository.js';
import type { WorkItemService } from '../src/modules/tasks/WorkItemService.js';
import type { TimerService } from '../src/modules/time/TimerService.js';
import type { UserRepository } from '../src/modules/users/UserRepository.js';
import {
  ConflictError,
  ExternalServiceError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../src/core/errors/AppError.js';
import { resolveLocale } from '../src/core/i18n/Locale.js';

// ---------- Helpers ----------

function createInMemoryTokenRepo() {
  const store = new Map<string, ApiTokenRecord & { tokenHash: string }>();
  const repo = {
    async create(data: {
      userId: string;
      name: string;
      tokenPrefix: string;
      tokenHash: string;
      scopes: McpScope[];
      expiresAt: Date | null;
    }) {
      const rec = {
        id: `tok-${store.size + 1}`,
        ...data,
        revokedAt: null,
        lastUsedAt: null,
        createdAt: new Date(),
      };
      store.set(data.tokenHash, rec);
      return rec;
    },
    async findActiveByHash(hash: string) {
      const r = store.get(hash);
      if (!r || r.revokedAt) return null;
      if (r.expiresAt && r.expiresAt <= new Date()) return null;
      return r;
    },
    async findById(userId: string, id: string) {
      for (const r of store.values()) if (r.id === id && r.userId === userId) return r;
      return null;
    },
    async listByUser(userId: string) {
      return [...store.values()].filter((r) => r.userId === userId);
    },
    async revoke(userId: string, id: string) {
      for (const r of store.values()) {
        if (r.id === id && r.userId === userId) {
          r.revokedAt = r.revokedAt ?? new Date();
          return r;
        }
      }
      return null;
    },
    async delete(userId: string, id: string) {
      for (const [k, r] of store.entries()) {
        if (r.id === id && r.userId === userId) {
          store.delete(k);
          return true;
        }
      }
      return false;
    },
    async touch() {},
  };
  return repo as unknown as ApiTokenRepository;
}

const ID = {
  project: '10000000-0000-4000-8000-000000000001',
  stage: '10000000-0000-4000-8000-000000000002',
  task: '10000000-0000-4000-8000-000000000003',
  subtask: '10000000-0000-4000-8000-000000000004',
  entry: '10000000-0000-4000-8000-000000000005',
  artifact: '10000000-0000-4000-8000-000000000006',
  artifact2: '10000000-0000-4000-8000-000000000007',
  link: '10000000-0000-4000-8000-000000000008',
  exp: '10000000-0000-4000-8000-000000000009',
};

function createTestMcpHandler() {
  const bigContent = 'x'.repeat(100_050);
  const capturedPatches: Record<string, Record<string, unknown>> = {};
  const runningEntry = {
    id: ID.entry,
    projectId: ID.project,
    subtaskId: ID.subtask,
    startedAt: new Date('2026-12-22T07:00:00Z'),
    endedAt: null,
    seconds: 600,
    note: 'run',
  };

  const deps: McpDeps = {
    timezone: 'Europe/Kyiv',
    logger: { error: () => undefined },
    users: {
      async findById(id: string) {
        return {
          id,
          login: 'dev',
          name: 'Dev',
          hourlyRate: 75,
          locale: 'ru',
          paymentDetails: 'UA123',
          passwordHash: 'SECRET_HASH',
          avatarPath: '/secret/path.png',
          createdAt: new Date(),
        };
      },
    } as unknown as UserRepository,
    search: {
      async subtasks() { return [{ id: ID.subtask, title: 'Sub' }]; },
      async projects() { return [{ id: ID.project, name: 'Proj' }]; },
      async artifacts() { return [{ id: ID.artifact, title: 'Art' }]; },
    } as unknown as SearchRepository,
    projects: {
      async list() { return [{ id: ID.project, name: 'Proj', trackedSeconds: 3600 }]; },
      async tree(_u: string, id: string) { return { id, name: 'Proj', stages: [] }; },
      async create(_u: string, input: Record<string, unknown>) { return { id: ID.project, ...input }; },
      async update(_u: string, id: string, patch: Record<string, unknown>) {
        capturedPatches.project = patch;
        return { id, ...patch };
      },
    } as unknown as ProjectService,
    workItems: {
      async getTask(_u: string, id: string) { return { id, title: 'Task', subtasks: [] }; },
      async createStage(_u: string, projectId: string, name: string) { return { id: ID.stage, projectId, name }; },
      async updateStage(_u: string, id: string, patch: Record<string, unknown>) {
        capturedPatches.stage = patch;
        return { id, ...patch };
      },
      async createTask(_u: string, stageId: string, input: Record<string, unknown>) {
        return { id: ID.task, stageId, ...input };
      },
      async updateTask(_u: string, id: string, patch: Record<string, unknown>) {
        capturedPatches.task = patch;
        return { id, ...patch };
      },
      async createSubtask(_u: string, taskId: string, title: string) { return { id: ID.subtask, taskId, title }; },
      async updateSubtask(_u: string, id: string, patch: Record<string, unknown>) {
        capturedPatches.subtask = patch;
        return { id, ...patch };
      },
    } as unknown as WorkItemService,
    artifacts: {
      async graph() {
        return {
          artifacts: [
            {
              id: ID.artifact,
              title: 'Big',
              kind: 'doc',
              content: 'SECRET_BODY',
              file: { name: 'a.pdf', mime: 'application/pdf', size: 10 },
              posX: 1,
              posY: 2,
              updatedAt: new Date(),
            },
          ],
          links: [{ id: ID.link, taskId: ID.task, sourceId: ID.artifact, targetId: ID.artifact2, label: 'ref' }],
        };
      },
      async get(_u: string, id: string) {
        return {
          id,
          taskId: ID.task,
          title: 'Big',
          kind: 'doc',
          content: bigContent,
          file: null,
          posX: 0,
          posY: 0,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
      },
      async create(_u: string, taskId: string, input: Record<string, unknown>) {
        return { id: ID.artifact, taskId, ...input };
      },
      async update(_u: string, id: string, patch: Record<string, unknown>) {
        capturedPatches.artifact = patch;
        return { id, ...patch };
      },
      async link(_u: string, taskId: string, sourceId: string, targetId: string, label: string) {
        return { id: ID.link, taskId, sourceId, targetId, label };
      },
      async unlink() {},
    } as unknown as ArtifactService,
    timer: {
      async current() { return runningEntry; },
      async startWithPrev(_u: string, subtaskId: string, note: string) {
        return {
          started: { ...runningEntry, id: 'new', subtaskId, note },
          stopped: { ...runningEntry, endedAt: new Date() },
        };
      },
      async stop() { return { ...runningEntry, endedAt: new Date() }; },
      async list(_u: string, filter: { limit?: number }) {
        assert.equal(filter.limit, 2);
        return [
          { ...runningEntry, id: 'e1' },
          { ...runningEntry, id: 'e2' },
        ];
      },
      async summarize() { return { count: 1500, totalSeconds: 54000, hasRunning: true }; },
      async addManual(_u: string, input: Record<string, unknown>) {
        return { id: ID.entry, ...input, seconds: 3600 };
      },
      async findOverlappingIds() { return ['overlap-1']; },
      async update(_u: string, id: string, patch: Record<string, unknown>) {
        capturedPatches.time = patch;
        if (patch.endedAt === null) throw new ConflictError('timer.alreadyRunning');
        return { id, ...patch };
      },
      async delete() {},
    } as unknown as TimerService,
    exports: {
      async exchangeRate(date: string) {
        if (date === '2026-01-01') throw new ExternalServiceError('rate.noRate');
        return 41.5;
      },
      async defaults() {
        return { reportNumber: 4, executor: 'Dev', client: 'Acme', hourlyRate: 75, paymentDetails: 'UA123' };
      },
      async preview(_u: string, req: { from: string; to: string }) {
        return {
          version: 1,
          projectName: 'Proj',
          periodFrom: req.from,
          periodTo: req.to,
          rows: [],
          totals: { hours: 0, usd: 0, uah: null },
        };
      },
      async create(_u: string, req: { projectId: string; from: string }) {
        if (req.from === '2025-01-01') throw new ValidationError('export.empty');
        return { id: ID.exp, projectId: req.projectId, reportNumber: 4, totalHours: 10, totalUsd: 750 };
      },
      async list() { return [{ id: ID.exp, reportNumber: 4 }]; },
      async get(_u: string, id: string) { return { id, reportNumber: 4, snapshot: { version: 1 } }; },
    } as unknown as ExportService,
  };

  const factory = new McpServerFactory(deps);
  const handler = createMcpHandler(({ authInfo }) => {
    const extra = authInfo!.extra as { userId: string; tokenId: string; locale: 'ru' | 'uk' | 'en' };
    return factory.build(
      { userId: extra.userId, tokenId: extra.tokenId, scopes: new Set(authInfo!.scopes as McpScope[]) },
      extra.locale,
    );
  });

  let seq = 1;
  async function rpc(scopes: readonly string[], method: string, params: Record<string, unknown> = {}) {
    const body = { jsonrpc: '2.0', id: seq++, method, params };
    const req = new Request('http://local/api/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify(body),
    });
    const res = await handler.fetch(req, {
      authInfo: { token: 't', clientId: 't', scopes: [...scopes], extra: { userId: 'u1', tokenId: 't1', locale: 'ru' } },
      parsedBody: body,
    });
    const text = await res.text();
    const json = text.startsWith('event:')
      ? JSON.parse(text.split('data: ')[1]!.split('\n')[0]!)
      : JSON.parse(text);
    return { status: res.status, json };
  }

  return { handler, rpc, capturedPatches };
}

// ---------- Tests ----------

test('resolveLocale respects custom fallback for missing or unsupported Accept-Language', () => {
  assert.equal(resolveLocale(undefined), 'ru');
  assert.equal(resolveLocale(undefined, 'uk'), 'uk');
  assert.equal(resolveLocale('*', 'uk'), 'uk');
  assert.equal(resolveLocale('de-DE,fr;q=0.8', 'en'), 'en');
  assert.equal(resolveLocale('uk-UA,en;q=0.9', 'ru'), 'uk');
  assert.equal(resolveLocale('en', 'uk'), 'en');
});

test('ApiTokenService.issue hashes token with sha256 and deduplicates scopes', async () => {
  const service = new ApiTokenService(createInMemoryTokenRepo());
  const { plainToken, record } = await service.issue('u1', 'claude', ['read', 'read', 'time:write'], 30);
  assert.ok(plainToken.startsWith('cw_pat_'));
  assert.equal(record.tokenPrefix, plainToken.slice(0, 12));
  assert.deepEqual(record.scopes, ['read', 'time:write']);
  assert.equal(
    (record as ApiTokenRecord & { tokenHash: string }).tokenHash,
    createHash('sha256').update(plainToken).digest('hex'),
  );
  assert.ok(record.expiresAt instanceof Date);
});

test('ApiTokenService.issue rejects empty scopes', async () => {
  const service = new ApiTokenService(createInMemoryTokenRepo());
  await assert.rejects(() => service.issue('u1', 'empty', []), ValidationError);
});

test('ApiTokenService.authenticate validates header, prefix, active, revoked, expired and unknown scopes', async () => {
  const service = new ApiTokenService(createInMemoryTokenRepo());
  await assert.rejects(() => service.authenticate(undefined), UnauthorizedError);
  await assert.rejects(() => service.authenticate('Basic abc'), UnauthorizedError);
  await assert.rejects(() => service.authenticate('Bearer wrong_prefix'), UnauthorizedError);
  await assert.rejects(() => service.authenticate('Bearer cw_pat_nonexistent'), UnauthorizedError);

  const { plainToken, record } = await service.issue('u1', 'active', ['read', 'reports:write']);
  const p = await service.authenticate(`Bearer ${plainToken}`);
  assert.equal(p.userId, 'u1');
  assert.equal(p.tokenId, record.id);
  assert.deepEqual([...p.scopes].sort(), ['read', 'reports:write']);

  await service.revoke('u1', record.id);
  await assert.rejects(() => service.authenticate(`Bearer ${plainToken}`), UnauthorizedError);

  const exp = await service.issue('u1', 'expired', ['read'], 1);
  exp.record.expiresAt = new Date(Date.now() - 1000);
  await assert.rejects(() => service.authenticate(`Bearer ${exp.plainToken}`), UnauthorizedError);

  const weird = await service.issue('u1', 'weird', ['read']);
  (weird.record.scopes as string[]).push('admin:godmode');
  const wp = await service.authenticate(`Bearer ${weird.plainToken}`);
  assert.deepEqual([...wp.scopes], ['read']);
});

test('ApiTokenService.revoke and delete enforce ownership', async () => {
  const service = new ApiTokenService(createInMemoryTokenRepo());
  const { record } = await service.issue('u1', 'owned', ['read']);
  await assert.rejects(() => service.revoke('u2', record.id), NotFoundError);
  await assert.rejects(() => service.delete('u2', record.id), NotFoundError);
  await service.delete('u1', record.id);
  await assert.rejects(() => service.delete('u1', record.id), NotFoundError);
});

test('runTool maps AppError, PG 22P02, PG 23505, and hides unknown errors', async () => {
  const logged: unknown[] = [];
  const log = { error: (details: object) => void logged.push(details) };
  const r1 = await runTool('en', log, async () => { throw new NotFoundError('notFound.project'); });
  assert.equal(r1.isError, true);
  assert.deepEqual(JSON.parse(r1.content[0]!.text), { code: 'NOT_FOUND', message: 'Project not found' });

  const r2 = await runTool('uk', log, async () => { throw Object.assign(new Error('bad uuid'), { code: '22P02' }); });
  assert.equal(r2.isError, true);
  assert.equal(JSON.parse(r2.content[0]!.text).code, 'VALIDATION_ERROR');

  const r3 = await runTool('ru', log, async () => { throw Object.assign(new Error('dup'), { code: '23505' }); });
  assert.equal(r3.isError, true);
  assert.equal(JSON.parse(r3.content[0]!.text).code, 'CONFLICT');

  const r4 = await runTool('en', log, async () => { throw new Error('boom'); });
  assert.equal(JSON.parse(r4.content[0]!.text).code, 'INTERNAL');
  assert.doesNotMatch(r4.content[0]!.text, /boom/);
  assert.equal(logged.length, 1);
});

test('MCP scope matrix, annotations, redaction, truncation, time, reports and work tools', async () => {
  const { handler, rpc, capturedPatches } = createTestMcpHandler();
  try {
    const counts: Array<[readonly string[], number]> = [
      [['read'], 13],
      [['time:write'], 4],
      [['time:delete'], 1],
      [['reports:write'], 1],
      [['work:write'], 12],
      [MCP_SCOPES, 31],
    ];
    for (const [sc, expected] of counts) {
      const r = await rpc(sc, 'tools/list');
      assert.equal(r.status, 200);
      assert.equal(r.json.result.tools.length, expected, `scopes=${sc.join(',')}`);
    }

    const allTools = (await rpc(MCP_SCOPES, 'tools/list')).json.result.tools as Array<{
      name: string;
      description?: string;
      annotations?: { readOnlyHint?: boolean };
    }>;
    for (const tool of allTools) {
      assert.ok(tool.description && tool.description.length > 10, `missing desc: ${tool.name}`);
      assert.ok(typeof tool.annotations?.readOnlyHint === 'boolean', `missing annotations: ${tool.name}`);
    }

    const prof = (await rpc(['read'], 'tools/call', { name: 'profile_get', arguments: {} })).json.result.structuredContent;
    assert.equal('passwordHash' in prof, false);
    assert.equal('paymentDetails' in prof, false);
    assert.equal('avatarPath' in prof, false);
    assert.equal(prof.hasPaymentDetails, true);

    const task = (await rpc(['read'], 'tools/call', { name: 'task_get', arguments: { taskId: ID.task } })).json.result.structuredContent;
    assert.equal('content' in task.artifacts[0], false);
    assert.equal(task.artifacts[0].hasFile, true);

    const art = (await rpc(['read'], 'tools/call', { name: 'artifact_get', arguments: { artifactId: ID.artifact } })).json.result.structuredContent;
    assert.equal(art.artifact.truncated, true);
    assert.equal(art.artifact.content.length, 100_000);

    const tl = (await rpc(['read'], 'tools/call', { name: 'time_list', arguments: { limit: 2 } })).json.result.structuredContent;
    assert.equal(tl.summary.count, 1500);
    assert.equal(tl.summary.totalHours, 15);
    assert.equal(tl.hasMore, true);

    const badRange = (
      await rpc(['read'], 'tools/call', {
        name: 'time_list',
        arguments: { from: '2026-12-22T10:00:00Z', to: '2026-12-22T09:00:00Z' },
      })
    ).json.result;
    assert.equal(badRange.isError, true);

    const prev = (
      await rpc(['read'], 'tools/call', {
        name: 'export_preview',
        arguments: { projectId: ID.project, from: '2026-12-01', to: '2026-12-21' },
      })
    ).json.result.structuredContent;
    assert.equal(prev.hasRunningTimerInProject, true);

    const rateErr = (await rpc(['read'], 'tools/call', { name: 'exchange_rate_get', arguments: { date: '2026-01-01' } })).json.result;
    assert.equal(rateErr.isError, true);
    assert.equal(JSON.parse(rateErr.content[0].text).code, 'EXTERNAL_SERVICE_ERROR');

    const exp = (await rpc(['read'], 'tools/call', { name: 'export_get', arguments: { exportId: ID.exp } })).json.result.structuredContent;
    assert.equal(exp.downloadPath, `/api/exports/${ID.exp}/download`);

    // Time tools
    const started = (
      await rpc(['time:write'], 'tools/call', { name: 'timer_start', arguments: { subtaskId: ID.subtask, note: 'hi' } })
    ).json.result.structuredContent;
    assert.equal(started.started.subtaskId, ID.subtask);
    assert.ok(started.stopped.endedAt);

    const added = (
      await rpc(['time:write'], 'tools/call', {
        name: 'time_add',
        arguments: { subtaskId: ID.subtask, startedAt: '2026-12-22T08:00:00Z', endedAt: '2026-12-22T09:00:00Z' },
      })
    ).json.result.structuredContent;
    assert.deepEqual(added.warnings, ['OVERLAP']);
    assert.deepEqual(added.overlappingEntryIds, ['overlap-1']);

    assert.equal((await rpc(['time:write'], 'tools/call', { name: 'time_update', arguments: { entryId: ID.entry } })).json.result.isError, true);
    await rpc(['time:write'], 'tools/call', { name: 'time_update', arguments: { entryId: ID.entry, note: 'hi' } });
    assert.deepEqual(Object.keys(capturedPatches.time!), ['note']);

    const conflict = (await rpc(['time:write'], 'tools/call', { name: 'time_update', arguments: { entryId: ID.entry, endedAt: null } })).json.result;
    assert.equal(conflict.isError, true);
    assert.equal(JSON.parse(conflict.content[0].text).code, 'CONFLICT');

    assert.equal((await rpc(['time:write'], 'tools/call', { name: 'timer_stop', arguments: {} })).json.result.structuredContent.wasRunning, true);
    assert.equal((await rpc(['time:delete'], 'tools/call', { name: 'time_delete', arguments: { entryId: ID.entry } })).json.result.structuredContent.deleted, true);

    // Report tool
    const createdExp = (
      await rpc(['reports:write'], 'tools/call', {
        name: 'export_create',
        arguments: { projectId: ID.project, from: '2026-12-01', to: '2026-12-21' },
      })
    ).json.result.structuredContent;
    assert.ok(createdExp.warnings.includes('RUNNING_TIMER_EXCLUDED'));
    assert.equal(createdExp.downloadPath, `/api/exports/${ID.exp}/download`);

    const emptyExp = (
      await rpc(['reports:write'], 'tools/call', {
        name: 'export_create',
        arguments: { projectId: ID.project, from: '2025-01-01', to: '2025-01-31' },
      })
    ).json.result;
    assert.equal(emptyExp.isError, true);
    assert.equal(JSON.parse(emptyExp.content[0].text).code, 'VALIDATION_ERROR');

    // Work tools (no defaults injected on partial patch, empty patch rejected)
    await rpc(['work:write'], 'tools/call', { name: 'project_create', arguments: { name: 'New' } });
    await rpc(['work:write'], 'tools/call', { name: 'project_update', arguments: { projectId: ID.project, name: 'Renamed' } });
    assert.deepEqual(Object.keys(capturedPatches.project!), ['name']);
    assert.equal((await rpc(['work:write'], 'tools/call', { name: 'project_update', arguments: { projectId: ID.project } })).json.result.isError, true);

    await rpc(['work:write'], 'tools/call', { name: 'stage_create', arguments: { projectId: ID.project, name: 'S1' } });
    await rpc(['work:write'], 'tools/call', { name: 'stage_update', arguments: { stageId: ID.stage, name: 'S2' } });
    assert.deepEqual(Object.keys(capturedPatches.stage!), ['name']);

    await rpc(['work:write'], 'tools/call', { name: 'task_create', arguments: { stageId: ID.stage, title: 'T1' } });
    await rpc(['work:write'], 'tools/call', { name: 'task_update', arguments: { taskId: ID.task, isDone: true } });
    assert.deepEqual(Object.keys(capturedPatches.task!), ['isDone']);

    await rpc(['work:write'], 'tools/call', { name: 'subtask_create', arguments: { taskId: ID.task, title: 'ST1' } });
    await rpc(['work:write'], 'tools/call', { name: 'subtask_update', arguments: { subtaskId: ID.subtask, isDone: true } });
    assert.deepEqual(Object.keys(capturedPatches.subtask!), ['isDone']);

    await rpc(['work:write'], 'tools/call', { name: 'artifact_create', arguments: { taskId: ID.task, title: 'Doc' } });
    await rpc(['work:write'], 'tools/call', { name: 'artifact_update', arguments: { artifactId: ID.artifact, title: 'Doc2' } });
    assert.deepEqual(Object.keys(capturedPatches.artifact!), ['title']);

    const lnk = (
      await rpc(['work:write'], 'tools/call', {
        name: 'artifact_link',
        arguments: { taskId: ID.task, sourceId: ID.artifact, targetId: ID.artifact2, label: 'uses' },
      })
    ).json.result.structuredContent;
    assert.equal(lnk.link.label, 'uses');
    assert.equal((await rpc(['work:write'], 'tools/call', { name: 'artifact_unlink', arguments: { linkId: ID.link } })).json.result.structuredContent.deleted, true);

    // Cross-scope and invalid UUID
    const denied = await rpc(['read'], 'tools/call', { name: 'project_create', arguments: { name: 'Hack' } });
    assert.ok(denied.json.error);
    const badUuid = await rpc(['read'], 'tools/call', { name: 'project_get', arguments: { projectId: 'not-a-uuid' } });
    assert.ok(badUuid.json.result?.isError || badUuid.json.error);
  } finally {
    await handler.close();
  }
});

test('frontend MCP i18n keys exist in en.ts and uk.ts', async (t) => {
  const feRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../frontend/src');
  if (!existsSync(feRoot)) {
    t.skip('frontend/src not present');
    return;
  }
  const files = [
    'features/mcp/scopes.ts',
    'features/mcp/CreateTokenModal.tsx',
    'features/mcp/TokenCreatedModal.tsx',
    'features/mcp/McpPage.tsx',
  ];
  const enText = await readFile(path.join(feRoot, 'i18n/en.ts'), 'utf8');
  const ukText = await readFile(path.join(feRoot, 'i18n/uk.ts'), 'utf8');
  for (const f of files) {
    const code = await readFile(path.join(feRoot, f), 'utf8');
    for (const m of code.matchAll(/\bt\('([^']+)'/g)) {
      const key = `'${m[1]}':`;
      assert.ok(enText.includes(key), `missing en key ${key} from ${f}`);
      assert.ok(ukText.includes(key), `missing uk key ${key} from ${f}`);
    }
  }
});
