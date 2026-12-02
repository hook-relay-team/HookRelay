import { Types } from 'mongoose';
import argon2 from 'argon2';
import { encrypt } from '../lib/crypto.js';
import { generateSecret, sign } from '../lib/signing.js';
import { Endpoint } from '../models/endpoint.js';
import { EventType } from '../models/event-type.js';
import { Delivery, DeliveryAttempt, Event } from '../models/event.js';
import { Project } from '../models/project.js';
import { AuthToken, RefreshToken, User } from '../models/user.js';
import { createApiKey } from '../services/api-key.service.js';
import { purgeProject } from '../services/project.service.js';

export const DEMO_EMAIL = 'demo@hookrelay.dev';
export const DEMO_PASSWORD = 'demo-password-123';
const DAY = 86_400_000;
// Where the demo endpoints point: `localhost` locally, `http://mock-receiver:4100` in Docker.
const RECEIVER = (process.env.MOCK_RECEIVER_URL ?? 'http://localhost:4100').replace(/\/$/, '');
const RETRY_DELAYS = [5_000, 300_000, 1_800_000, 7_200_000, 18_000_000, 36_000_000, 36_000_000];

/** Small deterministic PRNG so the demo data looks the same on every seed. */
function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let oidCounter = 0;
/** Unique, time-ordered ObjectId whose embedded timestamp is `ms` (so sorting by _id matches createdAt). */
const oid = (ms: number) =>
  new Types.ObjectId(
    Math.floor(ms / 1000)
      .toString(16)
      .padStart(8, '0') + (++oidCounter).toString(16).padStart(16, '0'),
  );

const CATALOG = [
  {
    name: 'invoice.paid',
    weight: 5,
    description: 'An invoice was paid in full',
    example: { invoiceId: 'inv_1042', amount: 4900, currency: 'usd', customer: 'cus_88' },
  },
  {
    name: 'invoice.payment_failed',
    weight: 1,
    description: 'A charge attempt was declined',
    example: { invoiceId: 'inv_1043', amount: 4900, reason: 'card_declined' },
  },
  {
    name: 'customer.created',
    weight: 3,
    description: 'A new customer signed up',
    example: { customerId: 'cus_91', email: 'jane@example.com', plan: 'pro' },
  },
  {
    name: 'subscription.canceled',
    weight: 1,
    description: 'A subscription was canceled',
    example: { subscriptionId: 'sub_17', customerId: 'cus_61', reason: 'too_expensive' },
  },
  {
    name: 'order.shipped',
    weight: 3,
    description: 'An order left the warehouse',
    example: { orderId: 'ord_5521', carrier: 'dhl', tracking: '1Z999AA10123456784' },
  },
] as const;

type Kind = 'healthy' | 'busy' | 'flaky' | 'dying';
interface EpPlan {
  kind: Kind;
  url: string;
  description: string;
  eventTypes: string[];
  latency: [number, number];
}
const ENDPOINTS: EpPlan[] = [
  {
    kind: 'healthy',
    url: `${RECEIVER}/billing`,
    description: 'Billing service',
    eventTypes: ['invoice.paid', 'invoice.payment_failed'],
    latency: [40, 180],
  },
  {
    kind: 'busy',
    url: `${RECEIVER}/analytics`,
    description: 'Analytics firehose (all events)',
    eventTypes: [],
    latency: [150, 650],
  },
  {
    kind: 'flaky',
    url: `${RECEIVER}/crm?failRate=0.3`,
    description: 'CRM sync (flaky)',
    eventTypes: ['customer.created', 'subscription.canceled'],
    latency: [80, 420],
  },
  {
    kind: 'dying',
    url: 'https://hooks.example.invalid/zapier-legacy',
    description: 'Legacy Zapier hook',
    eventTypes: ['order.shipped'],
    latency: [30, 60],
  },
];

interface Plan {
  attempts: { ok: boolean; status?: number; error?: { type: string; message: string } }[];
  final: 'succeeded' | 'dead' | 'retrying';
}

