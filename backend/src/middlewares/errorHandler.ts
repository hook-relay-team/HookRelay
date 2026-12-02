import type { ErrorRequestHandler, RequestHandler } from 'express';
import { AppError } from '../lib/errors.js';
import { isProd } from '../config/env.js';

export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json({
    error: { code: 'not_found', message: `Route not found: ${req.method} ${req.path}` },
  });
};

interface HttpLikeError {
  status?: number;
  type?: string;
  code?: number | string;
}

/** Single place that maps every thrown error to `{ error: { code, message, details? } }`. */
export const errorHandler: ErrorRequestHandler = (err: unknown, req, res, next) => {
  if (res.headersSent) return next(err);
  const e = err as HttpLikeError;

  let status = 500;
  let code = 'internal_error';
  let message = 'Internal server error';
  let details: unknown;

  if (err instanceof AppError) {
    ({ status, code, message, details } = err);
  } else if (e.type === 'entity.too.large') {
    status = 413;
    code = 'payload_too_large';
    message = 'Request body is too large';
  } else if (e.type === 'entity.parse.failed') {
    status = 400;
    code = 'invalid_json';
    message = 'Request body is not valid JSON';
  } else if (e.code === 11000) {
    status = 409;
    code = 'conflict';
    message = 'Resource already exists';
  }

  if (status >= 500) req.log?.error({ err }, 'unhandled error');
  const body: { code: string; message: string; details?: unknown; stack?: string } = {
    code,
    message,
  };
  if (details !== undefined) body.details = details;
  if (!isProd && status >= 500 && err instanceof Error) body.stack = err.stack;
  res.status(status).json({ error: body });
};
