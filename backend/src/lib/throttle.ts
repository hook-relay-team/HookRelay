import type { Redis } from 'ioredis';

/**
 * Per-endpoint fairness: a requests-per-second cap plus a cap on simultaneous in-flight requests,
 * so one slow or busy endpoint can only occupy a few worker slots and the rest keep flowing.
 * A refused acquire never counts as an attempt; the job is simply delayed.
 */
export type Acquire = { ok: true; release: () => Promise<void> } | { ok: false; delayMs: number };

export interface Throttle {
  acquire(endpointId: string, ratePerSec: number, maxInFlight: number): Promise<Acquire>;
}

const jitter = () => Math.floor(Math.random() * 250);

export function createRedisThrottle(redis: Redis): Throttle {
  return {
    async acquire(endpointId, ratePerSec, maxInFlight) {
      const flightKey = `hr:inflight:${endpointId}`;
      const inFlight = await redis.incr(flightKey);
      // shortcut: a crashed worker never decrements; the TTL refresh below heals it after 5 idle minutes.
      await redis.expire(flightKey, 300);
      const release = async () => {
        if ((await redis.decr(flightKey)) < 0) await redis.set(flightKey, 0, 'EX', 300);
      };
      if (inFlight > maxInFlight) {
        await release();
        return { ok: false, delayMs: 1000 + jitter() };
      }
      const now = Date.now();
      const rateKey = `hr:rate:${endpointId}:${Math.floor(now / 1000)}`;
      const count = await redis.incr(rateKey);
      if (count === 1) await redis.expire(rateKey, 2);
      if (count > ratePerSec) {
        await release();
        return { ok: false, delayMs: 1000 - (now % 1000) + jitter() };
      }
      return { ok: true, release };
    },
  };
}

/** Same rules without Redis (single process): used in tests. */
export function createMemoryThrottle(): Throttle {
  const inflight = new Map<string, number>();
  const rate = new Map<string, number>();
  return {
    async acquire(endpointId, ratePerSec, maxInFlight) {
      const n = (inflight.get(endpointId) ?? 0) + 1;
      if (n > maxInFlight) return { ok: false, delayMs: 1000 };
      const now = Date.now();
      const rateKey = `${endpointId}:${Math.floor(now / 1000)}`;
      const count = (rate.get(rateKey) ?? 0) + 1;
      if (count > ratePerSec) return { ok: false, delayMs: 1000 - (now % 1000) };
      rate.set(rateKey, count);
      inflight.set(endpointId, n);
      return {
        ok: true,
        release: async () => {
          inflight.set(endpointId, (inflight.get(endpointId) ?? 1) - 1);
        },
      };
    },
  };
}