function planDelivery(kind: Kind, ageMs: number, rand: () => number, maxAttempts = 8): Plan {
  const fail = (): Plan['attempts'][number] => {
    const r = rand();
    if (kind === 'dying')
      return {
        ok: false,
        error: { type: 'dns', message: 'getaddrinfo ENOTFOUND hooks.example.invalid' },
      };
    if (r < 0.2) return { ok: false, error: { type: 'timeout', message: 'Request timed out' } };
    if (r < 0.3) return { ok: false, status: 503 };
    return { ok: false, status: 500 };
  };
  const ok = { ok: true, status: 200 };
  if (kind === 'dying' && ageMs < 4 * DAY) {
    return { attempts: Array.from({ length: maxAttempts }, fail), final: 'dead' };
  }
  // The flaky receiver is still mid-retry for anything that just arrived.
  if (kind === 'flaky' && ageMs < 20 * 60_000) return { attempts: [fail()], final: 'retrying' };
  const r = rand();
  const p = {
    healthy: [0.985, 0.998],
    busy: [0.96, 0.99],
    flaky: [0.68, 0.92],
    dying: [0.97, 0.995],
  }[kind] as [number, number];
  if (r < p[0]) return { attempts: [ok], final: 'succeeded' };
  if (r < p[1]) {
    const retries = 1 + Math.floor(rand() * 2);
    return { attempts: [...Array.from({ length: retries }, fail), ok], final: 'succeeded' };
  }
  // out of retries (or, for very recent ones, still working through the schedule)
  if (ageMs < 20 * 60_000) return { attempts: [fail(), fail()], final: 'retrying' };
  return { attempts: Array.from({ length: maxAttempts }, fail), final: 'dead' };
}

