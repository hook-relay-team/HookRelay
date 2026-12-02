import { Types } from 'mongoose';
import { logger } from '../lib/logger.js';
import { notFound } from '../lib/errors.js';
import { Endpoint } from '../models/endpoint.js';
import { Delivery, Event } from '../models/event.js';
import { Project } from '../models/project.js';
import { enqueueDelivery } from '../queues/delivery.queue.js';
import { retentionExpiry } from './project.service.js';

type EventDoc = InstanceType<typeof Event>;

const serializeIngest = (e: EventDoc, deliveries: number, duplicate: boolean) => ({
  id: e.id as string,
  eventType: e.eventType,
  createdAt: e.createdAt.toISOString(),
  deliveries,
  duplicate,
});

/**
 * Creates one pending Delivery per endpoint and queues the first attempt. The deliveries are
 * stored before queueing, so if Redis is down they stay `pending` and the worker's sweeper
 * picks them up later instead of the event being lost.
 */
export async function createDeliveries(
  event: Pick<EventDoc, '_id' | 'eventType' | 'projectId'>,
  endpointIds: Types.ObjectId[],
  expiresAt: Date,
) {
  if (endpointIds.length === 0) return [];
  const docs = await Delivery.insertMany(
    endpointIds.map((endpointId) => ({
      projectId: event.projectId,
      eventId: event._id,
      endpointId,
      eventType: event.eventType,
      status: 'pending',
      nextAttemptAt: new Date(),
      expiresAt,
    })),
  );
  await Promise.all(
    docs.map((d) =>
      enqueueDelivery(d.id as string, 1).catch((err: unknown) =>
        logger.error({ err, deliveryId: d.id }, 'enqueue failed; delivery left pending'),
      ),
    ),
  );
  return docs;
}

export async function ingestEvent(
  projectId: string,
  input: { eventType: string; payload: Record<string, unknown>; idempotencyKey?: string },
) {
  const project = await Project.findById(projectId);
  if (!project) throw notFound('Project');

  const existing = async () => {
    if (!input.idempotencyKey) return null;
    const e = await Event.findOne({ projectId, idempotencyKey: input.idempotencyKey });
    return e ? serializeIngest(e, await Delivery.countDocuments({ eventId: e._id }), true) : null;
  };
  const dup = await existing();
  if (dup) return dup;

  let event: EventDoc;
  try {
    event = await Event.create({ projectId, ...input, expiresAt: retentionExpiry(project) });
  } catch (err) {
    // Two concurrent requests with the same key: the unique index lets one win.
    if ((err as { code?: number }).code === 11000) {
      const raced = await existing();
      if (raced) return raced;
    }
    throw err;
  }

  const endpoints = await Endpoint.find(
    {
      projectId,
      enabled: true,
      $or: [{ eventTypes: { $size: 0 } }, { eventTypes: input.eventType }],
    },
    '_id',
  ).lean();
  const deliveries = await createDeliveries(
    event,
    endpoints.map((e) => e._id),
    event.expiresAt,
  );
  return serializeIngest(event, deliveries.length, false);
}
