import { connectDb, disconnectDb } from './lib/db.js';
import { logger } from './lib/logger.js';
import { getRedis } from './lib/redis.js';
import { getDeliveryQueue } from './queues/delivery.queue.js';
import { sweepStuckDeliveries } from './services/delivery-engine.js';
import { enqueueDelivery } from './queues/delivery.queue.js';
import { startDeliveryWorker } from './workers/delivery.worker.js';

await connectDb();
const { close } = startDeliveryWorker();
// Recover anything left behind while no worker was running.
await sweepStuckDeliveries(enqueueDelivery, 0).catch((err: unknown) =>
  logger.error({ err }, 'startup sweep failed'),
);
logger.info('delivery worker started');
console.log('delivery worker started');

let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  logger.info({ signal }, 'worker shutting down: finishing in-flight jobs');
  // Hard stop if a job hangs past its own timeout (max 60s) plus margin.
  setTimeout(() => process.exit(1), 90_000).unref();
  await close();
  await getDeliveryQueue().close();
  getRedis().disconnect();
  await disconnectDb();
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
