import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import { sha256 } from '../lib/crypto.js';
import { unauthorized } from '../lib/errors.js';
import { ApiKey } from '../models/api-key.js';

const LAST_USED_THROTTLE_MS = 60_000;

/** `Authorization: Bearer hr_live_...`. Sets req.projectId and res.locals.apiKeyId. */
export const apiKeyAuth: RequestHandler = async (req, res, next) => {
  const match = req.get('authorization')?.match(/^Bearer\s+(hr_live_[\w-]+)$/);
  if (!match?.[1])
    throw unauthorized('Missing or malformed API key. Use "Authorization: Bearer hr_live_..."');
  const key = await ApiKey.findOne({ keyHash: sha256(match[1]), revokedAt: null });
  if (!key) throw unauthorized('Invalid or revoked API key');
  req.projectId = key.projectId.toString();
  res.locals.apiKeyId = key.id as string;
  if (!key.lastUsedAt || Date.now() - key.lastUsedAt.getTime() > LAST_USED_THROTTLE_MS) {
    // Fire and forget: bookkeeping must not slow down or fail ingestion.
    void ApiKey.updateOne({ _id: key._id }, { lastUsedAt: new Date() }).catch(() => undefined);
  }
  next();
};

// shortcut: in-memory counters are per API process; use a Redis store if you run several replicas.
export const apiKeyLimiter = rateLimit({
  windowMs: 60_000,
  limit: env.API_KEY_RATE_LIMIT_PER_MIN,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  keyGenerator: (_req, res) => res.locals.apiKeyId as string,
  handler: (_req, res) => {
    res
      .status(429)
      .json({ error: { code: 'rate_limited', message: 'API key rate limit exceeded' } });
  },
});
