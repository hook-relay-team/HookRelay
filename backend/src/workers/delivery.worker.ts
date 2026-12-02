import { DelayedError, Worker } from 'bullmq';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { createRedis, getRedis } from '../lib/redis.js';
import { createRedisThrottle } from '../lib/throttle.js';
import { DELIVERY_QUEUE, enqueueDelivery } from '../queues/delivery.queue.js';
import { processDelivery, sweepStuckDeliveries } from '../services/delivery-engine.js';

export function startDeliveryWorker() {
  const deps = { throttle: createRedisThrottle(getRedis()), enqueue: enqueueDelivery };

  const worker = new Worker<{ deliveryId: string }>(
    DELIVERY_QUEUE,
    async (job, token) => {
      const res = await processDelivery(job.data.deliveryId, deps);
      logger.info({ deliveryId: job.data.deliveryId, ...res }, 'delivery processed');
      if (res.outcome === 'throttled') {
        // Endpoint is at its rate/concurrency cap: push this job back without using an attempt.
        await job.moveToDelayed(Date.now() + res.delayMs, token);
        throw new DelayedError();
      }
    },
    { connection: createRedis(), concurrency: env.WORKER_CONCURRENCY },
  );
  worker.on('failed', (job, err) => logger.error({ err, jobId: job?.id }, 'job failed'));

  const sweep = setInterval(() => {
    sweepStuckDeliveries(enqueueDelivery).catch((err: unknown) =>
      logger.error({ err }, 'sweeper failed'),
    );
  }, 60_000);

  /** Stops taking jobs and waits for in-flight ones to finish. */
  const close = async () => {
    clearInterval(sweep);
    await worker.close();
  };
  return { worker, close };
}
