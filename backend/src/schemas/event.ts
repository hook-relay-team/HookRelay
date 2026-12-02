import { eventTypeName } from './common.js';
import { z } from './zod.js';

export const ingestBody = z
  .object({
    eventType: eventTypeName,
    payload: z.record(z.string(), z.unknown()),
    idempotencyKey: z.string().min(1).max(255).optional(),
  })
  .openapi('IngestEventBody', {
    example: { eventType: 'invoice.paid', payload: { invoiceId: 'inv_123', amount: 4200 } },
  });

export const ingestResponse = z
  .object({
    id: z.string(),
    eventType: z.string(),
    createdAt: z.string(),
    deliveries: z.number().openapi({ description: 'Endpoints the event was fanned out to' }),
    duplicate: z.boolean().openapi({ description: 'True if the idempotency key was seen before' }),
  })
  .openapi('IngestEventResponse');
