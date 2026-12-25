import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, test } from 'node:test';
import { pino } from 'pino';
import { App } from '../src/app/App.js';
import { Container } from '../src/app/Container.js';
import { Config } from '../src/config/Config.js';
import { Migrator } from '../src/core/db/Migrator.js';

const DB_URL = process.env.TEST_DATABASE_URL;
const CALLBACK = 'https://claude.ai/api/mcp/auth_callback';

describe('OAuth for Claude connectors', { skip: !DB_URL && 'Set TEST_DATABASE_URL to run integration tests' }, () => {
  let container: Container;
  let server: Server;
  let base: string;
  let cookie: string;
  let userId: string;

  before(async () => {
    const silent = pino({ level: 'silent' });
    container = new Container(Config.fromEnv({ DATABASE_URL: DB_URL, JWT_SECRET: 'x'.repeat(32) }), silent);
    await new Migrator(container.db).run();
    const login = `oauth-${Date.now()}`;
    const user = await container.users.create({ login, name: login, passwordHash: await container.hasher.hash('password-123') });
    userId = user.id;
    server = new App(container, silent).express.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const res = await json('/api/auth/login', { login, password: 'password-123' });
    cookie = res.headers.get('set-cookie')!.split(';')[0]!;
  });

  after(async () => {
    await container.db.query('DELETE FROM users WHERE id = $1', [userId]);
    await container.mcpController.close();
    server.close();
    await container.db.close();
  });

  const json = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const token = (form: Record<string, string>) =>
    fetch(`${base}/api/oauth/token`, { method: 'POST', body: new URLSearchParams(form) });
  const listTools = (accessToken: string) =>
    json('/api/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }, {
      authorization: `Bearer ${accessToken}`,
      accept: 'application/json, text/event-stream',
    });

  test('401 leads to discovery documents', async () => {
    const res = await json('/api/mcp', {});
    assert.equal(res.status, 401);
    const url = /resource_metadata="([^"]+)"/.exec(res.headers.get('www-authenticate')!)![1]!;
    const resource = (await (await fetch(url)).json()) as { resource: string; authorization_servers: string[] };
    assert.equal(resource.resource, `${base}/api/mcp`);
    const as = (await (await fetch(`${resource.authorization_servers[0]}/.well-known/oauth-authorization-server`)).json()) as {
      code_challenge_methods_supported: string[];
    };
    assert.deepEqual(as.code_challenge_methods_supported, ['S256']);
  });

  test('registration accepts only Claude redirect URIs', async () => {
    for (const uri of ['https://evil.example/cb', 'https://claude.ai.evil.example/api/mcp/auth_callback', 'http://10.0.0.1/cb']) {
      assert.equal((await json('/api/oauth/register', { redirect_uris: [uri] })).status, 400, uri);
    }
  });

  test('full flow: consent, PKCE, single-use code, refresh rotation and replay', async () => {
    const client = (await (await json('/api/oauth/register', { client_name: 'Claude', redirect_uris: [CALLBACK] })).json()) as {
      client_id: string;
    };
    const verifier = randomBytes(32).toString('base64url');
    const params = {
      response_type: 'code',
      client_id: client.client_id,
      redirect_uri: CALLBACK,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
      state: 's1',
      resource: `${base}/api/mcp`,
    };
    assert.equal((await json('/api/oauth/consent', { params, scopes: ['read'] })).status, 401, 'consent needs a session');

    const approve = async () => {
      const res = await json('/api/oauth/consent', { params, scopes: ['reports:write'] }, { cookie });
      const url = new URL(((await res.json()) as { redirectTo: string }).redirectTo);
      assert.equal(url.searchParams.get('state'), 's1');
      return url.searchParams.get('code')!;
    };
    const exchange = (code: string, codeVerifier = verifier) =>
      token({ grant_type: 'authorization_code', client_id: client.client_id, code, redirect_uri: CALLBACK, code_verifier: codeVerifier });

    assert.equal((await exchange(await approve(), 'w'.repeat(43))).status, 400, 'wrong verifier');

    const code = await approve();
    const first = (await (await exchange(code)).json()) as { access_token: string; refresh_token: string; scope: string };
    assert.equal(first.scope, 'read reports:write');
    assert.equal((await exchange(code)).status, 400, 'code reuse');
    assert.equal((await listTools(first.access_token)).status, 200);

    const refresh = (value: string) => token({ grant_type: 'refresh_token', client_id: client.client_id, refresh_token: value });
    const second = (await (await refresh(first.refresh_token)).json()) as { access_token: string; refresh_token: string };
    assert.equal((await listTools(first.access_token)).status, 401, 'old access token is gone');
    assert.equal((await listTools(second.access_token)).status, 200);

    const replay = await refresh(first.refresh_token);
    assert.equal(((await replay.json()) as { error: string }).error, 'invalid_grant');
    assert.equal((await listTools(second.access_token)).status, 401, 'replay revokes the grant');
    assert.equal((await refresh(second.refresh_token)).status, 400);
  });

  test('declining returns access_denied and no code', async () => {
    const client = (await (await json('/api/oauth/register', { redirect_uris: ['http://localhost/callback'] })).json()) as {
      client_id: string;
    };
    const params = {
      response_type: 'code',
      client_id: client.client_id,
      redirect_uri: 'http://localhost:51234/callback', // Claude Code picks the port at run time
      code_challenge: 'c'.repeat(43),
      code_challenge_method: 'S256',
    };
    const res = await json('/api/oauth/consent', { params, scopes: [] }, { cookie });
    const url = new URL(((await res.json()) as { redirectTo: string }).redirectTo);
    assert.equal(url.searchParams.get('error'), 'access_denied');
    assert.equal(url.searchParams.get('code'), null);
  });
});