/** Removes any previous demo data, then creates the demo user, project, endpoints and history. */
export async function seedDemo(opts: { days?: number; log?: (s: string) => void } = {}) {
  const days = opts.days ?? 14;
  const log = opts.log ?? (() => undefined);
  const rand = rng(42);
  const pick = (a: [number, number]) => Math.round(a[0] + rand() * (a[1] - a[0]));

  const old = await User.findOne({ email: DEMO_EMAIL });
  if (old) {
    for (const p of await Project.find({ ownerId: old._id }, '_id').lean())
      await purgeProject(p._id);
    await Promise.all([
      RefreshToken.deleteMany({ userId: old._id }),
      AuthToken.deleteMany({ userId: old._id }),
      User.deleteOne({ _id: old._id }),
    ]);
  }

  const user = await User.create({
    email: DEMO_EMAIL,
    name: 'Demo User',
    emailVerified: true,
    passwordHash: await argon2.hash(DEMO_PASSWORD),
  });
  const project = await Project.create({ name: 'Acme Payments', ownerId: user._id });
  const retentionMs = project.settings.retentionDays * DAY;
  const apiKey = await createApiKey(project.id as string, 'Demo key');
  await EventType.insertMany(
    CATALOG.map((c) => ({
      projectId: project._id,
      name: c.name,
      description: c.description,
      examplePayload: c.example,
    })),
  );

  const now = Date.now();
  const secrets: Record<string, string> = {};
  const endpoints = await Promise.all(
    ENDPOINTS.map(async (e) => {
      const secret = generateSecret();
      const disabled = e.kind === 'dying';
      const doc = await Endpoint.create({
        projectId: project._id,
        url: e.url,
        description: e.description,
        eventTypes: e.eventTypes,
        secret: encrypt(secret),
        enabled: !disabled,
        consecutiveFailures: disabled ? 20 : e.kind === 'flaky' ? 2 : 0,
        ...(disabled && {
          disabledAt: new Date(now - 3 * DAY),
          disabledReason: 'Auto-disabled after 20 consecutive failures within 24h',
        }),
      });
      secrets[e.url] = secret;
      return { doc, plan: e, secret };
    }),
  );

  const events: object[] = [];
  const deliveries: object[] = [];
  const attempts: object[] = [];
  const totalWeight = CATALOG.reduce((a, c) => a + c.weight, 0);

  for (let d = days - 1; d >= 0; d--) {
    const perDay = Math.round(35 + rand() * 25);
    for (let i = 0; i < perDay; i++) {
      // skew towards working hours
      const hour = Math.min(23, Math.max(0, Math.round(13 + (rand() + rand() + rand() - 1.5) * 8)));
      let createdAt = now - d * DAY - (24 - hour) * 3_600_000 + Math.floor(rand() * 3_600_000);
      if (createdAt > now - 60_000) createdAt = now - Math.floor(rand() * 3_600_000);
      // a few events from the last minutes, so the dashboard has in-flight work to show
      const recent = d === 0 && i < 6;
      if (recent) createdAt = now - (150_000 + i * 120_000);
      let w = rand() * totalWeight;
      const type =
        recent && i < 3 ? CATALOG[2] : (CATALOG.find((c) => (w -= c.weight) < 0) ?? CATALOG[0]);
      const eventId = oid(createdAt);
      const created = new Date(createdAt);
      const payload = {
        ...type.example,
        id: `${type.name.split('.')[0]}_${1000 + events.length}`,
        ...(type.name === 'invoice.paid' && { amount: Math.round(900 + rand() * 20_000) }),
      };
      events.push({
        _id: eventId,
        projectId: project._id,
        eventType: type.name,
        payload,
        createdAt: created,
        updatedAt: created,
        expiresAt: new Date(createdAt + retentionMs),
      });
      const body = JSON.stringify({
        id: eventId.toString(),
        type: type.name,
        timestamp: created.toISOString(),
        data: payload,
      });

      for (const ep of endpoints) {
        if (ep.plan.eventTypes.length && !ep.plan.eventTypes.includes(type.name)) continue;
        if (ep.plan.kind === 'dying' && createdAt > now - 3 * DAY) continue; // disabled: no new fan-out
        const age = now - createdAt;
        const plan = planDelivery(ep.plan.kind, age, rand);
        const deliveryId = oid(createdAt);
        let t = createdAt;
        let lastStatus: number | undefined;
        let lastError: string | undefined;
        let lastDuration = 0;
        plan.attempts.forEach((a, idx) => {
          if (idx > 0)
            t +=
              (RETRY_DELAYS[Math.min(idx - 1, RETRY_DELAYS.length - 1)] ?? 0) *
              (0.9 + rand() * 0.2);
          if (t > now) return; // an attempt that hasn't happened yet
          const duration =
            a.error?.type === 'timeout' ? 15_000 : a.error ? pick([5, 40]) : pick(ep.plan.latency);
          const ts = Math.floor(t / 1000);
          const msgId = `msg_${deliveryId.toString()}`;
          lastStatus = a.status;
          lastError = a.error?.message ?? (a.ok ? undefined : `HTTP ${a.status}`);
          lastDuration = duration;
          attempts.push({
            projectId: project._id,
            deliveryId,
            endpointId: ep.doc._id,
            attempt: idx + 1,
            success: a.ok,
            requestHeaders: {
              'content-type': 'application/json',
              'user-agent': 'HookRelay/1.0',
              'webhook-id': msgId,
              'webhook-timestamp': String(ts),
              'webhook-signature': sign(ep.secret, msgId, ts, body),
            },
            requestBody: body,
            ...(a.status && {
              responseStatus: a.status,
              responseHeaders: { 'content-type': 'application/json' },
              responseBody: a.ok
                ? '{"ok":true}'
                : a.status === 503
                  ? 'Service Unavailable'
                  : 'Internal Server Error',
            }),
            durationMs: duration,
            ...(a.error && { error: a.error }),
            createdAt: new Date(t),
            expiresAt: new Date(createdAt + retentionMs),
          });
        });
        const made = attempts.filter(
          (x) => (x as { deliveryId: Types.ObjectId }).deliveryId === deliveryId,
        ).length;
        const settledAt = new Date(Math.min(t, now));
        deliveries.push({
          _id: deliveryId,
          projectId: project._id,
          eventId,
          endpointId: ep.doc._id,
          eventType: type.name,
          status: plan.final,
          attemptCount: made,
          lastResponseStatus: lastStatus,
          lastError,
          lastDurationMs: lastDuration,
          ...(plan.final === 'retrying'
            ? { nextAttemptAt: new Date(now + 5 * 60_000) }
            : { completedAt: settledAt }),
          createdAt: created,
          updatedAt: settledAt,
          expiresAt: new Date(createdAt + retentionMs),
        });
      }
    }
  }

  // timestamps:false keeps the back-dated createdAt/updatedAt exactly as generated above
  await Event.insertMany(events, { timestamps: false });
  await Delivery.insertMany(deliveries, { timestamps: false });
  await DeliveryAttempt.insertMany(attempts, { timestamps: false });
  log(
    `Seeded ${events.length} events, ${deliveries.length} deliveries, ${attempts.length} attempts`,
  );

  return {
    email: DEMO_EMAIL,
    password: DEMO_PASSWORD,
    projectId: project.id as string,
    apiKey: apiKey.key,
    secrets,
    counts: { events: events.length, deliveries: deliveries.length, attempts: attempts.length },
  };
}
