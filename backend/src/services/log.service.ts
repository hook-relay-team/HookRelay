import { Types } from 'mongoose';
import { conflict, notFound } from '../lib/errors.js';
import { paginate } from '../lib/pagination.js';
import { Endpoint } from '../models/endpoint.js';
import { Delivery, DeliveryAttempt, Event } from '../models/event.js';
import { enqueueDelivery } from '../queues/delivery.queue.js';
import { createDeliveries } from './event.service.js';
import { getOwnedProjectById } from './project.service.js';

type DeliveryDoc = InstanceType<typeof Delivery>;
const iso = (d?: Date | null) => d?.toISOString() ?? null;
const plain = (m: unknown): Record<string, string> =>
  m instanceof Map ? Object.fromEntries(m) : ((m as Record<string, string> | undefined) ?? {});

const serializeDelivery = (d: DeliveryDoc, endpointUrl?: string) => ({
  id: d.id as string,
  eventId: d.eventId.toString(),
  endpointId: d.endpointId.toString(),
  endpointUrl: endpointUrl ?? null,
  eventType: d.eventType,
  status: d.status,
  attemptCount: d.attemptCount,
  nextAttemptAt: iso(d.nextAttemptAt),
  lastResponseStatus: d.lastResponseStatus ?? null,
  lastError: d.lastError ?? null,
  lastDurationMs: d.lastDurationMs ?? null,
  completedAt: iso(d.completedAt),
  createdAt: d.createdAt.toISOString(),
});

const serializeEvent = (e: InstanceType<typeof Event>, withPayload: boolean) => ({
  id: e.id as string,
  eventType: e.eventType,
  idempotencyKey: e.idempotencyKey ?? null,
  createdAt: e.createdAt.toISOString(),
  ...(withPayload ? { payload: e.payload as Record<string, unknown> } : {}),
});

const endpointUrls = async (ids: Types.ObjectId[]) =>
  new Map(
    (await Endpoint.find({ _id: { $in: ids } }, 'url').lean()).map((e) => [
      e._id.toString(),
      e.url,
    ]),
  );

function dateRange(from?: Date, to?: Date) {
  return from || to ? { createdAt: { ...(from && { $gte: from }), ...(to && { $lte: to }) } } : {};
}

// ---------- events
export async function listEvents(
  projectId: string,
  q: { cursor?: string; limit: number; from?: Date; to?: Date; eventType?: string; q?: string },
) {
  const filter: Record<string, unknown> = {
    projectId,
    ...dateRange(q.from, q.to),
    ...(q.eventType && { eventType: q.eventType }),
  };
  if (q.q) {
    // Search box accepts an event ID or an idempotency key.
    Object.assign(
      filter,
      Types.ObjectId.isValid(q.q) && q.q.length === 24 ? { _id: q.q } : { idempotencyKey: q.q },
    );
  }
  const { rows, nextCursor } = await paginate(
    (f, n) => Event.find(f).sort({ createdAt: -1, _id: -1 }).limit(n),
    filter,
    q,
  );
  const counts = await Delivery.aggregate<{ _id: { e: Types.ObjectId; s: string }; n: number }>([
    {
      $match: {
        projectId: new Types.ObjectId(projectId),
        eventId: { $in: rows.map((r) => r._id) },
      },
    },
    { $group: { _id: { e: '$eventId', s: '$status' }, n: { $sum: 1 } } },
  ]);
  return {
    events: rows.map((e) => {
      const byStatus: Record<string, number> = {};
      for (const c of counts) if (c._id.e.equals(e._id)) byStatus[c._id.s] = c.n;
      return {
        ...serializeEvent(e, false),
        deliveries: { total: Object.values(byStatus).reduce((a, b) => a + b, 0), byStatus },
      };
    }),
    nextCursor,
  };
}

export async function getEvent(projectId: string, eventId: string) {
  const event = await Event.findOne({ _id: eventId, projectId });
  if (!event) throw notFound('Event');
  const deliveries = await Delivery.find({ eventId: event._id }).sort({ createdAt: 1 });
  const urls = await endpointUrls(deliveries.map((d) => d.endpointId));
  return {
    ...serializeEvent(event, true),
    deliveries: deliveries.map((d) => serializeDelivery(d, urls.get(d.endpointId.toString()))),
  };
}

// ---------- deliveries
interface DeliveryFilter {
  from?: Date;
  to?: Date;
  status?: string | string[];
  endpointId?: string;
  eventType?: string;
  eventId?: string;
}

function deliveryFilter(projectId: string, f: DeliveryFilter): Record<string, unknown> {
  return {
    projectId,
    ...dateRange(f.from, f.to),
    ...(f.status && { status: Array.isArray(f.status) ? { $in: f.status } : f.status }),
    ...(f.endpointId && { endpointId: f.endpointId }),
    ...(f.eventType && { eventType: f.eventType }),
    ...(f.eventId && { eventId: f.eventId }),
  };
}

