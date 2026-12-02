import type { RequestHandler } from 'express';
import { pid, valid } from '../lib/http.js';
import { ingestBody } from '../schemas/event.js';
import { ingestEvent } from '../services/event.service.js';

export const ingest: RequestHandler = async (req, res) => {
  const body = valid(req, 'body', ingestBody);
  // The Idempotency-Key header is an alternative to the body field; the body wins if both are set.
  const idempotencyKey = body.idempotencyKey ?? req.get('idempotency-key')?.slice(0, 255);
  const result = await ingestEvent(pid(req), { ...body, idempotencyKey });
  res.status(result.duplicate ? 200 : 202).json(result);
};
