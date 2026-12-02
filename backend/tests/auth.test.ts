import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { outbox } from '../src/lib/mailer.js';
import { RefreshToken } from '../src/models/user.js';
import { clearDb, credentials, newAgent, startDb, stopDb } from './helpers.js';

const tokenFrom = (re: RegExp) => outbox.at(-1)?.text.match(re)?.[1] ?? '';
const cookieValue = (res: request.Response, name: string) =>
  ((res.headers['set-cookie'] as string[] | undefined) ?? []).find((c) => c.startsWith(`${name}=`));

beforeAll(startDb);
afterAll(stopDb);
beforeEach(async () => {
  await clearDb();
  outbox.length = 0;
});

describe('auth flow', () => {
  it('signs up, sets httpOnly cookies, and serves /me', async () => {
    const agent = newAgent();
    const res = await agent.post('/api/auth/signup').send(credentials).expect(201);
    expect(res.body.user).toMatchObject({ email: credentials.email, emailVerified: false });
    expect(cookieValue(res, 'hr_access')).toMatch(/HttpOnly/i);
    expect(cookieValue(res, 'hr_refresh')).toMatch(/Path=\/api\/auth/);
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');
    await agent.get('/api/me').expect(200);
  });

  it('rejects duplicate emails, bad input and unauthenticated access', async () => {
    const agent = newAgent();
    await agent.post('/api/auth/signup').send(credentials).expect(201);
    await newAgent().post('/api/auth/signup').send(credentials).expect(409);
    const bad = await newAgent()
      .post('/api/auth/signup')
      .send({ email: 'x', password: '1' })
      .expect(400);
    expect(bad.body.error.code).toBe('bad_request');
    expect(bad.body.error.details.length).toBeGreaterThan(0);
    const anon = await newAgent().get('/api/me').expect(401);
    expect(anon.body.error.code).toBe('unauthorized');
  });

  it('logs in, rejects wrong passwords, and logs out', async () => {
    await newAgent().post('/api/auth/signup').send(credentials).expect(201);
    const agent = newAgent();
    await agent
      .post('/api/auth/login')
      .send({ ...credentials, password: 'nope-nope-1' })
      .expect(401);
    await agent.post('/api/auth/login').send(credentials).expect(200);
    await agent.get('/api/me').expect(200);
    await agent.post('/api/auth/logout').expect(204);
    await agent.get('/api/me').expect(401);
  });

  it('rotates refresh tokens and revokes the family on reuse', async () => {
    const agent = newAgent();
    const signup = await agent.post('/api/auth/signup').send(credentials).expect(201);
    const oldRefresh = cookieValue(signup, 'hr_refresh')!.split(';')[0]!;

    const rotated = await agent.post('/api/auth/refresh').expect(200);
    const newRefresh = cookieValue(rotated, 'hr_refresh')!.split(';')[0]!;
    expect(newRefresh).not.toBe(oldRefresh);

    // Replaying the already-rotated token is theft: 401 and the new token dies too.
    await request(createApp()).post('/api/auth/refresh').set('Cookie', oldRefresh).expect(401);
    await request(createApp()).post('/api/auth/refresh').set('Cookie', newRefresh).expect(401);
    expect(await RefreshToken.countDocuments({ revokedAt: null })).toBe(0);
  });

  it('verifies email with a one-time token', async () => {
    const agent = newAgent();
    await agent.post('/api/auth/signup').send(credentials).expect(201);
    const token = tokenFrom(/token=(\S+)/);
    await agent.post('/api/auth/verify-email').send({ token }).expect(200);
    expect((await agent.get('/api/me')).body.user.emailVerified).toBe(true);
    await agent.post('/api/auth/verify-email').send({ token }).expect(400);
  });

  it('resets a password and signs out other sessions', async () => {
    const agent = newAgent();
    await agent.post('/api/auth/signup').send(credentials).expect(201);
    outbox.length = 0;

    await newAgent()
      .post('/api/auth/forgot-password')
      .send({ email: 'ghost@example.com' })
      .expect(200);
    expect(outbox).toHaveLength(0); // unknown email: same response, no mail
    await newAgent()
      .post('/api/auth/forgot-password')
      .send({ email: credentials.email })
      .expect(200);
    const token = tokenFrom(/token=(\S+)/);

    const newPassword = 'brand-new-pass-2';
    await newAgent()
      .post('/api/auth/reset-password')
      .send({ token, password: newPassword })
      .expect(200);
    await newAgent()
      .post('/api/auth/reset-password')
      .send({ token, password: newPassword })
      .expect(400);
    await agent.post('/api/auth/refresh').expect(401);
    await newAgent()
      .post('/api/auth/login')
      .send({ ...credentials, password: newPassword })
      .expect(200);
  });

  it('updates profile, changes password, and deletes the account', async () => {
    const agent = newAgent();
    await agent.post('/api/auth/signup').send(credentials).expect(201);
    const r = await agent.patch('/api/me').send({ name: 'Ada L.' }).expect(200);
    expect(r.body.user.name).toBe('Ada L.');

    await agent
      .post('/api/me/password')
      .send({ currentPassword: 'wrong-wrong-1', newPassword: 'another-pass-3' })
      .expect(400);
    await agent
      .post('/api/me/password')
      .send({ currentPassword: credentials.password, newPassword: 'another-pass-3' })
      .expect(200);

    await agent.delete('/api/me').send({ password: 'wrong-wrong-1' }).expect(400);
    await agent.delete('/api/me').send({ password: 'another-pass-3' }).expect(204);
    await agent.get('/api/me').expect(401);
    await newAgent()
      .post('/api/auth/login')
      .send({ ...credentials, password: 'another-pass-3' })
      .expect(401);
  });
});

describe('platform basics', () => {
  it('returns the consistent error shape for 404 and bad JSON, with a request id', async () => {
    const app = createApp();
    const nf = await request(app).get('/api/nope').expect(404);
    expect(nf.body.error.code).toBe('not_found');
    expect(nf.get('x-request-id')).toBeTruthy();
    const bad = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{oops')
      .expect(400);
    expect(bad.body.error.code).toBe('invalid_json');
  });

  it('answers /healthz and enforces the CORS allowlist', async () => {
    const app = createApp();
    await request(app).get('/healthz').expect(200);
    const ok = await request(app).get('/healthz').set('Origin', 'http://localhost:5173');
    expect(ok.get('access-control-allow-origin')).toBe('http://localhost:5173');
    const evil = await request(app).get('/healthz').set('Origin', 'https://evil.example');
    expect(evil.get('access-control-allow-origin')).toBeUndefined();
  });
});
