import { eventTypeName, objectId } from './common.js';
import { z } from './zod.js';

const page = {
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
};
const isoDate = z.coerce.date().openapi({ type: 'string', format: 'date-time' });
const dateRange = { from: isoDate.optional(), to: isoDate.optional() };

export const deliveryStatus = z.enum([
  'pending',
  'delivering',
  'succeeded',
  'failed',
  'retrying',
  'dead',
]);

export const listEventsQuery = z
  .object({
    ...page,
    ...dateRange,
    eventType: eventTypeName.optional(),
    q: z.string().trim().max(100).optional().openapi({ description: 'Event ID' }),
  })
  .openapi('ListEventsQuery');

export const deliveryFilter = {
  ...dateRange,
  status: deliveryStatus.optional(),
  endpointId: objectId.optional(),
  eventType: eventTypeName.optional(),
  eventId: objectId.optional(),
};

export const listDeliveriesQuery = z
  .object({ ...page, ...deliveryFilter })
  .openapi('ListDeliveriesQuery');

export const replayBody = z
  .object({
    filter: z
      .object({
        ...dateRange,
        status: z.enum(['failed', 'dead']).optional().openapi({ description: 'Default: both' }),
        endpointId: objectId.optional(),
        eventType: eventTypeName.optional(),
      })
      .default({}),
    limit: z.number().int().min(1).max(1000).default(500),
  })
  .openapi('BulkReplayBody');

export const resendBody = z.object({ endpointId: objectId }).openapi('ResendEventBody');

export const statsQuery = z
  .object({ range: z.enum(['24h', '7d', '30d']).default('24h') })
  .openapi('StatsQuery');
