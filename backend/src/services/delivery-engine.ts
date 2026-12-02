import { env } from '../config/env.js';
import { nextDelayMs } from '../lib/backoff.js';
import { sendWebhook, type AttemptResult } from '../lib/http-delivery.js';
import { logger } from '../lib/logger.js';
import type { Throttle } from '../lib/throttle.js';
import { Endpoint } from '../models/endpoint.js';
import { Delivery, DeliveryAttempt, Event } from '../models/event.js';
import { Project } from '../models/project.js';
import { activeSecrets } from './endpoint.service.js';

export type Outcome =
  | { outcome: 'skipped'; reason: string }
  | { outcome: 'throttled'; delayMs: number }
  | { outcome: 'succeeded' }
  | { outcome: 'retry'; delayMs: number }
  | { outcome: 'dead' }
  | { outcome: 'parked' };

export interface EngineDeps {
  throttle: Throttle;
  /** Schedules the next attempt (attempt number is the one that will run). */
  enqueue: (deliveryId: string, attempt: number, delayMs: number) => Promise<void>;
  allowPrivate?: boolean;
}

const STALE_CLAIM_MS = 2 * 60_000;
const SENSITIVE_HEADER = /auth|token|secret|key|password|cookie/i;

/** Customer-supplied header values are often credentials; keep them out of the stored logs. */
function redactHeaders(headers: Record<string, string>, custom: Set<string>) {
  return Object.fromEntries(
    Object.entries(headers).map(([k, v]) => [
      k,
      custom.has(k.toLowerCase()) && SENSITIVE_HEADER.test(k) ? '[redacted]' : v,
    ]),
  );
}

/**
 * Runs one attempt for a delivery: claim it, send it, record the attempt, then settle the
 * delivery (succeeded / retry scheduled / dead) and update the endpoint's health counters.
 * Queue-agnostic so it can be tested without Redis; the BullMQ worker is a thin wrapper.
 */
export async function processDelivery(deliveryId: string, deps: EngineDeps): Promise<Outcome> {
  const now = new Date();
  const probe = await Delivery.findById(deliveryId).lean();
  if (!probe) return { outcome: 'skipped', reason: 'delivery not found' };

  const endpoint = await Endpoint.findById(probe.endpointId);
  if (!endpoint) {
    await Delivery.updateOne(
      { _id: deliveryId },
      { status: 'dead', lastError: 'Endpoint deleted' },
    );
    return { outcome: 'skipped', reason: 'endpoint deleted' };
  }

  // Atomic claim: only one worker can move a delivery to `delivering` (or take over a stale claim).
  const claimed = await Delivery.findOneAndUpdate(
    {
      _id: deliveryId,
      $or: [
        { status: { $in: ['pending', 'retrying'] } },
        { status: 'delivering', claimedAt: { $lt: new Date(now.getTime() - STALE_CLAIM_MS) } },
      ],
    },
    { status: 'delivering', claimedAt: now },
    { returnDocument: 'after' },
  );
  if (!claimed) return { outcome: 'skipped', reason: `not claimable (status ${probe.status})` };

  if (!endpoint.enabled) {
    // Parked, not retried: re-enable the endpoint and replay to deliver it.
    await Delivery.updateOne(
      { _id: deliveryId },
      {
        status: 'failed',
        lastError: 'Endpoint is disabled',
        completedAt: now,
        $unset: { claimedAt: 1 },
      },
    );
    return { outcome: 'parked' };
  }

  const gate = await deps.throttle.acquire(
    endpoint.id as string,
    endpoint.rateLimitPerSec,
    env.MAX_ENDPOINT_CONCURRENCY,
  );
  if (!gate.ok) {
    // Hand the claim back untouched; this is not an attempt.
    const restored = probe.status === 'delivering' ? 'retrying' : probe.status; // stale-claim takeover
    await Delivery.updateOne({ _id: deliveryId }, { status: restored, $unset: { claimedAt: 1 } });
    return { outcome: 'throttled', delayMs: gate.delayMs };
  }

  const [project, event] = await Promise.all([
    Project.findById(claimed.projectId),
    Event.findById(claimed.eventId),
  ]);
  if (!project || !event) {
    await gate.release();
    await Delivery.updateOne(
      { _id: deliveryId },
      { status: 'dead', lastError: 'Event or project deleted' },
    );
    return { outcome: 'skipped', reason: 'event or project deleted' };
  }

  const attemptNo = claimed.attemptCount + 1;
  let result: AttemptResult;
  try {
    result = await sendWebhook({
      url: endpoint.url,
      secrets: activeSecrets(endpoint),
      customHeaders: endpoint.headers.map((h) => ({ key: h.key ?? '', value: h.value ?? '' })),
      timeoutMs: endpoint.timeoutMs,
      messageId: `msg_${claimed.id as string}`,
      body: JSON.stringify({
        id: event.id as string,
        type: event.eventType,
        timestamp: event.createdAt.toISOString(),
        data: event.payload,
      }),
      allowPrivate: deps.allowPrivate,
    });
  } finally {
    await gate.release();
  }

  const custom = new Set(endpoint.headers.map((h) => (h.key ?? '').toLowerCase()));
  await DeliveryAttempt.create({
    projectId: claimed.projectId,
    deliveryId: claimed._id,
    endpointId: claimed.endpointId,
    attempt: attemptNo,
    success: result.success,
    requestHeaders: redactHeaders(result.requestHeaders, custom),
    requestBody: result.requestBody,
    responseStatus: result.responseStatus,
    responseHeaders: result.responseHeaders,
    responseBody: result.responseBody,
    durationMs: result.durationMs,
    error: result.error,
    expiresAt: claimed.expiresAt,
  });

  const common = {
    attemptCount: attemptNo,
    lastResponseStatus: result.responseStatus ?? null,
    lastDurationMs: result.durationMs,
    lastError: result.error?.message ?? (result.success ? null : `HTTP ${result.responseStatus}`),
    $unset: { claimedAt: 1 },
  };

  if (result.success) {
    await Delivery.updateOne(
      { _id: deliveryId },
      {
        ...common,
        status: 'succeeded',
        completedAt: new Date(),
        $unset: { claimedAt: 1, nextAttemptAt: 1 },
      },
    );
    // Only touch the endpoint when there is something to reset.
    await Endpoint.updateOne(
      { _id: endpoint._id, consecutiveFailures: { $gt: 0 } },
      { consecutiveFailures: 0, $unset: { firstFailureAt: 1 } },
    );
    return { outcome: 'succeeded' };
  }

  await recordEndpointFailure(endpoint._id.toString(), project.settings);

  const failedThisRun = attemptNo - claimed.retryBaseAttempt;
  if (failedThisRun >= project.settings.maxAttempts) {
    await Delivery.updateOne(
      { _id: deliveryId },
      {
        ...common,
        status: 'dead',
        completedAt: new Date(),
        $unset: { claimedAt: 1, nextAttemptAt: 1 },
      },
    );
    return { outcome: 'dead' };
  }
  const delayMs = nextDelayMs(failedThisRun, result.retryAfterMs);
  await Delivery.updateOne(
    { _id: deliveryId },
    { ...common, status: 'retrying', nextAttemptAt: new Date(Date.now() + delayMs) },
  );
  try {
    await deps.enqueue(deliveryId, attemptNo + 1, delayMs);
  } catch (err) {
    // Left as `retrying` with nextAttemptAt set: the sweeper re-queues it.
    logger.error({ err, deliveryId }, 'failed to enqueue retry');
  }
  return { outcome: 'retry', delayMs };
}

