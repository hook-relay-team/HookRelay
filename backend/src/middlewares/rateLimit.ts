import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';

const limiter = (windowMs: number, limit: number, message: string) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => env.NODE_ENV === 'test',
    handler: (_req, res) => {
      res.status(429).json({ error: { code: 'rate_limited', message } });
    },
  });

/** Brute-force protection for login/signup/forgot/reset (per IP). */
export const authLimiter = limiter(15 * 60_000, 30, 'Too many attempts, try again later');
/** Generic limit for the dashboard API (per IP). */
export const apiLimiter = limiter(60_000, 600, 'Too many requests');
