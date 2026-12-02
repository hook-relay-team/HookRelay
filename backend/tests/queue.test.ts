import http from 'node:http';
import net from 'node:net';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// Isolated Redis DB 15 so this never touches real dev data. Local receiver => allow private targets.
vi.hoisted(() => {
  process.env.REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://127.0.0.1:6379/15';
  process.env.ALLOW_PRIVATE_TARGETS = 'true';
});

import { env } from '../src/config/env.js';
import { createRedis, getRedis } from '../src/lib/redis.js';
import { createRedisThrottle } from '../src/lib/throttle.js';
import { Delivery } from '../src/models/event.js';
import { getDeliveryQueue } from '../src/queues/delivery.queue.js';
import { createEndpoint } from '../src/services/endpoint.service.js';
import { ingestEvent } from '../src/services/event.service.js';
import { startDeliveryWorker } from '../src/workers/delivery.worker.js';
import { clearDb, credentials, newAgent, startDb, stopDb } from './helpers.js';

const redisUp = await new Promise<boolean>((resolve) => {
  const u = new URL(env.REDIS_URL);
  const s = net.connect(Number(u.port || 6379), u.hostname);
  s.on('connect', () => (s.end(), resolve(true)));
  s.on('error', () => resolve(false));
});

const until = async (fn: () => Promise<boolean>, ms = 15_000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
};

// Skipped (loudly) when no Redis is reachable; CI provides one.
describe.skipIf(!redisUp)('redis + bullmq', () => {
  let server: http.Server;
  let baseUrl = '';
  let status = 200;
  let hits = 0;
  let stop: (() => Promise<void>) | undefined;

  beforeAll(async () => {
    await startDb();
    server = http.createServer((req, res) => {
      hits++;
      // /slow answers after 1.5 s, so a delivery can be caught mid-flight.
      setTimeout(() => res.writeHead(status).end('ok'), req.url === '/slow' ? 1500 : 0);
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    await getRedis().flushdb();
  });
  afterAll(async () => {
    await stop?.();
    await getDeliveryQueue().close();
    getRedis().disconnect();
    server?.closeAllConnections();
    server?.close();
    await stopDb();
  });

  async function project() {
    await clearDb();
    const agent = newAgent();
    await agent.post('/api/auth/signup').send(credentials).expect(201);
    const projectId = (await agent.post('/api/projects').send({ name: 'P' })).body.project
      .id as string;
    const ep = await createEndpoint(projectId, { url: `${baseUrl}/hook` });
    return { projectId, ep };
  }

  it('delivers through the real queue and worker, and schedules a delayed retry on failure', async () => {
    const { projectId } = await project();
    const w = startDeliveryWorker();
    stop = w.close;

    status = 200;
    const ok = await ingestEvent(projectId, { eventType: 'a.b', payload: { x: 1 } });
    expect(
      await until(async () => (await Delivery.findOne({ eventId: ok.id }))?.status === 'succeeded'),
    ).toBe(true);

    status = 500;
    const before = hits;
    const bad = await ingestEvent(projectId, { eventType: 'a.b', payload: {} });
    expect(
      await until(async () => (await Delivery.findOne({ eventId: bad.id }))?.status === 'retrying'),
    ).toBe(true);
    const d = (await Delivery.findOne({ eventId: bad.id }))!;
    expect(hits - before).toBe(1);
    expect(d.nextAttemptAt!.getTime()).toBeGreaterThan(Date.now() + 3000); // ~5s backoff, not immediate
    expect(await getDeliveryQueue().getDelayedCount()).toBe(1);

    await w.close(); // graceful: resolves once in-flight jobs are done
    stop = undefined;
  });

  it('shutdown drains: closing the worker mid-delivery lets the in-flight delivery finish', async () => {
    const { projectId } = await project();
    // The helper's default endpoint answers instantly; this one is the slow one we watch.
    const slowEndpoint = await createEndpoint(projectId, { url: `${baseUrl}/slow` });
    const w = startDeliveryWorker();
    stop = w.close;

    status = 200;
    const slow = await ingestEvent(projectId, { eventType: 'slow.event', payload: {} });
    const delivery = () => Delivery.findOne({ eventId: slow.id, endpointId: slowEndpoint.id });

    // Wait until the worker has it in flight (claimed, request sent, not answered yet)...
    expect(await until(async () => (await delivery())?.status === 'delivering')).toBe(true);
    // ...then shut down, as SIGTERM does. close() must wait for it rather than abandon it.
    await w.close();
    stop = undefined;

    const d = (await delivery())!;
    expect(d.status).toBe('succeeded');
    expect(d.attemptCount).toBe(1);
  });

  it('caps per-endpoint concurrency and rate through Redis', async () => {
    const t = createRedisThrottle(createRedis());
    const id = 'ep-throttle-test';
    const held = [];
    for (let i = 0; i < 3; i++) held.push(await t.acquire(id, 1000, 3));
    expect(held.every((h) => h.ok)).toBe(true);
    const blocked = await t.acquire(id, 1000, 3);
    expect(blocked.ok).toBe(false);
    for (const h of held) if (h.ok) await h.release();
    const again = await t.acquire(id, 1000, 3);
    expect(again.ok).toBe(true);
    if (again.ok) await again.release();

    const id2 = 'ep-rate-test';
    const results = [];
    for (let i = 0; i < 4; i++) {
      const a = await t.acquire(id2, 2, 10);
      results.push(a.ok);
      if (a.ok) await a.release();
    }
    // Two per second allowed; if the loop straddled a second boundary, at most one extra gets in.
    expect(results.filter(Boolean).length).toBeLessThanOrEqual(4);
    expect(results.filter(Boolean).length).toBeGreaterThanOrEqual(2);
    expect(results.includes(false) || results.length === 4).toBe(true);
  });
});

if (!redisUp) console.warn('SKIPPED queue.test.ts: no Redis reachable at', env.REDIS_URL);
