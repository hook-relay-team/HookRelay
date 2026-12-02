import { endpointResponse, secretResponse, testResultResponse } from './endpoint.js';
import { deliveryStatus } from './logs.js';
import { z } from './zod.js';

export const errorResponse = z
  .object({
    error: z.object({
      code: z.string().openapi({ example: 'bad_request' }),
      message: z.string().openapi({ example: 'Validation failed' }),
      details: z.unknown().optional().openapi({ description: 'Field-level issues for 400s' }),
    }),
  })
  .openapi('ErrorResponse');

export const okResponse = z.object({ ok: z.literal(true) }).openapi('Ok');

const nullableString = z.string().nullable();
const nullableNumber = z.number().nullable();

export const deliveryItem = z
  .object({
    id: z.string(),
    eventId: z.string(),
    endpointId: z.string(),
    endpointUrl: nullableString,
    eventType: z.string(),
    status: deliveryStatus,
    attemptCount: z.number(),
    nextAttemptAt: nullableString,
    lastResponseStatus: nullableNumber,
    lastError: nullableString,
    lastDurationMs: nullableNumber,
    completedAt: nullableString,
    createdAt: z.string(),
  })
  .openapi('Delivery');

export const attemptItem = z
  .object({
    id: z.string(),
    attempt: z.number(),
    success: z.boolean(),
    requestHeaders: z.record(z.string(), z.string()),
    requestBody: nullableString,
    responseStatus: nullableNumber,
    responseHeaders: z.record(z.string(), z.string()),
    responseBody: nullableString.openapi({ description: 'Truncated to 10 KB' }),
    durationMs: nullableNumber,
    error: z
      .object({
        type: z.string().openapi({
          description:
            'timeout, dns, tls, connection_refused, connection_reset, ssrf_blocked, network',
        }),
        message: z.string(),
      })
      .nullable(),
    createdAt: z.string(),
  })
  .openapi('DeliveryAttempt');

export const deliveryDetail = deliveryItem
  .extend({ attempts: z.array(attemptItem) })
  .openapi('DeliveryDetail');

const eventBase = z.object({
  id: z.string(),
  eventType: z.string(),
  idempotencyKey: nullableString,
  createdAt: z.string(),
});

export const eventListItem = eventBase
  .extend({
    deliveries: z.object({ total: z.number(), byStatus: z.record(z.string(), z.number()) }),
  })
  .openapi('EventSummary');

export const eventDetail = eventBase
  .extend({ payload: z.record(z.string(), z.unknown()), deliveries: z.array(deliveryItem) })
  .openapi('EventDetail');

export const replayResult = z
  .object({
    replayed: z.number(),
    skippedDisabledEndpoint: z
      .number()
      .openapi({ description: 'Matches whose endpoint is disabled' }),
  })
  .openapi('BulkReplayResult');

export const projectStatsResponse = z
  .object({
    range: z.enum(['24h', '7d', '30d']),
    events: z.number(),
    deliveries: z.number(),
    byStatus: z.record(z.string(), z.number()),
    successRate: nullableNumber.openapi({ description: '0..1; null when nothing has settled yet' }),
    latencyP50: nullableNumber,
    latencyP95: nullableNumber,
    failingEndpoints: z.number(),
    series: z.array(
      z.object({
        time: z.string(),
        succeeded: z.number(),
        failed: z.number(),
        p50: nullableNumber,
        p95: nullableNumber,
      }),
    ),
    needsAttention: z.object({
      deadDeliveries: z.array(
        z.object({
          id: z.string(),
          endpointId: z.string(),
          eventType: z.string(),
          lastError: nullableString,
          attemptCount: z.number(),
          updatedAt: z.string(),
        }),
      ),
      disabledEndpoints: z.array(
        z.object({
          id: z.string(),
          url: z.string(),
          reason: nullableString,
          disabledAt: nullableString,
        }),
      ),
    }),
  })
  .openapi('ProjectStats');

export const endpointStatsResponse = z
  .object({
    windowHours: z.number(),
    attempts: z.number(),
    successRate: nullableNumber,
    avgLatencyMs: nullableNumber,
    p95LatencyMs: nullableNumber,
    consecutiveFailures: z.number(),
    enabled: z.boolean(),
    disabledReason: nullableString,
    recentAttempts: z.array(
      z.object({
        id: z.string(),
        deliveryId: z.string(),
        attempt: z.number(),
        success: z.boolean(),
        responseStatus: nullableNumber,
        durationMs: nullableNumber,
        errorType: nullableString,
        createdAt: z.string(),
      }),
    ),
  })
  .openapi('EndpointStats');

export const createdEndpointResponse = endpointResponse
  .extend({ secret: z.string().openapi({ example: 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw' }) })
  .openapi('CreatedEndpoint');

export const rotatedSecretResponse = secretResponse
  .extend({ endpoint: endpointResponse })
  .openapi('RotatedSecret');

export { testResultResponse };
