import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { pino } from 'pino';
import { App } from '../src/app/App.js';
import { Container } from '../src/app/Container.js';
import { Config } from '../src/config/Config.js';
import { Migrator } from '../src/core/db/Migrator.js';

const execFileAsync = promisify(execFile);
const DB_URL = process.env.TEST_DATABASE_URL;
const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('MCP integration (Postgres + Express HTTP + CLI)', { skip: !DB_URL && 'Set TEST_DATABASE_URL to run integration tests' }, () => {
  let container: Container;
  let srv: Server;
  let baseUrl: string;
  let port: number;
  let uploadDir: string;
  const createdUserIds: string[] = [];
  const runId = Date.now().toString(36);
  const aliceLogin = `alice-${runId}`;
  const bobLogin = `bob-${runId}`;
  const edgeLogin = `edge-${runId}`;

  let aliceCookie: string;
  let bobCookie: string;
  let edgeCookie: string;
  let aliceToken: string;
  let aliceTokenId: string;
  let bobToken: string;
  let edgeToken: string;
  let rpcId = 1;

  const login = async (loginName: string, password: string) => {
    const res = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: loginName, password }),
    });
    assert.equal(res.status, 200);
    return res.headers.getSetCookie()[0]!.split(';')[0]!;
  };

  const mcpCall = async (headers: Record<string, string>, body?: unknown, method = 'POST') => {
    const res = await fetch(`${baseUrl}/mcp`, {
      method,
      headers: {
        ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
        Accept: 'application/json, text/event-stream',
        ...headers,
      },
      body: method === 'POST' ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json: any = null;
    if (text) {
      const payload = text.startsWith('event:') ? text.split('data: ')[1]!.split('\n')[0]! : text;
      try {
        json = JSON.parse(payload);
      } catch {
        json = text;
      }
    }
    return { status: res.status, json };
  };

  const rpc = (token: string, method: string, params: Record<string, unknown> = {}, extraHeaders: Record<string, string> = {}) =>
    mcpCall({ Authorization: `Bearer ${token}`, ...extraHeaders }, { jsonrpc: '2.0', id: rpcId++, method, params });

  before(async () => {
    uploadDir = await mkdtemp(path.join(tmpdir(), 'cw-mcp-test-'));
    const config = Config.fromEnv({
      NODE_ENV: 'test',
      PORT: '3999',
      DATABASE_URL: DB_URL,
      JWT_SECRET: 'test-jwt-secret-must-be-at-least-32-chars-long',
      UPLOAD_DIR: uploadDir,
      APP_TIMEZONE: 'Europe/Kyiv',
      COOKIE_SECURE: 'false',
    });
    container = new Container(config, pino({ level: 'silent' }));
    await new Migrator(container.db).run();

    const app = new App(container, pino({ level: 'silent' }));
    srv = app.express.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => srv.once('listening', resolve));
    const addr = srv.address();
    assert.ok(addr && typeof addr !== 'string');
    port = addr.port;
    baseUrl = `http://127.0.0.1:${port}/api`;

    const alice = await container.users.create({
      login: aliceLogin,
      name: 'Alice Dev',
      passwordHash: await container.hasher.hash('alicepass123'),
    });
    const bob = await container.users.create({
      login: bobLogin,
      name: 'Bob Dev',
      passwordHash: await container.hasher.hash('bobpass123'),
    });
    const edge = await container.users.create({
      login: edgeLogin,
      name: 'Edge Dev',
      passwordHash: await container.hasher.hash('edgepass123'),
    });
    createdUserIds.push(alice.id, bob.id, edge.id);

    await container.users.update(alice.id, { hourlyRate: 60, paymentDetails: 'IBAN UA123456' });
    await container.users.update(edge.id, { locale: 'uk' });

    aliceCookie = await login(aliceLogin, 'alicepass123');
    bobCookie = await login(bobLogin, 'bobpass123');
    edgeCookie = await login(edgeLogin, 'edgepass123');
  });

  after(async () => {
    if (createdUserIds.length > 0 && container) {
      await container.db.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [createdUserIds]);
    }
    await new Promise<void>((resolve) => (srv ? srv.close(() => resolve()) : resolve()));
    if (container) {
      await container.mcpController.close();
      await container.db.close();
    }
    if (uploadDir) await rm(uploadDir, { recursive: true, force: true });
  });

  test('health check and migrations include 005_api_tokens.sql', async () => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });

    const rows = await container.db.query<{ name: string }>('SELECT name FROM schema_migrations ORDER BY name');
    assert.ok(rows.some((r) => r.name === '005_api_tokens.sql'));
  });

  test('REST /api/mcp-tokens validates input, hides token_hash, orders active first, and isolates users', async () => {
    assert.equal((await fetch(`${baseUrl}/mcp-tokens`)).status, 401);
    assert.equal(
      (
        await fetch(`${baseUrl}/mcp-tokens`, {
          method: 'POST',
          headers: { Cookie: aliceCookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'invalid', scopes: [] }),
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/mcp-tokens`, {
          method: 'POST',
          headers: { Cookie: aliceCookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: '   ', scopes: ['read'] }),
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/mcp-tokens`, {
          method: 'POST',
          headers: { Cookie: aliceCookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'too-long', scopes: ['read'], expiresInDays: 5000 }),
        })
      ).status,
      400,
    );
    assert.equal(
      (await fetch(`${baseUrl}/mcp-tokens/not-a-uuid/revoke`, { method: 'POST', headers: { Cookie: aliceCookie } })).status,
      400,
    );

    const c1 = await fetch(`${baseUrl}/mcp-tokens`, {
      method: 'POST',
      headers: { Cookie: aliceCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'claude-desktop',
        scopes: ['read', 'time:write', 'time:delete', 'reports:write', 'work:write'],
        expiresInDays: 30,
      }),
    });
    assert.equal(c1.status, 201);
    const body1 = (await c1.json()) as { token: Record<string, unknown>; plainToken: string };
    assert.ok(body1.plainToken.startsWith('cw_pat_'));
    assert.equal('tokenHash' in body1.token, false);
    assert.equal('plainToken' in body1.token, false);
    aliceToken = body1.plainToken;
    aliceTokenId = String(body1.token.id);

    const c2 = await fetch(`${baseUrl}/mcp-tokens`, {
      method: 'POST',
      headers: { Cookie: bobCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'bob-full',
        scopes: ['read', 'time:write', 'time:delete', 'reports:write', 'work:write'],
      }),
    });
    assert.equal(c2.status, 201);
    bobToken = ((await c2.json()) as { plainToken: string }).plainToken;

    const c3 = await fetch(`${baseUrl}/mcp-tokens`, {
      method: 'POST',
      headers: { Cookie: edgeCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'edge-all', scopes: ['read', 'time:write', 'reports:write', 'work:write'] }),
    });
    assert.equal(c3.status, 201);
    edgeToken = ((await c3.json()) as { plainToken: string }).plainToken;

    const listAlice = (await (await fetch(`${baseUrl}/mcp-tokens`, { headers: { Cookie: aliceCookie } })).json()) as Array<Record<string, unknown>>;
    assert.equal(listAlice.length, 1);
    assert.equal('tokenHash' in listAlice[0]!, false);

    // Bob cannot revoke or delete Alice's token
    assert.equal(
      (await fetch(`${baseUrl}/mcp-tokens/${aliceTokenId}/revoke`, { method: 'POST', headers: { Cookie: bobCookie } })).status,
      404,
    );
    assert.equal(
      (await fetch(`${baseUrl}/mcp-tokens/${aliceTokenId}`, { method: 'DELETE', headers: { Cookie: bobCookie } })).status,
      404,
    );

    // Ordering: active before revoked
    const older = (await (
      await fetch(`${baseUrl}/mcp-tokens`, {
        method: 'POST',
        headers: { Cookie: edgeCookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'older-revoked', scopes: ['read'] }),
      })
    ).json()) as { token: { id: string } };
    const newer = (await (
      await fetch(`${baseUrl}/mcp-tokens`, {
        method: 'POST',
        headers: { Cookie: edgeCookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'newer-active', scopes: ['read'] }),
      })
    ).json()) as { token: { id: string } };
    await fetch(`${baseUrl}/mcp-tokens/${older.token.id}/revoke`, { method: 'POST', headers: { Cookie: edgeCookie } });
    const edgeList = (await (await fetch(`${baseUrl}/mcp-tokens`, { headers: { Cookie: edgeCookie } })).json()) as Array<{ id: string }>;
    assert.equal(edgeList[0]!.id, newer.token.id);
    assert.equal(edgeList[edgeList.length - 1]!.id, older.token.id);
  });

  test('/api/mcp auth, HTTP semantics, malformed JSON (400), Content-Type (415) and Accept (406)', async () => {
    assert.equal((await mcpCall({}, { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} })).status, 401);
    assert.equal((await mcpCall({ Authorization: 'Bearer cw_pat_invalid' }, { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} })).status, 401);
    assert.equal((await mcpCall({ Cookie: aliceCookie }, { jsonrpc: '2.0', id: 3, method: 'tools/list', params: {} })).status, 401);

    assert.equal((await mcpCall({ Authorization: `Bearer ${aliceToken}` }, undefined, 'GET')).status, 405);
    assert.equal((await mcpCall({ Authorization: `Bearer ${aliceToken}` }, undefined, 'DELETE')).status, 405);

    // Invalid JSON must return 400 (not 500)
    const badJson = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${aliceToken}`, 'Content-Type': 'application/json' },
      body: '{bad json',
    });
    assert.equal(badJson.status, 400);
    const badJsonBody = (await badJson.json()) as { error: { code: string } };
    assert.equal(badJsonBody.error.code, 'VALIDATION_ERROR');

    // Invalid Content-Type -> 415
    const badType = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${aliceToken}`, 'Content-Type': 'text/plain' },
      body: 'hello',
    });
    assert.equal(badType.status, 415);

    // Missing text/event-stream in Accept -> 406 per MCP Streamable HTTP spec
    const badAccept = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${aliceToken}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'tools/list', params: {} }),
    });
    assert.equal(badAccept.status, 406);
  });

  test('/api/mcp preserves user.locale when Accept-Language is * or unsupported, and honors explicit header', async () => {
    const getMsg = async (headers: Record<string, string>) => {
      const r = await rpc(
        edgeToken,
        'tools/call',
        { name: 'project_get', arguments: { projectId: '99999999-9999-4999-8999-999999999999' } },
        headers,
      );
      return JSON.parse(r.json.result.content[0].text).message as string;
    };
    assert.equal(await getMsg({}), 'Проєкт не знайдено');
    assert.equal(await getMsg({ 'Accept-Language': '*' }), 'Проєкт не знайдено');
    assert.equal(await getMsg({ 'Accept-Language': 'de-DE' }), 'Проєкт не знайдено');
    assert.equal(await getMsg({ 'Accept-Language': 'en' }), 'Project not found');
    assert.equal(await getMsg({ 'Accept-Language': 'ru' }), 'Проект не найден');
  });

  test('full MCP E2E workflow, cross-user isolation, exact >1000 SQL summary and xlsx download', async () => {
    const init = await rpc(aliceToken, 'initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'test-client', version: '1.0.0' },
    });
    assert.equal(init.status, 200);
    assert.equal(init.json.result.serverInfo.name, 'clockwork-crm');
    assert.equal((await rpc(aliceToken, 'tools/list')).json.result.tools.length, 31);

    const callTool = async (tok: string, name: string, args: Record<string, unknown> = {}) => {
      const r = await rpc(tok, 'tools/call', { name, arguments: args });
      assert.equal(r.status, 200, `${name} HTTP status`);
      return r.json.result;
    };

    const projId = (await callTool(aliceToken, 'project_create', { name: 'Acme', clientName: 'Acme Corp', color: '#112233' })).structuredContent.project.id as string;
    const stageId = (await callTool(aliceToken, 'stage_create', { projectId: projId, name: 'Backend' })).structuredContent.stage.id as string;
    const taskId = (await callTool(aliceToken, 'task_create', { stageId, title: 'Auth API', description: 'JWT' })).structuredContent.task.id as string;
    const sub1Id = (await callTool(aliceToken, 'subtask_create', { taskId, title: 'Login' })).structuredContent.subtask.id as string;
    const sub2Id = (await callTool(aliceToken, 'subtask_create', { taskId, title: 'MCP PAT' })).structuredContent.subtask.id as string;
    const art1Id = (await callTool(aliceToken, 'artifact_create', { taskId, title: 'Spec', kind: 'doc', content: '# Spec' })).structuredContent.artifact.id as string;
    const art2Id = (await callTool(aliceToken, 'artifact_create', { taskId, title: 'Notes', kind: 'note', content: 'decisions' })).structuredContent.artifact.id as string;
    const linkId = (await callTool(aliceToken, 'artifact_link', { taskId, sourceId: art1Id, targetId: art2Id, label: 'ref' })).structuredContent.link.id as string;

    assert.equal((await callTool(aliceToken, 'project_get', { projectId: projId })).structuredContent.project.stages.length, 2);
    assert.equal((await callTool(aliceToken, 'task_get', { taskId })).structuredContent.links.length, 1);
    assert.equal((await callTool(aliceToken, 'artifact_get', { artifactId: art1Id })).structuredContent.artifact.content, '# Spec');
    assert.equal((await callTool(aliceToken, 'search', { q: 'MCP PAT' })).structuredContent.subtasks.length, 1);

    // Atomic timer switch + idempotent stop
    const t1 = await callTool(aliceToken, 'timer_start', { subtaskId: sub1Id, note: 'first' });
    assert.equal(t1.structuredContent.stopped, null);
    assert.equal((await callTool(aliceToken, 'timer_get')).structuredContent.running.id, t1.structuredContent.started.id);

    const t2 = await callTool(aliceToken, 'timer_start', { subtaskId: sub2Id, note: 'second' });
    assert.equal(t2.structuredContent.stopped.id, t1.structuredContent.started.id);
    assert.ok(t2.structuredContent.stopped.endedAt);

    assert.equal(
      (await callTool(aliceToken, 'export_preview', { projectId: projId, from: '2026-12-01', to: '2026-12-31' })).structuredContent.hasRunningTimerInProject,
      true,
    );
    assert.equal((await callTool(aliceToken, 'timer_stop')).structuredContent.wasRunning, true);
    assert.equal((await callTool(aliceToken, 'timer_stop')).structuredContent.wasRunning, false);

    // Manual entries + overlap warning + patch + resume conflict
    const m1 = await callTool(aliceToken, 'time_add', {
      subtaskId: sub1Id,
      startedAt: '2026-12-20T08:00:00Z',
      endedAt: '2026-12-20T10:00:00Z',
      note: 'Morning',
    });
    assert.deepEqual(m1.structuredContent.warnings, []);
    const manualId = m1.structuredContent.entry.id as string;

    const m2 = await callTool(aliceToken, 'time_add', {
      subtaskId: sub2Id,
      startedAt: '2026-12-20T09:00:00Z',
      endedAt: '2026-12-20T11:00:00Z',
      note: 'Overlap',
    });
    assert.deepEqual(m2.structuredContent.warnings, ['OVERLAP']);
    assert.ok((m2.structuredContent.overlappingEntryIds as string[]).includes(manualId));

    const upd = await callTool(aliceToken, 'time_update', { entryId: manualId, note: 'Updated' });
    assert.equal(upd.structuredContent.entry.note, 'Updated');
    assert.equal(upd.structuredContent.entry.startedAt, '2026-12-20T08:00:00.000Z');

    await callTool(aliceToken, 'time_update', { entryId: manualId, endedAt: null });
    const resumeConflict = await callTool(aliceToken, 'time_update', { entryId: m2.structuredContent.entry.id, endedAt: null });
    assert.equal(resumeConflict.isError, true);
    assert.equal(JSON.parse(resumeConflict.content[0].text).code, 'CONFLICT');
    await callTool(aliceToken, 'timer_stop');
    await callTool(aliceToken, 'time_update', { entryId: manualId, endedAt: '2026-12-20T10:00:00Z' });

    // Report create + xlsx download
    const defs = await callTool(aliceToken, 'export_defaults', { projectId: projId });
    assert.equal(defs.structuredContent.defaults.hourlyRate, 60);
    const createdExp = await callTool(aliceToken, 'export_create', {
      projectId: projId,
      from: '2026-12-20',
      to: '2026-12-20',
      detail: 'task',
      language: 'uk',
    });
    const expId = createdExp.structuredContent.export.id as string;
    assert.equal(createdExp.structuredContent.export.totalHours, 4);
    assert.equal(createdExp.structuredContent.export.totalUsd, 240);
    assert.equal((await callTool(aliceToken, 'exports_list', { projectId: projId })).structuredContent.exports.length, 1);
    const expGet = await callTool(aliceToken, 'export_get', { exportId: expId });
    const dl = await fetch(`http://127.0.0.1:${port}${expGet.structuredContent.downloadPath}`, { headers: { Cookie: aliceCookie } });
    assert.equal(dl.status, 200);
    assert.ok((dl.headers.get('content-type') ?? '').includes('spreadsheetml.sheet'));
    assert.ok((await dl.arrayBuffer()).byteLength > 2000);

    // Cross-user isolation: Bob gets NOT_FOUND on all of Alice's resources
    const check404 = async (name: string, args: Record<string, unknown>) => {
      const r = await rpc(bobToken, 'tools/call', { name, arguments: args });
      assert.equal(r.json.result.isError, true, `expected error for ${name}`);
      assert.equal(JSON.parse(r.json.result.content[0].text).code, 'NOT_FOUND', `expected NOT_FOUND for ${name}`);
    };
    await check404('project_get', { projectId: projId });
    await check404('project_update', { projectId: projId, name: 'Hacked' });
    await check404('stage_create', { projectId: projId, name: 'Hack' });
    await check404('task_get', { taskId });
    await check404('artifact_get', { artifactId: art1Id });
    await check404('timer_start', { subtaskId: sub1Id });
    await check404('time_update', { entryId: manualId, note: 'hack' });
    await check404('time_delete', { entryId: manualId });
    await check404('export_get', { exportId: expId });
    await check404('export_defaults', { projectId: projId });

    assert.equal((await callTool(aliceToken, 'artifact_unlink', { linkId })).structuredContent.deleted, true);
    assert.equal((await callTool(aliceToken, 'time_delete', { entryId: m2.structuredContent.entry.id })).structuredContent.deleted, true);

    const [tokRow] = await container.db.query<{ lastUsedAt: Date | null }>(
      'SELECT last_used_at AS "lastUsedAt" FROM api_tokens WHERE id = $1',
      [aliceTokenId],
    );
    assert.ok(tokRow?.lastUsedAt);

    // Exact SQL summary beyond LIMIT 1000 rows
    const [edgeUser] = await container.db.query<{ id: string }>('SELECT id FROM users WHERE login = $1', [edgeLogin]);
    const [bp] = await container.db.query<{ id: string }>("INSERT INTO projects (user_id, name) VALUES ($1, 'Big') RETURNING id", [edgeUser!.id]);
    const [bs] = await container.db.query<{ id: string }>("INSERT INTO stages (project_id, name) VALUES ($1, 'S') RETURNING id", [bp!.id]);
    const [bt] = await container.db.query<{ id: string }>("INSERT INTO tasks (stage_id, title) VALUES ($1, 'T') RETURNING id", [bs!.id]);
    const [bst] = await container.db.query<{ id: string }>("INSERT INTO subtasks (task_id, title) VALUES ($1, 'ST') RETURNING id", [bt!.id]);
    await container.db.query(
      `INSERT INTO time_entries (user_id, subtask_id, started_at, ended_at, note)
       SELECT $1, $2,
              '2026-01-01T00:00:00Z'::timestamptz + (g * interval '10 minute'),
              '2026-01-01T00:06:00Z'::timestamptz + (g * interval '10 minute'),
              ''
       FROM generate_series(1, 1050) AS g`,
      [edgeUser!.id, bst!.id],
    );
    const bigList = (await callTool(edgeToken, 'time_list', { projectId: bp!.id, limit: 5 })).structuredContent;
    assert.equal(bigList.entries.length, 5);
    assert.equal(bigList.summary.count, 1050);
    assert.equal(bigList.summary.totalHours, 105);
    assert.equal(bigList.hasMore, true);
  });

  test('revoke, expiration and CLI token management work against Postgres', async () => {
    const rev = await fetch(`${baseUrl}/mcp-tokens/${aliceTokenId}/revoke`, { method: 'POST', headers: { Cookie: aliceCookie } });
    assert.equal(rev.status, 200);
    assert.ok(((await rev.json()) as { revokedAt: string | null }).revokedAt);
    assert.equal((await rpc(aliceToken, 'tools/list')).status, 401);

    const expRes = (await (
      await fetch(`${baseUrl}/mcp-tokens`, {
        method: 'POST',
        headers: { Cookie: aliceCookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'short', scopes: ['read'], expiresInDays: 1 }),
      })
    ).json()) as { token: { id: string }; plainToken: string };
    assert.equal((await rpc(expRes.plainToken, 'tools/list')).status, 200);
    await container.db.query("UPDATE api_tokens SET expires_at = now() - interval '1 minute' WHERE id = $1", [expRes.token.id]);
    assert.equal((await rpc(expRes.plainToken, 'tools/list')).status, 401);
    assert.equal((await fetch(`${baseUrl}/mcp-tokens/${expRes.token.id}`, { method: 'DELETE', headers: { Cookie: aliceCookie } })).status, 204);

    // CLI via tsx (no dependency on pre-built dist)
    const cliEnv = { ...process.env, DATABASE_URL: DB_URL! };
    const tsxBin = path.join(backendDir, 'node_modules/.bin/tsx');
    const cliPath = path.join(backendDir, 'src/cli/token.ts');

    const created = await execFileAsync(tsxBin, [cliPath, 'create', aliceLogin, '--name', 'cli-tok', '--scopes', 'read,time:write', '--days', '7'], { env: cliEnv });
    const matchId = created.stdout.match(/Создан токен ([0-9a-f-]{36})/);
    const matchTok = created.stdout.match(/cw_pat_[A-Za-z0-9_-]+/);
    assert.ok(matchId && matchTok, `unexpected CLI output: ${created.stdout}`);

    const listed = await execFileAsync(tsxBin, [cliPath, 'list', aliceLogin], { env: cliEnv });
    assert.ok(listed.stdout.includes('cli-tok'));
    assert.equal((await rpc(matchTok[0], 'tools/list')).json.result.tools.length, 17);

    const revoked = await execFileAsync(tsxBin, [cliPath, 'revoke', aliceLogin, matchId[1]!], { env: cliEnv });
    assert.ok(revoked.stdout.includes('отозван'));
    assert.equal((await rpc(matchTok[0], 'tools/list')).status, 401);

    const deleted = await execFileAsync(tsxBin, [cliPath, 'delete', aliceLogin, matchId[1]!], { env: cliEnv });
    assert.ok(deleted.stdout.includes('удалён'));
  });
});
