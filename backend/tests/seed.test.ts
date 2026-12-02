import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Endpoint } from '../src/models/endpoint.js';
import { Delivery, DeliveryAttempt, Event } from '../src/models/event.js';
import { Project } from '../src/models/project.js';
import { User } from '../src/models/user.js';
import { seedDemo } from '../src/scripts/seed-demo.js';
import { clearDb, newAgent, startDb, stopDb } from './helpers.js';

beforeAll(async () => {
  await startDb();
  await clearDb();
});
afterAll(stopDb);

describe('seed', () => {
  it('creates a lively, internally consistent demo and can be re-run', async () => {
    const first = await seedDemo();
    const r = await seedDemo(); // idempotent: replaces the previous demo
    expect(await User.countDocuments({ email: r.email })).toBe(1);
    expect(await Project.countDocuments()).toBe(1);
    expect(first.projectId).not.toBe(r.projectId);
    expect(await Event.countDocuments()).toBe(r.counts.events);
    expect(r.counts.events).toBeGreaterThan(300);

    // history is back-dated across about two weeks, not stamped "now"
    const days = new Set(
      (await Event.find({}, 'createdAt').lean()).map((e) => e.createdAt.toISOString().slice(0, 10)),
    );
    expect(days.size).toBeGreaterThanOrEqual(13);

    // a believable mix of outcomes, including ones the dashboard flags
    const by = Object.fromEntries(
      (await Delivery.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }])).map((x) => [
        x._id,
        x.n,
      ]),
    );
    expect(by.succeeded).toBeGreaterThan(r.counts.deliveries * 0.8);
    expect(by.dead).toBeGreaterThan(0);
    expect(by.retrying).toBeGreaterThan(0);
    const off = await Endpoint.findOne({ enabled: false });
    expect(off?.disabledReason).toMatch(/Auto-disabled/);

    // attempts line up with deliveries, and retention expiry follows createdAt
    for (const d of await Delivery.find({ status: { $in: ['succeeded', 'dead'] } })
      .limit(60)
      .lean()) {
      expect(await DeliveryAttempt.countDocuments({ deliveryId: d._id })).toBe(d.attemptCount);
      expect(d.expiresAt.getTime() - d.createdAt.getTime()).toBe(30 * 86_400_000);
    }
    expect(await DeliveryAttempt.countDocuments({ success: true })).toBeGreaterThan(0);
  });

  it('produces data the dashboard can use, and the demo login works', async () => {
    const r = await seedDemo();
    const agent = newAgent();
    await agent.post('/api/auth/login').send({ email: r.email, password: r.password }).expect(200);
    const s = (await agent.get(`/api/projects/${r.projectId}/stats?range=7d`).expect(200)).body;
    expect(s.events).toBeGreaterThan(100);
    expect(s.successRate).toBeGreaterThan(0.8);
    expect(s.latencyP95).toBeGreaterThan(s.latencyP50);
    expect(s.failingEndpoints).toBeGreaterThan(0);
    expect(s.needsAttention.disabledEndpoints).toHaveLength(1);
  });
});
