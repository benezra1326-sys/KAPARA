import assert from 'node:assert/strict';
import { test } from 'node:test';
import { corsOrigins, IpRateLimit, securityHeaders, SECURITY_HEADERS } from './security';
import { productionProblems, type Env } from './env';

function fakeRes() {
  const headers: Record<string, string> = {};
  const r = {
    headers, statusCode: 200, body: undefined as unknown,
    setHeader(k: string, v: string) { headers[k] = v; },
    status(c: number) { r.statusCode = c; return r; },
    json(b: unknown) { r.body = b; return r; },
  };
  return r;
}

test('security headers on every response, HSTS and HTTPS only in production', () => {
  const res = fakeRes();
  let passed = false;
  securityHeaders({ NODE_ENV: 'development' })({ headers: {} } as never, res as never, () => { passed = true; });
  assert.ok(passed);
  for (const k of Object.keys(SECURITY_HEADERS)) assert.ok(res.headers[k], k);
  assert.equal(res.headers['Strict-Transport-Security'], undefined);

  const prod = fakeRes();
  let next = false;
  securityHeaders({ NODE_ENV: 'production' })({ headers: { 'x-forwarded-proto': 'http' } } as never, prod as never, () => { next = true; });
  assert.equal(next, false);
  assert.equal(prod.statusCode, 426);
  assert.match(prod.headers['Strict-Transport-Security']!, /max-age=63072000/);
});

test('CORS: open in development, allow-list in production', () => {
  assert.equal(corsOrigins({ NODE_ENV: 'development', CORS_ORIGINS: '' }), true);
  assert.deepEqual(corsOrigins({ NODE_ENV: 'production', CORS_ORIGINS: '' }), []);
  assert.deepEqual(corsOrigins({ NODE_ENV: 'production', CORS_ORIGINS: 'https://ziv.app, https://www.ziv.app' }), ['https://ziv.app', 'https://www.ziv.app']);
});

test('IP rate limit blocks past the limit and resets after the window', () => {
  const l = new IpRateLimit(3, 1000);
  for (let i = 0; i < 3; i++) assert.equal(l.allow('1.2.3.4', 0).ok, true);
  const blocked = l.allow('1.2.3.4', 10);
  assert.equal(blocked.ok, false);
  assert.equal(l.allow('5.6.7.8', 10).ok, true); // another IP is not affected
  assert.equal(l.allow('1.2.3.4', 1001).ok, true);
});

test('production refuses wildcard or http CORS origins', () => {
  const base = {
    NODE_ENV: 'production', DATABASE_URL: 'postgresql://u:p@db.example.com/z', JWT_SECRET: 'x'.repeat(40),
    RESEND_API_KEY: 'k', MAIL_FROM: 'a@b.c', S3_BUCKET: 'b', S3_REGION: 'r', S3_ACCESS_KEY_ID: 'i', S3_SECRET_ACCESS_KEY: 's',
    LIVEKIT_URL: '', LIVEKIT_API_KEY: '', LIVEKIT_API_SECRET: '', API_INSTANCES: 1, ALLOW_DEMO_DATA: '0',
  } as unknown as Env;
  assert.deepEqual(productionProblems({ ...base, CORS_ORIGINS: 'https://ziv.app' }), []);
  assert.ok(productionProblems({ ...base, CORS_ORIGINS: '*' }).some((p) => p.includes('CORS_ORIGINS')));
  assert.ok(productionProblems({ ...base, CORS_ORIGINS: 'http://ziv.app' }).some((p) => p.includes('CORS_ORIGINS')));
});
