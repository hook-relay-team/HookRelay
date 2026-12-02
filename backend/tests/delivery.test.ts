import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.ALLOW_PRIVATE_TARGETS = 'true'; // local receiver on 127.0.0.1
});
vi.mock('../src/queues/delivery.queue.js', () => ({ enqueueDelivery: vi.fn(async () => {}) }));

import { createMemoryThrottle } from '../src/lib/throttle.js';
import { Endpoint } from '../src/models/endpoint.js';
import { Delivery, DeliveryAttempt, Event } from '../src/models/event.js';
import { Project } from '../src/models/project.js';
import { enqueueDelivery } from '../src/queues/delivery.queue.js';
import { processDelivery, sweepStuckDeliveries } from '../src/services/delivery-engine.js';
import { createEndpoint } from '../src/services/endpoint.service.js';
import { ingestEvent } from '../src/services/event.service.js';
import { clearDb, credentials, newAgent, startDb, stopDb } from './helpers.js';

type Reply = { status: number; headers?: Record<string, string>; body?: string; delayMs?: number };
let reply: (path: string) => Reply = () => ({ status: 200 });
let received: { headers: http.IncomingHttpHeaders; body: string }[] = [];
let server: http.Server;
let baseUrl = '';

beforeAll(async () => {
  await startDb();
  server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      received.push({ headers: req.headers, body });
      const r = reply(req.url ?? '/');
      setTimeout(() => res.writeHead(r.status, r.headers).end(r.body ?? ''), r.delayMs ?? 0);
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  server.closeAllConnections();
  server.close();
  await stopDb();
});
beforeEach(async () => {
  await clearDb();
  received = [];
  reply = () => ({ status: 200 });
  vi.mocked(enqueueDelivery).mockClear();
});
afterEach(() => vi.useRealTimers());

const deps = () => ({
  throttle: createMemoryThrottle(),
  enqueue: enqueueDelivery as never,
  allowPrivate: true,
});

async function world(opts: { settings?: object; endpoint?: object } = {}) {
  const agent = newAgent();
  await agent.post('/api/auth/signup').send(credentials).expect(201);
  const projectId = (await agent.post('/api/projects').send({ name: 'P' })).body.project
    .id as string;
  if (opts.settings)
    await agent.patch(`/api/projects/${projectId}`).send({ settings: opts.settings });
  const base = `/api/projects/${projectId}`;
  const ep = await createEndpoint(projectId, { url: `${baseUrl}/hook`, ...opts.endpoint });
  const send = async (eventType = 'order.created', payload: object = { n: 1 }) => {
    const r = await ingestEvent(projectId, {
      eventType,
      payload: payload as Record<string, unknown>,
    });
    return (await Delivery.findOne({ eventId: r.id }))!;
  };
  const refresh = (id: unknown) => Delivery.findById(id).then((d) => d!);
  return { agent, projectId, base, ep, send, refresh };
}