export async function listDeliveries(
  projectId: string,
  q: DeliveryFilter & { cursor?: string; limit: number },
) {
  const { rows, nextCursor } = await paginate(
    (f, n) => Delivery.find(f).sort({ createdAt: -1, _id: -1 }).limit(n),
    deliveryFilter(projectId, q),
    q,
  );
  const urls = await endpointUrls(rows.map((d) => d.endpointId));
  return {
    deliveries: rows.map((d) => serializeDelivery(d, urls.get(d.endpointId.toString()))),
    nextCursor,
  };
}

export async function getDelivery(projectId: string, deliveryId: string) {
  const d = await Delivery.findOne({ _id: deliveryId, projectId });
  if (!d) throw notFound('Delivery');
  const [attempts, urls] = await Promise.all([
    DeliveryAttempt.find({ deliveryId: d._id }).sort({ attempt: 1 }).lean(),
    endpointUrls([d.endpointId]),
  ]);
  return {
    ...serializeDelivery(d, urls.get(d.endpointId.toString())),
    attempts: attempts.map((a) => ({
      id: a._id.toString(),
      attempt: a.attempt,
      success: a.success,
      requestHeaders: plain(a.requestHeaders),
      requestBody: a.requestBody ?? null,
      responseStatus: a.responseStatus ?? null,
      responseHeaders: plain(a.responseHeaders),
      responseBody: a.responseBody ?? null,
      durationMs: a.durationMs ?? null,
      error: a.error?.type ? { type: a.error.type, message: a.error.message ?? '' } : null,
      createdAt: a.createdAt.toISOString(),
    })),
  };
}

// ---------- replay
const RESETTABLE: ('failed' | 'dead')[] = ['failed', 'dead'];

/** Back to `pending` with a fresh retry budget (attempt history is kept). */
const resetForReplay = (ids: Types.ObjectId[]) =>
  Delivery.updateMany(
    { _id: { $in: ids }, status: { $in: RESETTABLE } },
    [
      { $set: { status: 'pending', retryBaseAttempt: '$attemptCount', nextAttemptAt: '$$NOW' } },
      { $unset: ['completedAt', 'lastError'] },
    ],
    { updatePipeline: true },
  );

export async function retryDelivery(projectId: string, deliveryId: string) {
  const d = await Delivery.findOne({ _id: deliveryId, projectId });
  if (!d) throw notFound('Delivery');
  if (!(RESETTABLE as string[]).includes(d.status)) {
    throw conflict(`Only failed or dead deliveries can be retried (this one is ${d.status})`);
  }
  const endpoint = await Endpoint.findById(d.endpointId, 'enabled').lean();
  if (!endpoint) throw conflict('The endpoint no longer exists');
  if (!endpoint.enabled) throw conflict('The endpoint is disabled. Re-enable it first');
  await resetForReplay([d._id]);
  await enqueueDelivery(d.id as string, d.attemptCount + 1);
  return getDelivery(projectId, deliveryId);
}

export async function bulkReplay(
  projectId: string,
  input: {
    filter: {
      from?: Date;
      to?: Date;
      status?: 'failed' | 'dead';
      endpointId?: string;
      eventType?: string;
    };
    limit: number;
  },
) {
  const f = input.filter;
  const candidates = await Delivery.find(
    deliveryFilter(projectId, { ...f, status: f.status ?? RESETTABLE }),
    '_id attemptCount endpointId',
  )
    .sort({ createdAt: -1 })
    .limit(input.limit)
    .lean();
  const enabled = new Set(
    (
      await Endpoint.find(
        { _id: { $in: candidates.map((c) => c.endpointId) }, enabled: true },
        '_id',
      ).lean()
    ).map((e) => e._id.toString()),
  );
  const ready = candidates.filter((c) => enabled.has(c.endpointId.toString()));
  await resetForReplay(ready.map((c) => c._id));
  await Promise.all(ready.map((c) => enqueueDelivery(c._id.toString(), c.attemptCount + 1)));
  return { replayed: ready.length, skippedDisabledEndpoint: candidates.length - ready.length };
}

/** Sends an existing event to one endpoint again as a brand-new delivery. */
export async function resendEvent(projectId: string, eventId: string, endpointId: string) {
  const [event, endpoint, project] = await Promise.all([
    Event.findOne({ _id: eventId, projectId }),
    Endpoint.findOne({ _id: endpointId, projectId }),
    getOwnedProjectById(projectId),
  ]);
  if (!event) throw notFound('Event');
  if (!endpoint) throw notFound('Endpoint');
  if (!endpoint.enabled) throw conflict('The endpoint is disabled. Re-enable it first');
  const [delivery] = await createDeliveries(
    event,
    [endpoint._id],
    new Date(Date.now() + project.settings.retentionDays * 86_400_000),
  );
  return serializeDelivery(delivery as DeliveryDoc, endpoint.url);
}
