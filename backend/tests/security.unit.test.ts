import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Request } from 'express';
import { Config } from '../src/config/Config.js';
import { normalizeIp } from '../src/core/http/clientIp.js';
import { publicUrlResolver } from '../src/core/http/publicUrl.js';
import { RateLimiter } from '../src/core/http/RateLimiter.js';

const env = { DATABASE_URL: 'postgres://x', JWT_SECRET: 'x'.repeat(32) };
const request = (host: string) => ({ protocol: 'https', get: () => host }) as unknown as Request;

test('session cookie is Secure by default in production only', () => {
  assert.equal(Config.fromEnv({ ...env, NODE_ENV: 'production' }).cookieSecure, true);
  assert.equal(Config.fromEnv({ ...env, NODE_ENV: 'production', COOKIE_SECURE: 'false' }).cookieSecure, false);
  assert.equal(Config.fromEnv(env).cookieSecure, false);
});

test('public URL ignores untrusted Host headers in production', () => {
  const production = Config.fromEnv({ ...env, NODE_ENV: 'production', SITE_ADDRESS: 'https://crm.example.com, b.example.com:8443' });
  const resolve = publicUrlResolver(production.publicUrl, production.trustedHosts);
  assert.equal(resolve(request('crm.example.com')), 'https://crm.example.com');
  assert.equal(resolve(request('b.example.com:8443')), 'https://b.example.com:8443');
  assert.throws(() => resolve(request('evil.example')), { status: 421 });
  assert.throws(() => resolve(request('crm.example.com.evil.example')), { status: 421 });
  assert.equal(publicUrlResolver('https://crm.example.com/', [])(request('evil.example')), 'https://crm.example.com');

  const bare = Config.fromEnv({ ...env, NODE_ENV: 'production', SITE_ADDRESS: ':80' });
  assert.deepEqual(bare.trustedHosts, ['localhost', '127.0.0.1']);
});

test('IPv6 addresses are limited per /64', () => {
  assert.equal(normalizeIp('2001:db8:0:1::5'), normalizeIp('2001:0db8:0:1:ffff::9'));
  assert.notEqual(normalizeIp('2001:db8:0:1::5'), normalizeIp('2001:db8:0:2::5'));
  assert.equal(normalizeIp('::1'), '0:0:0:0::/64');
  assert.equal(normalizeIp('::ffff:10.0.0.1'), '10.0.0.1');
  assert.equal(normalizeIp('10.0.0.1'), '10.0.0.1');
});

test('rate limiter blocks over the limit and recovers', () => {
  const limiter = new RateLimiter(2, 1000);
  assert.deepEqual([limiter.hit('a', 0), limiter.hit('a', 0), limiter.hit('a', 0), limiter.hit('b', 0)], [0, 0, 1, 0]);
  assert.equal(limiter.hit('a', 1000), 0);
});
