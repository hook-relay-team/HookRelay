import { createApp } from './app.js';
import { env } from './config/env.js';
import { connectDb, disconnectDb } from './lib/db.js';
import { logger } from './lib/logger.js';
import { getRedis } from './lib/redis.js';
import { enqueueDelivery, getDeliveryQueue } from './queues/delivery.queue.js';
import { sweepStuckDeliveries } from './services/delivery-engine.js';
import { startDeliveryWorker } from './workers/delivery.worker.js';

await connectDb();
const server = createApp().listen(env.PORT, () => {
  logger.info(`API listening on :${env.PORT}`);
  if (env.NODE_ENV === 'test') return;
  console.log(`API listening on http://localhost:${env.PORT}`);
});

const worker = env.RUN_WORKER_IN_API ? startDeliveryWorker() : undefined;
if (worker) {
  logger.info('delivery worker started inside the API process');
  // Recover anything left behind while no worker was running.
  sweepStuckDeliveries(enqueueDelivery, 0).catch((err: unknown) =>
    logger.error({ err }, 'startup sweep failed'),
  );
}

async function shutdown(signal: string) {
  logger.info({ signal }, 'shutting down');
  server.close(async () => {
    if (worker) {
      await worker.close();
      await getDeliveryQueue().close();
      getRedis().disconnect();
    }
    await disconnectDb();
    process.exit(0);
  });
  // A delivery cut off here is queued again by the sweeper.
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