describe('delivery engine', () => {
  it('delivers, signs, and records the attempt (custom secrets redacted in logs)', async () => {
    const w = await world({
      endpoint: { headers: [{ key: 'Authorization', value: 'Bearer top-secret' }] },
    });
    const d = await w.send();
    expect(await processDelivery(d.id, deps())).toEqual({ outcome: 'succeeded' });

    const done = await w.refresh(d._id);
    expect(done).toMatchObject({ status: 'succeeded', attemptCount: 1, lastResponseStatus: 200 });
    expect(received[0]!.headers.authorization).toBe('Bearer top-secret'); // sent for real
    const body = JSON.parse(received[0]!.body);
    expect(body).toMatchObject({ type: 'order.created', data: { n: 1 } });

    const [a] = await DeliveryAttempt.find({ deliveryId: d._id }).lean();
    expect(a).toMatchObject({ attempt: 1, success: true, responseStatus: 200 });
    expect((a!.requestHeaders as unknown as Record<string, string>).Authorization).toBe(
      '[redacted]',
    );
    expect((a!.requestHeaders as unknown as Record<string, string>)['webhook-id']).toBe(
      `msg_${d.id}`,
    );
    expect(a!.requestBody).toBe(received[0]!.body);
  });

  it('schedules a retry on failure, then succeeds and resets the failure streak', async () => {
    const w = await world();
    const d = await w.send();
    reply = () => ({ status: 500, body: 'oops' });
    const out = await processDelivery(d.id, deps());
    expect(out.outcome).toBe('retry');
    const delay = (out as { delayMs: number }).delayMs;
    expect(delay).toBeGreaterThanOrEqual(4000);
    expect(delay).toBeLessThanOrEqual(6000);
    expect(enqueueDelivery).toHaveBeenLastCalledWith(d.id, 2, delay);
    expect(await w.refresh(d._id)).toMatchObject({
      status: 'retrying',
      attemptCount: 1,
      lastError: 'HTTP 500',
    });
    expect((await Endpoint.findById(w.ep.id))!.consecutiveFailures).toBe(1);

    reply = () => ({ status: 204 });
    expect((await processDelivery(d.id, deps())).outcome).toBe('succeeded');
    expect((await Endpoint.findById(w.ep.id))!.consecutiveFailures).toBe(0);
    expect(await DeliveryAttempt.countDocuments({ deliveryId: d._id })).toBe(2);
  });

  it('marks the delivery dead after the project max attempts', async () => {
    const w = await world({ settings: { maxAttempts: 2 } });
    const d = await w.send();
    reply = () => ({ status: 503 });
    expect((await processDelivery(d.id, deps())).outcome).toBe('retry');
    expect((await processDelivery(d.id, deps())).outcome).toBe('dead');
    const dead = await w.refresh(d._id);
    expect(dead).toMatchObject({ status: 'dead', attemptCount: 2 });
    expect(dead.completedAt).toBeTruthy();
    expect(enqueueDelivery).toHaveBeenCalledTimes(2); // 1 at ingestion + 1 retry, none after dead
    expect((await processDelivery(d.id, deps())).outcome).toBe('skipped'); // terminal: not re-run
  });

  it('honours Retry-After on 429', async () => {
    const w = await world();
    const d = await w.send();
    reply = () => ({ status: 429, headers: { 'retry-after': '120' } });
    const out = await processDelivery(d.id, deps());
    expect((out as { delayMs: number }).delayMs).toBeGreaterThanOrEqual(120_000);
  });

  it('records timeouts as errors and retries', async () => {
    const w = await world({ endpoint: { timeoutMs: 1000 } });
    const d = await w.send();
    reply = () => ({ status: 200, delayMs: 2500 });
    expect((await processDelivery(d.id, deps())).outcome).toBe('retry');
    const a = await DeliveryAttempt.findOne({ deliveryId: d._id }).lean();
    expect(a).toMatchObject({ success: false, error: { type: 'timeout' } });
  });

  it('auto-disables after N consecutive failures, parks later deliveries, and recovers on replay', async () => {
    const w = await world({ settings: { autoDisableThreshold: 3 } });
    const ds = [await w.send(), await w.send(), await w.send(), await w.send()];
    reply = () => ({ status: 500 });
    for (const d of ds.slice(0, 3)) await processDelivery(d.id, deps());

    const ep = (await Endpoint.findById(w.ep.id))!;
    expect(ep.enabled).toBe(false);
    expect(ep.disabledReason).toMatch(/3 consecutive failures/);
    // new events skip a disabled endpoint
    expect((await ingestEvent(w.projectId, { eventType: 'x', payload: {} })).deliveries).toBe(0);

    // an already-queued delivery is parked, not attempted
    const before = received.length;
    expect((await processDelivery(ds[3]!.id, deps())).outcome).toBe('parked');
    expect(received.length).toBe(before);
    expect(await w.refresh(ds[3]!._id)).toMatchObject({
      status: 'failed',
      lastError: 'Endpoint is disabled',
    });

    // can't replay into a disabled endpoint; re-enable, then replay delivers it
    await w.agent.post(`${w.base}/deliveries/${ds[3]!.id}/retry`).expect(409);
    await w.agent.patch(`${w.base}/endpoints/${w.ep.id}`).send({ enabled: true }).expect(200);
    reply = () => ({ status: 200 });
    await w.agent.post(`${w.base}/deliveries/${ds[3]!.id}/retry`).expect(202);
    expect(await w.refresh(ds[3]!._id)).toMatchObject({ status: 'pending' });
    expect((await processDelivery(ds[3]!.id, deps())).outcome).toBe('succeeded');
  });

  it('ignores failures older than the window when counting a streak', async () => {
    const w = await world({ settings: { autoDisableThreshold: 2, autoDisableWindowHours: 1 } });
    await Endpoint.updateOne(
      { _id: w.ep.id },
      { consecutiveFailures: 1, firstFailureAt: new Date(Date.now() - 2 * 3_600_000) },
    );
    reply = () => ({ status: 500 });
    await processDelivery((await w.send()).id, deps());
    const ep = (await Endpoint.findById(w.ep.id))!;
    expect(ep.enabled).toBe(true); // stale streak restarted at 1, not 2
    expect(ep.consecutiveFailures).toBe(1);
  });

  it('delays instead of attempting when the endpoint is at its concurrency cap', async () => {
    const w = await world();
    const d = await w.send();
    const throttle = createMemoryThrottle();
    for (let i = 0; i < 5; i++) await throttle.acquire(w.ep.id, 1000, 5); // fill all 5 slots
    const out = await processDelivery(d.id, { ...deps(), throttle });
    expect(out.outcome).toBe('throttled');
    expect(received).toHaveLength(0);
    expect(await w.refresh(d._id)).toMatchObject({ status: 'pending', attemptCount: 0 });
  });

  it('skips deliveries whose endpoint was deleted', async () => {
    const w = await world();
    const d = await w.send();
    await w.agent.delete(`${w.base}/endpoints/${w.ep.id}`).expect(204);
    expect((await w.refresh(d._id)).status).toBe('dead');
    expect((await processDelivery(d.id, deps())).outcome).toBe('skipped');
    expect((await processDelivery('0'.repeat(24), deps())).outcome).toBe('skipped');
  });

  it('lets only one worker claim a delivery, and the sweeper recovers lost jobs', async () => {
    const w = await world();
    const d = await w.send();
    const [a, b] = await Promise.all([
      processDelivery(d.id, deps()),
      processDelivery(d.id, deps()),
    ]);
    expect([a.outcome, b.outcome].sort()).toEqual(['skipped', 'succeeded']);
    expect(received).toHaveLength(1);

    // a pending delivery whose queue job was lost is re-enqueued
    const lost = await w.send();
    await Delivery.updateOne(
      { _id: lost._id },
      { nextAttemptAt: new Date(Date.now() - 10 * 60_000) },
    );
    vi.mocked(enqueueDelivery).mockClear();
    const swept = vi.fn(async () => {});
    expect(await sweepStuckDeliveries(swept)).toBe(1);
    expect(swept).toHaveBeenCalledWith(lost.id, 1, 0);

    // a claim abandoned by a dead worker is taken over
    await Delivery.updateOne(
      { _id: lost._id },
      { status: 'delivering', claimedAt: new Date(Date.now() - 10 * 60_000) },
    );
    expect((await processDelivery(lost.id, deps())).outcome).toBe('succeeded');
  });
});

