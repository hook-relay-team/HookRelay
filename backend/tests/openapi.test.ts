import { readFileSync, readdirSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

vi.hoisted(() => {
  process.env.ALLOW_PRIVATE_TARGETS = 'true'; // the test-event call goes to a local server
});
vi.mock('../src/queues/delivery.queue.js', () => ({ enqueueDelivery: vi.fn(async () => {}) }));

import { createApp } from '../src/app.js';
import { buildOpenApiDocument, registeredOps } from '../src/docs/openapi.js';
import { outbox } from '../src/lib/mailer.js';
import { getRedis } from '../src/lib/redis.js';
import { seedDemo } from '../src/scripts/seed-demo.js';
import { clearDb, newAgent, startDb, stopDb } from './helpers.js';

const spec = buildOpenApiDocument();
type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
const METHODS: Method[] = ['get', 'post', 'patch', 'delete'];

describe('OpenAPI document', () => {
  it('documents exactly the routes the app registers', () => {
    // Mount prefix of each router variable, mirroring app.ts.
    const prefixes: Record<string, string> = {
      authRouter: '/api/auth',
      meRouter: '/api/me',
      projectRouter: '/api/projects',
      scoped: '/api/projects/:projectId',
      v1Router: '/api/v1',
      healthRouter: '',
    };
    const found = new Set<string>();
    for (const file of readdirSync('src/routes')) {
      const src = readFileSync(`src/routes/${file}`, 'utf8');
      for (const m of src.matchAll(/\b(\w+)\s*\.(get|post|patch|delete)\(\s*'([^']*)'/g)) {
        const [, router, method, path] = m;
        if (!router || !(router in prefixes)) continue;
        const full = ((prefixes[router] ?? '') + (path === '/' ? '' : (path ?? ''))).replace(
          /:(\w+)/g,
          '{$1}',
        );
        found.add(`${(method ?? '').toUpperCase()} ${full}`);
      }
    }
    const documented = new Set(
      Object.entries(spec.paths ?? {}).flatMap(([p, item]) =>
        METHODS.filter((m) => item && m in item).map((m) => `${m.toUpperCase()} ${p}`),
      ),
    );
    expect(found.size).toBeGreaterThan(40);
    expect([...found].filter((r) => !documented.has(r))).toEqual([]); // routes missing from Swagger
    expect([...documented].filter((r) => !found.has(r))).toEqual([]); // docs for routes that do not exist
  });

  it('gives every operation a tag, summary, error responses and the right security', () => {
    for (const [path, item] of Object.entries(spec.paths ?? {})) {
      for (const m of METHODS) {
        const o = item?.[m];
        if (!o) continue;
        const where = `${m.toUpperCase()} ${path}`;
        expect(o.tags?.length, where).toBeGreaterThan(0);
        expect(o.summary, where).toBeTruthy();
        expect(o.responses?.['429'], where).toBeTruthy();
        const publicRoute = /^\/(healthz|readyz)|^\/api\/auth\/(?!resend)/.test(path);
        if (publicRoute) expect(o.security, where).toEqual([]);
        else if (path.startsWith('/api/v1/'))
          expect(o.security, where).toEqual([{ bearerAuth: [] }]);
        else {
          expect(o.security, where).toEqual([{ cookieAuth: [] }]);
          expect(o.responses?.['401'], where).toBeTruthy();
        }
      }
    }
    expect(Object.keys(spec.components?.securitySchemes ?? {}).sort()).toEqual([
      'bearerAuth',
      'cookieAuth',
    ]);
  });

  it('matches the committed backend/openapi.json (run `npm run openapi:export` if this fails)', () => {
    const committed = JSON.parse(readFileSync('openapi.json', 'utf8'));
    expect(committed).toEqual(JSON.parse(JSON.stringify(spec)));
  });

  it('is served at /api/openapi.json and /api/docs', async () => {
    const app = createApp();
    const json = await request(app).get('/api/openapi.json').expect(200);
    expect(json.body.openapi).toBe('3.1.0');
    const ui = await request(app).get('/api/docs/').expect(200);
    expect(ui.text).toMatch(/swagger/i);
  });
});

describe('contract: real responses match the documented schemas', () => {
  let server: http.Server;
  let receiverUrl = '';
  beforeAll(async () => {
    await startDb();
    server = http.createServer((_q, r) => void r.writeHead(200).end('ok'));
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    receiverUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/hook`;
  });
  afterAll(async () => {
    server.closeAllConnections();
    server.close();
    getRedis().disconnect();
    await stopDb();
  });

  const exercised = new Set<string>();
  /** Calls the API and validates the body against the schema documented for that status. */
  function client(agent: request.Agent | typeof request) {
    return async (
      method: Method,
      template: string,
      opts: {
        vars?: Record<string, string>;
        body?: object;
        query?: string;
        headers?: Record<string, string>;
        status: number;
      },
    ) => {
      const path = template.replace(
        /\{(\w+)\}/g,
        (_, k: string) => opts.vars?.[k] ?? `MISSING_${k}`,
      );
      let req = (agent as request.Agent)[method](path + (opts.query ? `?${opts.query}` : ''));
      for (const [k, v] of Object.entries(opts.headers ?? {})) req = req.set(k, v);
      const res = await (opts.body ? req.send(opts.body) : req);
      expect(res.status, `${method.toUpperCase()} ${path} -> ${JSON.stringify(res.body)}`).toBe(
        opts.status,
      );
      expect(
        spec.paths?.[template]?.[method]?.responses?.[String(opts.status)],
        `status ${opts.status} is not documented for ${method.toUpperCase()} ${template}`,
      ).toBeTruthy();
      const documented = registeredOps.find(
        (o) => o.method === method && o.path === template && o.status === opts.status,
      );
      if (documented?.schema) {
        const parsed = documented.schema.safeParse(res.body);
        expect(
          parsed.success,
          `${method.toUpperCase()} ${template}: ${JSON.stringify(parsed.error?.issues)}`,
        ).toBe(true);
      }
      exercised.add(`${method.toUpperCase()} ${template}`);
      return res;
    };
  }

  it('auth, profile and health responses', async () => {
    await clearDb();
    const agent = newAgent();
    const call = client(agent);
    const creds = { email: 'contract@example.com', name: 'Contract', password: 'contract-pass-1' };
    await call('post', '/api/auth/signup', { body: creds, status: 201 });
    await call('post', '/api/auth/resend-verification', { status: 200 });
    const verify = outbox.at(-1)!.text.match(/token=(\S+)/)![1]!;
    await call('post', '/api/auth/verify-email', { body: { token: verify }, status: 200 });
    await call('get', '/api/me', { status: 200 });
    await call('patch', '/api/me', { body: { name: 'Renamed' }, status: 200 });
    await call('post', '/api/me/password', {
      body: { currentPassword: creds.password, newPassword: 'contract-pass-2' },
      status: 200,
    });
    await call('post', '/api/auth/refresh', { status: 200 });
    await call('post', '/api/auth/forgot-password', { body: { email: creds.email }, status: 200 });
    const reset = outbox.at(-1)!.text.match(/token=(\S+)/)![1]!;
    await call('post', '/api/auth/reset-password', {
      body: { token: reset, password: 'contract-pass-3' },
      status: 200,
    });
    await call('post', '/api/auth/login', {
      body: { email: creds.email, password: 'contract-pass-3' },
      status: 200,
    });
    await call('post', '/api/auth/logout', { status: 204 });
    await call('post', '/api/auth/login', {
      body: { email: creds.email, password: 'contract-pass-3' },
      status: 200,
    });
    await call('delete', '/api/me', { body: { password: 'contract-pass-3' }, status: 204 });

    const anon = client(request(createApp()) as never);
    await call('get', '/api/me', { status: 401 });
    expect((await request(createApp()).get('/healthz')).body).toEqual({ status: 'ok' });
    await client(newAgent())('get', '/healthz', { status: 200 });
    const ready = await newAgent().get('/readyz');
    expect([200, 503]).toContain(ready.status);
    exercised.add('GET /readyz');
    void anon;
  });

  it('every other route, using seeded demo data', async () => {
    await clearDb();
    const demo = await seedDemo();
    const agent = newAgent();
    const call = client(agent);
    await call('post', '/api/auth/login', {
      body: { email: demo.email, password: demo.password },
      status: 200,
    });

    const P = '/api/projects/{projectId}';
    const projectId = demo.projectId;
    const v = { projectId };

    await call('get', '/api/projects', { status: 200 });
    await call('get', P, { vars: v, status: 200 });
    await call('patch', P, { vars: v, body: { settings: { maxAttempts: 8 } }, status: 200 });

    // read-only lists on real, varied data
    const eps = (await call('get', `${P}/endpoints`, { vars: v, status: 200 })).body.endpoints as {
      id: string;
      url: string;
      enabled: boolean;
    }[];
    const healthy = eps.find((e) => e.url.endsWith('/billing'))!;
    const flaky = eps.find((e) => e.url.includes('/crm'))!;
    await call('get', `${P}/endpoints/{endpointId}`, {
      vars: { ...v, endpointId: healthy.id },
      status: 200,
    });
    await call('get', `${P}/endpoints/{endpointId}/secret`, {
      vars: { ...v, endpointId: healthy.id },
      status: 200,
    });
    await call('get', `${P}/endpoints/{endpointId}/stats`, {
      vars: { ...v, endpointId: flaky.id },
      status: 200,
    });
    for (const range of ['24h', '7d', '30d'])
      await call('get', `${P}/stats`, { vars: v, query: `range=${range}`, status: 200 });

    const events = (await call('get', `${P}/events`, { vars: v, query: 'limit=5', status: 200 }))
      .body;
    expect(events.nextCursor).toBeTruthy();
    await call('get', `${P}/events`, {
      vars: v,
      query: `limit=5&cursor=${events.nextCursor}`,
      status: 200,
    });
    await call('get', `${P}/events/{eventId}`, {
      vars: { ...v, eventId: events.events[0].id },
      status: 200,
    });

    for (const status of ['succeeded', 'dead', 'retrying']) {
      const list = (
        await call('get', `${P}/deliveries`, {
          vars: v,
          query: `status=${status}&limit=5`,
          status: 200,
        })
      ).body;
      expect(list.deliveries.length, status).toBeGreaterThan(0);
      await call('get', `${P}/deliveries/{deliveryId}`, {
        vars: { ...v, deliveryId: list.deliveries[0].id },
        status: 200,
      });
    }

    // event types
    await call('get', `${P}/event-types`, { vars: v, status: 200 });
    const et = (
      await call('post', `${P}/event-types`, {
        vars: v,
        body: { name: 'contract.test', examplePayload: { a: 1 } },
        status: 201,
      })
    ).body.eventType;
    await call('patch', `${P}/event-types/{typeId}`, {
      vars: { ...v, typeId: et.id },
      body: { archived: true },
      status: 200,
    });
    await call('delete', `${P}/event-types/{typeId}`, {
      vars: { ...v, typeId: et.id },
      status: 204,
    });

    // api keys + ingestion
    await call('get', `${P}/api-keys`, { vars: v, status: 200 });
    const key = (
      await call('post', `${P}/api-keys`, { vars: v, body: { name: 'contract' }, status: 201 })
    ).body.apiKey;
    const ingest = client(request(createApp()) as never);
    void ingest;
    const bearer = { Authorization: `Bearer ${key.key}` };
    const api = (status: number, body: object) =>
      request(createApp()).post('/api/v1/events').set(bearer).send(body).expect(status);
    const doc = (status: number) =>
      spec.paths?.['/api/v1/events']?.post?.responses?.[String(status)];
    const first = await api(202, {
      eventType: 'invoice.paid',
      payload: { a: 1 },
      idempotencyKey: 'c-1',
    });
    const dup = await api(200, {
      eventType: 'invoice.paid',
      payload: { a: 1 },
      idempotencyKey: 'c-1',
    });
    expect(doc(202) && doc(200)).toBeTruthy();
    const ingestSchema = registeredOps.find((o) => o.path === '/api/v1/events')!.schema!;
    expect(ingestSchema.safeParse(first.body).success).toBe(true);
    expect(ingestSchema.safeParse(dup.body).success).toBe(true);
    exercised.add('POST /api/v1/events');
    await call('delete', `${P}/api-keys/{keyId}`, { vars: { ...v, keyId: key.id }, status: 200 });

    // endpoints: create, update, rotate, test, delete
    const created = (
      await call('post', `${P}/endpoints`, {
        vars: v,
        body: { url: receiverUrl, eventTypes: ['invoice.paid'] },
        status: 201,
      })
    ).body.endpoint;
    const e = { ...v, endpointId: created.id as string };
    await call('put', `${P}/endpoints/{endpointId}`, {
      vars: e,
      body: { url: receiverUrl },
      status: 200,
    });
    await call('patch', `${P}/endpoints/{endpointId}`, {
      vars: e,
      body: { description: 'contract' },
      status: 200,
    });
    await call('post', `${P}/endpoints/{endpointId}/rotate-secret`, { vars: e, status: 200 });
    const test = await call('post', `${P}/endpoints/{endpointId}/test`, {
      vars: e,
      body: {},
      status: 200,
    });
    expect(test.body.result.success).toBe(true);

    // replay: single, bulk, resend
    const dead = (
      await call('get', `${P}/deliveries`, {
        vars: v,
        query: `status=dead&endpointId=${flaky.id}&limit=1`,
        status: 200,
      })
    ).body.deliveries[0];
    await call('post', `${P}/deliveries/{deliveryId}/retry`, {
      vars: { ...v, deliveryId: dead.id },
      status: 202,
    });
    await call('post', `${P}/deliveries/replay`, {
      vars: v,
      body: { filter: { endpointId: flaky.id }, limit: 5 },
      status: 202,
    });
    await call('post', `${P}/events/{eventId}/resend`, {
      vars: { ...v, eventId: events.events[0].id },
      body: { endpointId: healthy.id },
      status: 202,
    });
    await call('delete', `${P}/endpoints/{endpointId}`, { vars: e, status: 204 });

    // error shapes
    const bad = await call('post', P.replace('/{projectId}', ''), {
      body: { name: '' },
      status: 400,
    });
    expect(bad.body.error.details.length).toBeGreaterThan(0);
    await call('get', `${P}/deliveries/{deliveryId}`, {
      vars: { ...v, deliveryId: '0'.repeat(24) },
      status: 404,
    });

    const created2 = (
      await call('post', '/api/projects', { body: { name: 'Throwaway' }, status: 201 })
    ).body.project;
    await call('delete', P, { vars: { projectId: created2.id }, status: 204 });
  });

  it('exercised every documented operation', () => {
    const all = registeredOps.map((o) => `${o.method.toUpperCase()} ${o.path}`);
    expect(all.filter((o) => !exercised.has(o))).toEqual([]);
  });
});
