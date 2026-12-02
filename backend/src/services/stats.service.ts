import { Types } from 'mongoose';
import { Endpoint } from '../models/endpoint.js';
import { Delivery, DeliveryAttempt, Event } from '../models/event.js';
import { getEndpoint } from './endpoint.service.js';

const HOUR = 3_600_000;
const RANGES = {
  '24h': { ms: 24 * HOUR, unit: 'hour', binSize: 1, bucketMs: HOUR },
  '7d': { ms: 7 * 24 * HOUR, unit: 'hour', binSize: 6, bucketMs: 6 * HOUR },
  '30d': { ms: 30 * 24 * HOUR, unit: 'day', binSize: 1, bucketMs: 24 * HOUR },
} as const;
export type Range = keyof typeof RANGES;

const round = (n: number | null | undefined) => (n == null ? null : Math.round(n));

export async function projectStats(projectId: string, range: Range) {
  const cfg = RANGES[range];
  const pid = new Types.ObjectId(projectId);
  const from = new Date(Date.now() - cfg.ms);
  const inRange = { projectId: pid, createdAt: { $gte: from } };

  const [events, byStatus, latency, buckets, failingEndpoints, dead, disabled] = await Promise.all([
    Event.countDocuments(inRange),
    Delivery.aggregate<{ _id: string; n: number }>([
      { $match: inRange },
      { $group: { _id: '$status', n: { $sum: 1 } } },
    ]),
    DeliveryAttempt.aggregate<{ p: (number | null)[] }>([
      { $match: { ...inRange, durationMs: { $type: 'number' } } },
      {
        $group: {
          _id: null,
          p: { $percentile: { input: '$durationMs', p: [0.5, 0.95], method: 'approximate' } },
        },
      },
    ]),
    DeliveryAttempt.aggregate<{ _id: Date; ok: number; fail: number; p: (number | null)[] }>([
      { $match: inRange },
      {
        $group: {
          _id: {
            $dateTrunc: {
              date: '$createdAt',
              unit: cfg.unit,
              binSize: cfg.binSize,
              timezone: 'UTC',
            },
          },
          ok: { $sum: { $cond: ['$success', 1, 0] } },
          fail: { $sum: { $cond: ['$success', 0, 1] } },
          p: { $percentile: { input: '$durationMs', p: [0.5, 0.95], method: 'approximate' } },
        },
      },
    ]),
    Endpoint.countDocuments({
      projectId: pid,
      $or: [
        { consecutiveFailures: { $gte: 3 } },
        { enabled: false, disabledReason: { $exists: true } },
      ],
    }),
    Delivery.find({ projectId: pid, status: 'dead' }).sort({ updatedAt: -1 }).limit(10).lean(),
    Endpoint.find({ projectId: pid, enabled: false, disabledReason: { $exists: true } })
      .sort({ disabledAt: -1 })
      .limit(10)
      .lean(),
  ]);

  const count = (s: string) => byStatus.find((b) => b._id === s)?.n ?? 0;
  const settled = count('succeeded') + count('dead') + count('failed');
  const byBucket = new Map(buckets.map((b) => [b._id.getTime(), b]));
  const series = [];
  for (
    let t = Math.floor(from.getTime() / cfg.bucketMs) * cfg.bucketMs;
    t <= Date.now();
    t += cfg.bucketMs
  ) {
    const b = byBucket.get(t);
    series.push({
      time: new Date(t).toISOString(),
      succeeded: b?.ok ?? 0,
      failed: b?.fail ?? 0,
      p50: round(b?.p[0]),
      p95: round(b?.p[1]),
    });
  }

  return {
    range,
    events,
    deliveries: byStatus.reduce((a, b) => a + b.n, 0),
    byStatus: Object.fromEntries(byStatus.map((b) => [b._id, b.n])),
    successRate: settled ? count('succeeded') / settled : null,
    latencyP50: round(latency[0]?.p[0]),
    latencyP95: round(latency[0]?.p[1]),
    failingEndpoints,
    series,
    needsAttention: {
      deadDeliveries: dead.map((d) => ({
        id: d._id.toString(),
        endpointId: d.endpointId.toString(),
        eventType: d.eventType,
        lastError: d.lastError ?? null,
        attemptCount: d.attemptCount,
        updatedAt: d.updatedAt.toISOString(),
      })),
      disabledEndpoints: disabled.map((e) => ({
        id: e._id.toString(),
        url: e.url,
        reason: e.disabledReason ?? null,
        disabledAt: e.disabledAt?.toISOString() ?? null,
      })),
    },
  };
}

/** Health card for one endpoint over the last 24h, plus its most recent attempts. */
export async function endpointStats(projectId: string, endpointId: string) {
  const endpoint = await getEndpoint(projectId, endpointId);
  const since = new Date(Date.now() - 24 * HOUR);
  const match = { endpointId: endpoint._id, createdAt: { $gte: since } };
  const [agg, recent] = await Promise.all([
    DeliveryAttempt.aggregate<{
      total: number;
      ok: number;
      avg: number | null;
      p95: (number | null)[];
    }>([
      { $match: match },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          ok: { $sum: { $cond: ['$success', 1, 0] } },
          avg: { $avg: '$durationMs' },
          p95: { $percentile: { input: '$durationMs', p: [0.95], method: 'approximate' } },
        },
      },
    ]),
    DeliveryAttempt.find({ endpointId: endpoint._id }).sort({ createdAt: -1 }).limit(10).lean(),
  ]);
  const a = agg[0];
  return {
    windowHours: 24,
    attempts: a?.total ?? 0,
    successRate: a?.total ? a.ok / a.total : null,
    avgLatencyMs: round(a?.avg),
    p95LatencyMs: round(a?.p95[0]),
    consecutiveFailures: endpoint.consecutiveFailures,
    enabled: endpoint.enabled,
    disabledReason: endpoint.disabledReason ?? null,
    recentAttempts: recent.map((r) => ({
      id: r._id.toString(),
      deliveryId: r.deliveryId.toString(),
      attempt: r.attempt,
      success: r.success,
      responseStatus: r.responseStatus ?? null,
      durationMs: r.durationMs ?? null,
      errorType: r.error?.type ?? null,
      createdAt: r.createdAt.toISOString(),
    })),
  };
}