describe('memory throttle', () => {
  it('enforces the per-second rate and frees slots on release', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(1_700_000_000_100);
    const t = createMemoryThrottle();
    const a = await t.acquire('e', 2, 10);
    await t.acquire('e', 2, 10);
    const third = await t.acquire('e', 2, 10);
    expect(third.ok).toBe(false);
    expect(!third.ok && third.delayMs).toBeGreaterThan(0);
    vi.setSystemTime(1_700_000_001_100); // next second window
    expect((await t.acquire('e', 2, 10)).ok).toBe(true);
    if (a.ok) await a.release();
  });
});

describe('replay, logs and stats API', () => {
  async function seedDeliveries(w: Awaited<ReturnType<typeof world>>) {
    const one = await w.send('order.created');
    const two = await w.send('order.paid');
    reply = (p) => (p === '/hook' ? { status: 500 } : { status: 200 });
    await Project.updateOne({ _id: w.projectId }, { 'settings.maxAttempts': 1 });
    await processDelivery(one.id, deps()); // dead on /hook
    await processDelivery(two.id, deps()); // dead on /hook
    // created after the events, so it only has the hand-inserted delivery below
    const other = await createEndpoint(w.projectId, { url: `${baseUrl}/other` });
    const ok = await Delivery.insertMany([
      {
        projectId: w.projectId,
        eventId: one.eventId,
        endpointId: other.id,
        eventType: 'order.created',
        status: 'succeeded',
        expiresAt: new Date(Date.now() + 1e9),
      },
    ]);
    return { one, two, other, ok };
  }

  it('retries a single delivery with a fresh budget and rejects non-replayable ones', async () => {
    const w = await world({ settings: { maxAttempts: 1 } });
    const d = await w.send();
    reply = () => ({ status: 500 });
    expect((await processDelivery(d.id, deps())).outcome).toBe('dead');
    await w.agent.post(`${w.base}/deliveries/${d.id}/retry`).expect(202);
    expect(await w.refresh(d._id)).toMatchObject({
      status: 'pending',
      retryBaseAttempt: 1,
      attemptCount: 1,
    });
    expect(enqueueDelivery).toHaveBeenLastCalledWith(d.id, 2);
    reply = () => ({ status: 200 });
    expect((await processDelivery(d.id, deps())).outcome).toBe('succeeded');
    await w.agent.post(`${w.base}/deliveries/${d.id}/retry`).expect(409);
    const detail = (await w.agent.get(`${w.base}/deliveries/${d.id}`).expect(200)).body.delivery;
    expect(detail.attempts.map((a: { attempt: number }) => a.attempt)).toEqual([1, 2]);
    expect(detail.attempts[0]).toMatchObject({ success: false, responseStatus: 500 });
    expect(detail.attempts[1]).toMatchObject({ success: true });
  });

  it('bulk-replays only failed/dead deliveries matching the filter', async () => {
    const w = await world();
    const s = await seedDeliveries(w);
    const r1 = await w.agent
      .post(`${w.base}/deliveries/replay`)
      .send({ filter: { eventType: 'order.paid' } })
      .expect(202);
    expect(r1.body.replayed).toBe(1);
    expect((await w.refresh(s.one._id)).status).toBe('dead');
    expect((await w.refresh(s.two._id)).status).toBe('pending');
    const r2 = await w.agent.post(`${w.base}/deliveries/replay`).send({}).expect(202);
    expect(r2.body.replayed).toBe(1); // the remaining dead one; succeeded + pending untouched
    await w.agent
      .post(`${w.base}/deliveries/replay`)
      .send({ filter: { status: 'succeeded' } })
      .expect(400);
  });

  it('resends an event to one endpoint as a new delivery', async () => {
    const w = await world();
    const d = await w.send();
    const res = await w.agent
      .post(`${w.base}/events/${d.eventId}/resend`)
      .send({ endpointId: w.ep.id })
      .expect(202);
    expect(res.body.delivery.id).not.toBe(d.id);
    expect(await Delivery.countDocuments({ eventId: d.eventId })).toBe(2);
    await Endpoint.updateOne({ _id: w.ep.id }, { enabled: false });
    await w.agent
      .post(`${w.base}/events/${d.eventId}/resend`)
      .send({ endpointId: w.ep.id })
      .expect(409);
  });

  it('filters deliveries and walks cursor pages without gaps or duplicates', async () => {
    const w = await world();
    const s = await seedDeliveries(w);
    const list = async (q: string) =>
      (await w.agent.get(`${w.base}/deliveries?${q}`).expect(200)).body as {
        deliveries: { id: string; status: string; endpointUrl: string }[];
        nextCursor: string | null;
      };

    expect((await list('status=dead')).deliveries).toHaveLength(2);
    expect((await list(`endpointId=${s.other.id}`)).deliveries).toHaveLength(1);
    expect((await list('eventType=order.paid')).deliveries).toHaveLength(1);
    expect((await list(`eventId=${s.one.eventId}`)).deliveries).toHaveLength(2);
    const future = new Date(Date.now() + 3_600_000).toISOString();
    expect((await list(`from=${encodeURIComponent(future)}`)).deliveries).toHaveLength(0);
    expect((await list('status=dead')).deliveries[0]!.endpointUrl).toBe(`${baseUrl}/hook`);

    // many rows sharing one createdAt: the _id tiebreak must keep paging exact
    const same = new Date();
    await Delivery.insertMany(
      Array.from({ length: 7 }, () => ({
        projectId: w.projectId,
        eventId: s.one.eventId,
        endpointId: s.other.id,
        eventType: 'bulk',
        status: 'succeeded',
        createdAt: same,
        expiresAt: new Date(Date.now() + 1e9),
      })),
    );
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page = await list(`limit=3&eventType=bulk${cursor ? `&cursor=${cursor}` : ''}`);
      seen.push(...page.deliveries.map((d) => d.id));
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen).toHaveLength(7);
    expect(new Set(seen).size).toBe(7);

    await w.agent.get(`${w.base}/deliveries?cursor=garbage`).expect(400);
    await w.agent.get(`${w.base}/deliveries?limit=1000`).expect(400);
  });

  it('lists events with delivery summaries, searches by id or idempotency key, and shows detail', async () => {
    const w = await world();
    const r = await ingestEvent(w.projectId, {
      eventType: 'a.b',
      payload: { hi: 1 },
      idempotencyKey: 'key-1',
    });
    await w.send('c.d');
    const events = (await w.agent.get(`${w.base}/events`).expect(200)).body.events;
    expect(events).toHaveLength(2);
    expect(events.find((e: { id: string }) => e.id === r.id).deliveries).toMatchObject({
      total: 1,
    });
    expect((await w.agent.get(`${w.base}/events?q=${r.id}`)).body.events).toHaveLength(1);
    expect((await w.agent.get(`${w.base}/events?q=key-1`)).body.events[0].id).toBe(r.id);
    expect((await w.agent.get(`${w.base}/events?eventType=c.d`)).body.events).toHaveLength(1);
    const detail = (await w.agent.get(`${w.base}/events/${r.id}`).expect(200)).body.event;
    expect(detail.payload).toEqual({ hi: 1 });
    expect(detail.deliveries[0].endpointUrl).toBe(`${baseUrl}/hook`);
    expect(await Event.countDocuments()).toBe(2);
  });

  it('computes dashboard and endpoint stats from aggregation pipelines', async () => {
    const w = await world({ settings: { maxAttempts: 1 } });
    for (let i = 0; i < 3; i++) await processDelivery((await w.send()).id, deps());
    reply = () => ({ status: 500 });
    await processDelivery((await w.send()).id, deps());

    const s = (await w.agent.get(`${w.base}/stats?range=24h`).expect(200)).body;
    expect(s).toMatchObject({ events: 4, deliveries: 4, byStatus: { succeeded: 3, dead: 1 } });
    expect(s.successRate).toBeCloseTo(0.75);
    expect(typeof s.latencyP50).toBe('number');
    expect(typeof s.latencyP95).toBe('number');
    expect(s.series.length).toBeGreaterThanOrEqual(24);
    const totals = s.series.reduce(
      (a: { ok: number; bad: number }, b: { succeeded: number; failed: number }) => ({
        ok: a.ok + b.succeeded,
        bad: a.bad + b.failed,
      }),
      { ok: 0, bad: 0 },
    );
    expect(totals).toEqual({ ok: 3, bad: 1 });
    expect(s.needsAttention.deadDeliveries).toHaveLength(1);
    expect(
      (await w.agent.get(`${w.base}/stats?range=30d`).expect(200)).body.series.length,
    ).toBeGreaterThanOrEqual(30);
    await w.agent.get(`${w.base}/stats?range=1y`).expect(400);

    const es = (await w.agent.get(`${w.base}/endpoints/${w.ep.id}/stats`).expect(200)).body;
    expect(es).toMatchObject({ attempts: 4, enabled: true });
    expect(es.successRate).toBeCloseTo(0.75);
    expect(es.recentAttempts).toHaveLength(4);
    expect(typeof es.avgLatencyMs).toBe('number');
  });

  it('does not expose logs of other users (no IDOR)', async () => {
    const w = await world();
    const d = await w.send();
    const eve = newAgent();
    await eve
      .post('/api/auth/signup')
      .send({ ...credentials, email: 'eve@example.com' })
      .expect(201);
    const eveProject = (await eve.post('/api/projects').send({ name: 'E' })).body.project.id;
    // right project id, wrong owner
    await eve.get(`${w.base}/deliveries/${d.id}`).expect(404);
    // own project, someone else's delivery id
    await eve.get(`/api/projects/${eveProject}/deliveries/${d.id}`).expect(404);
    await eve.post(`/api/projects/${eveProject}/deliveries/${d.id}/retry`).expect(404);
    await eve.get(`/api/projects/${eveProject}/events/${d.eventId}`).expect(404);
    expect((await eve.get(`/api/projects/${eveProject}/deliveries`)).body.deliveries).toHaveLength(
      0,
    );
  });
});
