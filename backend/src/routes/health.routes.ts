import { Router } from 'express';
import mongoose from 'mongoose';
import { getRedis } from '../lib/redis.js';

export const healthRouter = Router();

healthRouter.get('/healthz', (_req, res) => {
  res.json({ status: 'ok' });
});

healthRouter.get('/readyz', async (_req, res) => {
  const check = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      return 'ok';
    } catch {
      return 'down';
    }
  };
  const mongo = await check(async () => {
    if (mongoose.connection.readyState !== 1) throw new Error('not connected');
    await mongoose.connection.db!.admin().ping();
  });
  const redis = await check(async () => {
    const r = getRedis();
    if (r.status === 'wait') await r.connect();
    await r.ping();
  });
  const ok = mongo === 'ok' && redis === 'ok';
  res.status(ok ? 200 : 503).json({ status: ok ? 'ok' : 'unavailable', mongo, redis });
});
