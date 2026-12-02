import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { Delivery, Event } from '../src/models/event.js';
import { Endpoint } from '../src/models/endpoint.js';
import { decrypt } from '../src/lib/crypto.js';
import { enqueueDelivery } from '../src/queues/delivery.queue.js';
import { clearDb, credentials, newAgent, startDb, stopDb } from './helpers.js';

// Redis is not needed here: we only assert what gets queued.
vi.mock('../src/queues/delivery.queue.js', () => ({ enqueueDelivery: vi.fn(async () => {}) }));

beforeAll(startDb);
afterAll(stopDb);
beforeEach(async () => {
  await clearDb();
  vi.mocked(enqueueDelivery).mockClear();
});

async function setup() {
  const agent = newAgent();
  await agent.post('/api/auth/signup').send(credentials).expect(201);
  const { body } = await agent.post('/api/projects').send({ name: 'Acme' }).expect(201);
  const projectId = body.project.id as string;
  const base = `/api/projects/${projectId}`;
  const key = (await agent.post(`${base}/api-keys`).send({ name: 'prod' }).expect(201)).body.apiKey
    .key as string;
  const ingest = (b: object, headers: Record<string, string> = {}) =>
    request(createApp())
      .post('/api/v1/events')
      .set('Authorization', `Bearer ${key}`)
      .set(headers)
      .send(b);
  const addEndpoint = async (extra: object = {}) =>
    (
      await agent
        .post(`${base}/endpoints`)
        .send({ url: 'https://example.com/hook', ...extra })
        .expect(201)
    ).body.endpoint as { id: string; secret: string };
  return { agent, projectId, base, key, ingest, addEndpoint };
}

describe('projects', () => {
  it('creates, renames, lists and deletes, and hides other users projects (no IDOR)', async () => {
    const { agent, base, projectId } = await setup();
    await agent.patch(base).send({ name: 'Renamed' }).expect(200);
    expect((await agent.get('/api/projects')).body.projects[0].name).toBe('Renamed');

    const other = newAgent();
    await other
      .post('/api/auth/signup')
      .send({ ...credentials, email: 'eve@example.com' })
      .expect(201);
    await other.get(base).expect(404);
    await other.get(`${base}/endpoints`).expect(404);
    await other.delete(base).expect(404);
    await newAgent().get(base).expect(401);
    await agent.get('/api/projects/not-an-id').expect(400);

    await agent.delete(base).expect(204);
    await agent.get(base).expect(404);
    expect(projectId).toBeTruthy();
  });

  it('validates settings and recomputes expiry when retention changes', async () => {
    const { agent, base, ingest } = await setup();
    await agent
      .patch(base)
      .send({ settings: { retentionDays: 0 } })
      .expect(400);
    const id = (await ingest({ eventType: 'a.b', payload: {} }).expect(202)).body.id as string;
    const before = (await Event.findById(id))!;

    await agent
      .patch(base)
      .send({ settings: { retentionDays: 1 } })
      .expect(200);
    const after = (await Event.findById(id))!;
    const dayMs = 86_400_000;
    expect(after.expiresAt.getTime() - after.createdAt.getTime()).toBe(dayMs);
    expect(after.expiresAt.getTime()).toBeLessThan(before.expiresAt.getTime());
  });
});

describe('api keys', () => {
  it('shows the key once, stores only a hash, and stops working when revoked', async () => {
    const { agent, base, key, ingest } = await setup();
    expect(key).toMatch(/^hr_live_/);
    const list = (await agent.get(`${base}/api-keys`).expect(200)).body.apiKeys;
    expect(JSON.stringify(list)).not.toContain(key);
    expect(list[0].prefix).toBe(key.slice(0, 12));

    await ingest({ eventType: 'a.b', payload: {} }).expect(202);
    await agent.delete(`${base}/api-keys/${list[0].id}`).expect(200);
    await ingest({ eventType: 'a.b', payload: {} }).expect(401);
  });

  it('rejects missing, malformed and unknown keys', async () => {
    await request(createApp()).post('/api/v1/events').send({}).expect(401);
    await request(createApp())
      .post('/api/v1/events')
      .set('Authorization', 'Bearer hr_live_unknown')
      .send({ eventType: 'a', payload: {} })
      .expect(401);
  });
});

