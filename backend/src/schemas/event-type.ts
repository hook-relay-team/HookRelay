import { eventTypeName } from './common.js';
import { z } from './zod.js';

export const createEventTypeBody = z
  .object({
    name: eventTypeName,
    description: z.string().max(500).optional(),
    examplePayload: z.record(z.string(), z.unknown()).optional(),
  })
  .openapi('CreateEventTypeBody');

export const updateEventTypeBody = z
  .object({
    description: z.string().max(500).optional(),
    examplePayload: z.record(z.string(), z.unknown()).nullable().optional(),
    archived: z.boolean().optional(),
  })
  .openapi('UpdateEventTypeBody');

export const eventTypeResponse = z
  .object({
    id: z.string(),
    name: z.string(),
    description: z.string(),
    examplePayload: z.record(z.string(), z.unknown()).nullable(),
    archived: z.boolean(),
    createdAt: z.string(),
  })
  .openapi('EventType');