/**
 * Counts a consecutive failure atomically. A streak older than the window starts over; once the
 * streak reaches the project's threshold the endpoint is disabled and the reason is recorded.
 */
async function recordEndpointFailure(
  endpointId: string,
  settings: { autoDisableThreshold: number; autoDisableWindowHours: number },
) {
  const windowStart = new Date(Date.now() - settings.autoDisableWindowHours * 3_600_000);
  await Endpoint.updateOne(
    { _id: endpointId, firstFailureAt: { $lt: windowStart } },
    { consecutiveFailures: 0, $unset: { firstFailureAt: 1 } },
  );
  const updated = await Endpoint.findOneAndUpdate(
    { _id: endpointId },
    [
      {
        $set: {
          consecutiveFailures: { $add: [{ $ifNull: ['$consecutiveFailures', 0] }, 1] },
          firstFailureAt: { $ifNull: ['$firstFailureAt', '$$NOW'] },
        },
      },
    ],
    { returnDocument: 'after', updatePipeline: true },
  );
  if (updated && updated.consecutiveFailures >= settings.autoDisableThreshold) {
    const disabled = await Endpoint.updateOne(
      { _id: endpointId, enabled: true },
      {
        enabled: false,
        disabledAt: new Date(),
        disabledReason: `Auto-disabled after ${updated.consecutiveFailures} consecutive failures within ${settings.autoDisableWindowHours}h`,
      },
    );
    if (disabled.modifiedCount) logger.warn({ endpointId }, 'endpoint auto-disabled');
  }
}

/**
 * Re-queues deliveries whose job may have been lost (Redis flushed or down at ingestion, a worker
 * killed mid-attempt). Safe to run repeatedly: BullMQ ignores a jobId that already exists.
 */
export async function sweepStuckDeliveries(
  enqueue: EngineDeps['enqueue'],
  graceMs = 2 * 60_000,
): Promise<number> {
  const cutoff = new Date(Date.now() - graceMs);
  const stuck = await Delivery.find({
    $or: [
      { status: { $in: ['pending', 'retrying'] }, nextAttemptAt: { $lt: cutoff } },
      { status: 'delivering', claimedAt: { $lt: new Date(Date.now() - STALE_CLAIM_MS) } },
    ],
  })
    .limit(500)
    .lean();
  for (const d of stuck) await enqueue(d._id.toString(), d.attemptCount + 1, 0);
  return stuck.length;
}