describe('event types', () => {
  it('supports CRUD and rejects duplicates', async () => {
    const { agent, base } = await setup();
    const body = { name: 'invoice.paid', examplePayload: { id: 1 } };
    const created = (await agent.post(`${base}/event-types`).send(body).expect(201)).body.eventType;
    await agent.post(`${base}/event-types`).send(body).expect(409);
    await agent.post(`${base}/event-types`).send({ name: 'bad name!' }).expect(400);
    const updated = await agent
      .patch(`${base}/event-types/${created.id}`)
      .send({ archived: true })
      .expect(200);
    expect(updated.body.eventType.archived).toBe(true);
    await agent.delete(`${base}/event-types/${created.id}`).expect(204);
    expect((await agent.get(`${base}/event-types`)).body.eventTypes).toHaveLength(0);
  });
});

describe('endpoints', () => {
  it('creates with a whsec_ secret, never leaks it in lists, and encrypts it at rest', async () => {
    const { agent, base, addEndpoint } = await setup();
    const ep = await addEndpoint();
    expect(ep.secret).toMatch(/^whsec_/);
    const list = (await agent.get(`${base}/endpoints`)).body.endpoints;
    expect(JSON.stringify(list)).not.toContain(ep.secret);
    const stored = (await Endpoint.findById(ep.id))!;
    expect(stored.secret).not.toContain('whsec_');
    expect(decrypt(stored.secret)).toBe(ep.secret);
    expect((await agent.get(`${base}/endpoints/${ep.id}/secret`)).body.secret).toBe(ep.secret);
  });

  it('PUT replaces the whole configuration; PATCH changes only what it names', async () => {
    const { agent, base, addEndpoint } = await setup();
    const ep = await addEndpoint();
    const url = `${base}/endpoints/${ep.id}`;
    await agent
      .patch(url)
      .send({ description: 'billing', timeoutMs: 5000, eventTypes: ['a.b'] })
      .expect(200);
    // PATCH left the rest alone
    const patched = (await agent.get(url)).body.endpoint;
    expect(patched).toMatchObject({ description: 'billing', timeoutMs: 5000 });

    const put = await agent.put(url).send({ url: patched.url, rateLimitPerSec: 3 }).expect(200);
    // PUT reset everything it did not send back to the defaults, and kept the secret
    expect(put.body.endpoint).toMatchObject({
      description: '',
      timeoutMs: 15_000,
      eventTypes: [],
      rateLimitPerSec: 3,
      enabled: true,
    });
    expect((await agent.get(`${url}/secret`)).body.secret).toBe(ep.secret);

    await agent.put(url).send({ rateLimitPerSec: 3 }).expect(400); // url is required for a replacement
    await agent.put(url).send({ url: 'https://127.0.0.1/hook' }).expect(400); // still SSRF-checked
    await agent
      .put(`${base}/endpoints/6b0b26258924f86dc387a4e3`)
      .send({ url: patched.url })
      .expect(404);
  });

  it('rejects unsafe or invalid URLs and bad headers', async () => {
    const { agent, base } = await setup();
    const post = (b: object) => agent.post(`${base}/endpoints`).send(b);
    await post({ url: 'http://example.com/hook' }).expect(400); // http outside dev
    await post({ url: 'https://169.254.169.254/latest' }).expect(400);
    await post({ url: 'https://127.0.0.1/hook' }).expect(400);
    await post({ url: 'not a url' }).expect(400);
    await post({ url: 'https://example.com', headers: [{ key: 'x y', value: 'v' }] }).expect(400);
  });

  it('rotates the secret and keeps the old one valid for 24h', async () => {
    const { agent, base, addEndpoint } = await setup();
    const ep = await addEndpoint();
    const r = (await agent.post(`${base}/endpoints/${ep.id}/rotate-secret`).expect(200)).body;
    expect(r.secret).not.toBe(ep.secret);
    expect(r.previousSecret).toBe(ep.secret);
    expect(r.endpoint.hasPreviousSecret).toBe(true);
    const hours = (new Date(r.endpoint.previousSecretExpiresAt).getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(23.9);

    await Endpoint.updateOne({ _id: ep.id }, { previousSecretExpiresAt: new Date(Date.now() - 1) });
    const after = (await agent.get(`${base}/endpoints/${ep.id}/secret`)).body;
    expect(after.previousSecret).toBeNull();
  });

  it('re-enabling clears the auto-disabled state', async () => {
    const { agent, base, addEndpoint } = await setup();
    const ep = await addEndpoint();
    await Endpoint.updateOne(
      { _id: ep.id },
      { enabled: false, disabledReason: 'too many failures', consecutiveFailures: 20 },
    );
    const r = await agent.patch(`${base}/endpoints/${ep.id}`).send({ enabled: true }).expect(200);
    expect(r.body.endpoint).toMatchObject({
      enabled: true,
      disabledReason: null,
      consecutiveFailures: 0,
    });
  });
});

describe('event ingestion', () => {
  it('fans out only to enabled endpoints that subscribe to the event type', async () => {
    const { agent, base, ingest, addEndpoint } = await setup();
    const all = await addEndpoint();
    const paid = await addEndpoint({ eventTypes: ['invoice.paid'] });
    await addEndpoint({ eventTypes: ['user.created'] });
    const off = await addEndpoint();
    await agent.patch(`${base}/endpoints/${off.id}`).send({ enabled: false }).expect(200);

    const res = await ingest({ eventType: 'invoice.paid', payload: { amount: 5 } }).expect(202);
    expect(res.body).toMatchObject({ deliveries: 2, duplicate: false, eventType: 'invoice.paid' });
    const deliveries = await Delivery.find({ eventId: res.body.id });
    expect(deliveries.map((d) => d.endpointId.toString()).sort()).toEqual([all.id, paid.id].sort());
    expect(deliveries.every((d) => d.status === 'pending')).toBe(true);
    expect(enqueueDelivery).toHaveBeenCalledTimes(2);
  });

  it('returns the original event for a repeated idempotency key (body or header)', async () => {
    const { ingest, addEndpoint } = await setup();
    await addEndpoint();
    const first = await ingest({ eventType: 'a.b', payload: {}, idempotencyKey: 'k1' }).expect(202);
    const again = await ingest({
      eventType: 'a.b',
      payload: { x: 1 },
      idempotencyKey: 'k1',
    }).expect(200);
    expect(again.body).toMatchObject({ id: first.body.id, duplicate: true, deliveries: 1 });
    const viaHeader = await ingest({ eventType: 'a.b', payload: {} }, { 'Idempotency-Key': 'k1' });
    expect(viaHeader.body.id).toBe(first.body.id);
    expect(await Event.countDocuments()).toBe(1);
    expect(await Delivery.countDocuments()).toBe(1);
    expect(enqueueDelivery).toHaveBeenCalledTimes(1);
  });

  it('keeps one event when the same key arrives concurrently', async () => {
    const { ingest } = await setup();
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        ingest({ eventType: 'a.b', payload: {}, idempotencyKey: 'race' }),
      ),
    );
    expect(new Set(results.map((r) => r.body.id)).size).toBe(1);
    expect(await Event.countDocuments()).toBe(1);
  });

  it('scopes idempotency keys per project', async () => {
    const a = await setup();
    const first = await a
      .ingest({ eventType: 'a.b', payload: {}, idempotencyKey: 'same' })
      .expect(202);
    // second project owned by the same user, own key
    const p2 = (await a.agent.post('/api/projects').send({ name: 'Two' })).body.project.id;
    const k2 = (await a.agent.post(`/api/projects/${p2}/api-keys`).send({ name: 'k' })).body.apiKey
      .key;
    const second = await request(createApp())
      .post('/api/v1/events')
      .set('Authorization', `Bearer ${k2}`)
      .send({ eventType: 'a.b', payload: {}, idempotencyKey: 'same' })
      .expect(202);
    expect(second.body.id).not.toBe(first.body.id);
  });

  it('validates input and enforces the payload size limit', async () => {
    const { ingest } = await setup();
    await ingest({ payload: {} }).expect(400);
    await ingest({ eventType: 'bad type', payload: {} }).expect(400);
    await ingest({ eventType: 'a.b', payload: 'not-an-object' }).expect(400);
    const big = await ingest({ eventType: 'a.b', payload: { blob: 'x'.repeat(300_000) } }).expect(
      413,
    );
    expect(big.body.error.code).toBe('payload_too_large');
  });

  it('still accepts the event when queueing fails, leaving deliveries pending', async () => {
    const { ingest, addEndpoint } = await setup();
    await addEndpoint();
    vi.mocked(enqueueDelivery).mockRejectedValueOnce(new Error('redis down'));
    const res = await ingest({ eventType: 'a.b', payload: {} }).expect(202);
    expect((await Delivery.findOne({ eventId: res.body.id }))!.status).toBe('pending');
  });
});
