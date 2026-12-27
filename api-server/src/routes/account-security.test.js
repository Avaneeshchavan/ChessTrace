const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const express = require('express');
const { generateRecoveryCode, recoveryDigest, recoveryMatches } = require('../utils/accountSecurity');
const { consume } = require('../middleware/rateLimit');

test('recovery codes are high-entropy, normalized and compared by digest', () => {
  const first = generateRecoveryCode(), second = generateRecoveryCode();
  assert.match(first, /^[A-F0-9]{8}(?:-[A-F0-9]{8}){3}$/);
  assert.notEqual(first, second);
  const digest = recoveryDigest(first);
  assert.equal(digest.length, 64);
  assert.ok(recoveryMatches(digest, recoveryDigest(first.toLowerCase().replace(/-/g, ''))));
  assert.equal(recoveryMatches(digest, recoveryDigest(second)), false);
  assert.equal(recoveryDigest('invalid'), null);
});

test('recovery, revocation, ownership and rate limits use real PostgreSQL transactions',
  { skip: !process.env.SECURITY_SCRATCH_URL }, async t => {
    const url = new URL(process.env.SECURITY_SCRATCH_URL);
    assert.equal(url.hostname, '127.0.0.1');
    assert.match(url.pathname, /^\/chesstrace_r11_security$/);
    process.env.DATABASE_URL = url.href;
    process.env.DIRECT_URL = url.href;
    process.env.JWT_SECRET = 'local-security-test-secret';
    const db = require('../db');
    const app = express();
    app.use(express.json());
    app.use('/api/auth', require('./authRoutes'));
    app.use('/api/users', require('./userRoutes'));
    app.use('/api/vault', require('./vaultRoutes'));
    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    t.after(async () => {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
      await db.$disconnect();
    });
    assert.equal(await db.user.count(), 0, 'Use a fresh disposable security database.');
    async function request(path, data, token, method = 'POST') {
      const res = await fetch(base + path, {
        method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
        ...(data !== undefined && { body: JSON.stringify(data) }),
      });
      return { status: res.status, headers: res.headers, body: res.status === 204 ? null : await res.json() };
    }
    const email = `security-${randomUUID()}@example.test`, password = 'Original long test passphrase', next = 'Recovered long test passphrase';
    const registered = await request('/api/auth/register', { email, password });
    assert.equal(registered.status, 201);
    let token = registered.body.token;
    const summary = bearer => request('/api/users/me/summary', undefined, bearer, 'GET');
    const generate = (currentPassword, bearer = token) => request('/api/users/me/recovery-code', { currentPassword }, bearer);
    assert.equal((await generate('wrong')).status, 403);
    const first = await generate(password);
    assert.equal(first.status, 200);
    assert.equal(first.headers.get('cache-control'), 'no-store');
    const saved = await db.user.findUnique({ where: { email } });
    assert.equal(saved.recoveryCodeHash, recoveryDigest(first.body.recoveryCode));
    assert.ok(!JSON.stringify((await summary(token)).body).includes(first.body.recoveryCode));
    assert.ok(!JSON.stringify((await summary(token)).body).includes(saved.recoveryCodeHash));
    const revoked = await request('/api/users/me/revoke-sessions', { currentPassword: password }, token);
    assert.equal(revoked.status, 204);
    assert.equal((await summary(token)).status, 401);
    token = (await request('/api/auth/login', { email, password })).body.token;
    const replacement = await generate(password);
    assert.equal(replacement.status, 200);
    const recover = recoveryCode => request('/api/auth/recover', { email, recoveryCode, newPassword: next });
    assert.equal((await recover(first.body.recoveryCode)).status, 400);
    const results = await Promise.all([recover(replacement.body.recoveryCode), recover(replacement.body.recoveryCode)]);
    assert.deepEqual(results.map(r => r.status).sort(), [200, 400]);
    assert.equal((await recover(replacement.body.recoveryCode)).status, 400);
    assert.equal((await summary(token)).status, 401);
    assert.equal((await request('/api/auth/login', { email, password })).status, 401);
    const loggedIn = await request('/api/auth/login', { email, password: next });
    assert.equal(loggedIn.status, 200);
    token = loggedIn.body.token;
    assert.equal((await summary(token)).body.recoveryCodeCreatedAt, null);

    const fresh = await generate(next);
    assert.equal(fresh.status, 200);
    const changed = await request('/api/users/me/password', {
      currentPassword: next, newPassword: password,
    }, token);
    assert.equal(changed.status, 200);
    assert.equal((await summary(token)).status, 401);
    token = changed.body.token;
    assert.equal((await summary(token)).status, 200);
    assert.equal((await recover(fresh.body.recoveryCode)).status, 400);

    const other = await request('/api/auth/register', { email: 'other@example.test', password });
    assert.equal(other.status, 201);
    const otherCode = await generate(password, other.body.token);
    assert.equal(otherCode.status, 200);
    assert.equal((await request('/api/users/me/recovery-code', { currentPassword: password }, other.body.token, 'DELETE')).status, 204);
    assert.equal((await summary(other.body.token)).body.recoveryCodeCreatedAt, null);
    const puzzle = await request('/api/vault', { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', solutionPgn: '1. e4', tags: [] }, token);
    assert.equal(puzzle.status, 201);
    assert.equal((await request(`/api/vault/${puzzle.body.puzzle.id}/review`, { quality: 5 }, other.body.token)).status, 403);
    assert.equal((await request(`/api/vault/${puzzle.body.puzzle.id}/attempts`, { attemptId: randomUUID(), moveUci: 'e2e4', usedHint: false, evalLoss: 0, millis: 100 }, other.body.token)).status, 404);

    const attempts = Array.from({ length: 12 }, () => request('/api/auth/login', { email: 'absent@example.test', password }));
    const responses = await Promise.all(attempts);
    assert.ok(responses.every(r => r.status === 401));
    const blocked = await request('/api/auth/login', { email: 'absent@example.test', password });
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) > 0);
    assert.equal((await request('/api/auth/login', { email, password })).status, 200);

    const id = 'a'.repeat(64);
    const counts = await Promise.all(Array.from({ length: 12 }, () => consume(db, id, 3, new Date(Date.now() + 60_000))));
    assert.equal(counts.filter(Boolean).length, 3);
    const buckets = await db.securityRateBucket.findMany();
    assert.ok(buckets.every(row => /^[a-f\d]{64}$/.test(row.id) && row.count <= row.ceiling));
  });
