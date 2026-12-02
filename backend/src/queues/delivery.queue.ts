import { Queue } from 'bullmq';
import { getRedis } from '../lib/redis.js';

export const DELIVERY_QUEUE = 'deliveries';

let queue: Queue | undefined;
export const getDeliveryQueue = () =>
  (queue ??= new Queue(DELIVERY_QUEUE, {
    connection: getRedis(),
    defaultJobOptions: { removeOnComplete: true, removeOnFail: 1000 },
  }));

/**
 * Schedules one delivery attempt. The jobId includes the attempt number so that a retry can be
 * queued while the previous attempt's job is still active (BullMQ ignores duplicate jobIds).
 */
export async function enqueueDelivery(deliveryId: string, attempt: number, delayMs = 0) {
  await getDeliveryQueue().add(
    'deliver',
    { deliveryId },
    { jobId: `${deliveryId}-${attempt}`, delay: delayMs },
  );
}
