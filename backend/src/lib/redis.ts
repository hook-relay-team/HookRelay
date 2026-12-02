import { Redis } from 'ioredis';
import { env } from '../config/env.js';

/** BullMQ requires maxRetriesPerRequest: null on its connections. */
export const createRedis = () =>
  new Redis(env.REDIS_URL, { maxRetriesPerRequest: null, lazyConnect: true });

let shared: Redis | undefined;
export function getRedis(): Redis {
  shared ??= createRedis();
  return shared;
}
