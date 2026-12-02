import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { unauthorized } from '../lib/errors.js';
import { User } from '../models/user.js';

export const ACCESS_COOKIE = 'hr_access';

/** Cookie-session auth for the dashboard API. Sets req.userId. */
export const requireAuth: RequestHandler = async (req, _res, next) => {
  const token = (req.cookies as Record<string, string | undefined> | undefined)?.[ACCESS_COOKIE];
  if (!token) throw unauthorized();
  let sub: string | undefined;
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] });
    sub = typeof payload === 'object' ? payload.sub : undefined;
  } catch {
    throw unauthorized('Invalid or expired session');
  }
  if (!sub || !(await User.exists({ _id: sub }))) throw unauthorized('Invalid or expired session');
  req.userId = sub;
  next();
};
