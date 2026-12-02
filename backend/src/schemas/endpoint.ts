import { eventTypeName } from './common.js';
import { z } from './zod.js';

const header = z.object({
  key: z.string().regex(/^[A-Za-z0-9-]{1,64}$/, 'Invalid header name'),
  value: z
    .string()
    .max(512)
    .refine((v) => !/[\r\n]/.test(v), 'Header values must be single-line'),
});

const fields = {
  url: z.url().max(2048),
  description: z.string().max(500),
  eventTypes: z.array(eventTypeName).max(100).openapi({ description: 'Empty array = all events' }),
  enabled: z.boolean(),
  headers: z.array(header).max(20),
  timeoutMs: z.number().int().min(1000).max(60_000),
  rateLimitPerSec: z.number().int().min(1).max(1000),
};

export const createEndpointBody = z
  .object({
    url: fields.url,
    description: fields.description.optional(),
    eventTypes: fields.eventTypes.optional(),
    enabled: fields.enabled.optional(),
    headers: fields.headers.optional(),
    timeoutMs: fields.timeoutMs.optional(),
    rateLimitPerSec: fields.rateLimitPerSec.optional(),
  })
  .openapi('CreateEndpointBody');

export const updateEndpointBody = z
  .object({
    url: fields.url.optional(),
    description: fields.description.optional(),
    eventTypes: fields.eventTypes.optional(),
    enabled: fields.enabled.optional(),
    headers: fields.headers.optional(),
    timeoutMs: fields.timeoutMs.optional(),
    rateLimitPerSec: fields.rateLimitPerSec.optional(),
  })
  .openapi('UpdateEndpointBody');

export const testEndpointBody = z
  .object({
    eventType: eventTypeName.optional(),
    payload: z.record(z.string(), z.unknown()).optional(),
  })
  .openapi('TestEndpointBody');

export const endpointResponse = z
  .object({
    id: z.string(),
    url: z.string(),
    description: z.string(),
    eventTypes: z.array(z.string()),
    enabled: z.boolean(),
    headers: z.array(header),
    timeoutMs: z.number(),
    rateLimitPerSec: z.number(),
    consecutiveFailures: z.number(),
    disabledReason: z.string().nullable(),
    disabledAt: z.string().nullable(),
    hasPreviousSecret: z.boolean(),
    previousSecretExpiresAt: z.string().nullable(),
    createdAt: z.string(),
  })
  .openapi('Endpoint');

export const secretResponse = z
  .object({ secret: z.string(), previousSecret: z.string().nullable() })
  .openapi('EndpointSecret');

export const testResultResponse = z
  .object({
    success: z.boolean(),
    status: z.number().nullable(),
    durationMs: z.number(),
    responseBody: z.string().nullable(),
    error: z.object({ type: z.string(), message: z.string() }).nullable(),
  })
  .openapi('TestEndpointResult');
