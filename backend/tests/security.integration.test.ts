import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, test } from 'node:test';
import { pino } from 'pino';
import { App } from '../src/app/App.js';
import { Container } from '../src/app/Container.js';
import { Config } from '../src/config/Config.js';
import { Migrator } from '../src/core/db/Migrator.js';
import { LoginThrottle } from '../src/modules/auth/LoginThrottle.js';
import { OAuthRepository } from '../src/modules/oauth/OAuthRepository.js';

const DB_URL = process.env.TEST_DATABASE_URL;

describe('login and session security', { skip: !DB_URL && 'Set TEST_DATABASE_URL to run integration tests' }, () => {
  const login = `sec-${Date.now()}`;
  const run = Date.now() % 250;
  const ip = (n: number) => `10.${run}.${n >> 8}.${n & 255}`;
  let container: Container;
  let server: Server;
  let base: string;
  let userId: string;

  before(async () => {
    const silent = pino({ level: 'silent' });
    container = new Container(Config.fromEnv({ DATABASE_URL: DB_URL, JWT_SECRET: 'x'.repeat(32) }), silent);
    await new Migrator(container.db).run();
    userId = (await container.users.create({ login, name: login, passwordHash: await container.hasher.hash('password-123') })).id;
    server = new App(container, silent).express.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  });

  after(async () => {
    await container.db.query('DELETE FROM users WHERE id = $1', [userId]);
    await container.db.query(`DELETE FROM login_throttle WHERE key LIKE $1 OR key LIKE 'login:' || $2 || '%'`, [`ip:10.${run}.%`, login]);
    await container.db.query('DELETE FROM oauth_clients WHERE registered_ip LIKE $1', [`10.${run}.%`]);
    await container.mcpController.close();
    server.close();
    await container.db.close();
  });

  const post = (path: string, body: unknown, from: string, cookie = '') =>
    fetch(base + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': from, cookie },
      body: JSON.stringify(body),
    });
  const signIn = async (password: string, from: string) => {
    const res = await post('/auth/login', { login, password }, from);
    return { status: res.status, cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '' };
  };
  const me = async (cookie: string) => (await fetch(`${base}/me`, { headers: { cookie } })).status;

  test('parallel guesses stop at the limit and do not lock the owner out', async () => {
    const results = await Promise.all(Array.from({ length: 28 }, () => signIn('wrong', ip(1))));
    assert.equal(results.filter((r) => r.status === 401).length, 15);
    assert.equal(results.filter((r) => r.status === 429).length, 13);
    assert.equal((await signIn('password-123', ip(1))).status, 429);
    assert.equal((await signIn('password-123', ip(2))).status, 200);
  });

  test('successful logins are not counted as failures', async () => {
    for (let i = 0; i < 20; i++) assert.equal((await signIn('password-123', ip(3))).status, 200);
  });

  test('requests per address are capped even when they succeed', async () => {
    const results = await Promise.all(Array.from({ length: 32 }, () => signIn('password-123', ip(4))));
    assert.ok(results.filter((r) => r.status === 429).length >= 2);
  });

  test('distributed guessing locks the login, one address cannot', async () => {
    const throttle = new LoginThrottle(container.db, { maxFailures: 2, maxLoginFailures: 4, lockMs: 60_000, resetAfterMs: 60_000 });
    const target = `${login}-spread`;
    const fail = async (n: number) => throttle.registerFailure(await throttle.reserve(target, ip(n)));
    const expireIpLock = (n: number) =>
      container.db.query('UPDATE login_throttle SET locked_until = now() WHERE key = $1', [`ip:${ip(n)}`]);
    for (let i = 0; i < 8; i++) {
      await fail(20);
      await expireIpLock(20);
    }
    await fail(21);
    await fail(21);
    await assert.rejects(throttle.reserve(target, ip(22)), { status: 429 });
  });

  test('logout revokes only its own session', async () => {
    const [a, b] = [await signIn('password-123', ip(5)), await signIn('password-123', ip(5))];
    assert.equal((await post('/auth/logout', {}, ip(5), a.cookie)).status, 204);
    assert.equal(await me(a.cookie), 401);
    assert.equal(await me(b.cookie), 200);
    assert.equal((await post('/auth/logout', {}, ip(5))).status, 204);
    assert.equal((await post('/auth/logout', {}, ip(5), 'cw_session=garbage')).status, 204);
  });

  test('password change signs out the other sessions', async () => {
    const [current, stolen] = [await signIn('password-123', ip(6)), await signIn('password-123', ip(6))];
    const res = await post('/me/password', { currentPassword: 'password-123', newPassword: 'password-456' }, ip(6), current.cookie);
    assert.equal(res.status, 204);
    assert.equal(await me(current.cookie), 200);
    assert.equal(await me(stolen.cookie), 401);
    assert.equal((await signIn('password-123', ip(6))).status, 401);
  });

  test('client registration quota is per address and the total never blocks', async () => {
    const results = await Promise.all(
      Array.from({ length: 22 }, () => post('/oauth/register', { redirect_uris: ['http://localhost/callback'] }, ip(7))),
    );
    assert.equal(results.filter((r) => r.status === 201).length, 20);
    assert.equal((await post('/oauth/register', { redirect_uris: ['http://localhost/callback'] }, ip(8))).status, 201);

    const repo = new OAuthRepository(container.db);
    const oldest = await repo.registerClient('old', [], ip(9), { perIp: 5, total: 1000 });
    const newest = await repo.registerClient('new', [], ip(10), { perIp: 5, total: 1 });
    assert.equal(await repo.findClient(oldest!.id), null);
    assert.ok(await repo.findClient(newest!.id));
    assert.equal(await repo.registerClient('over', [], ip(10), { perIp: 1, total: 1000 }), null);
  });
});
