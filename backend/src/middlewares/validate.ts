import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';
import { badRequest } from '../lib/errors.js';

interface Schemas {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
}

/** Validates the given parts of the request and stores the parsed values on `req.validated`. */
export const validate =
  (schemas: Schemas): RequestHandler =>
  (req, _res, next) => {
    req.validated = {};
    for (const part of ['params', 'query', 'body'] as const) {
      const schema = schemas[part];
      if (!schema) continue;
      const result = schema.safeParse(req[part]);
      if (!result.success) {
        throw badRequest(
          'Validation failed',
          result.error.issues.map((i) => ({
            in: part,
            path: i.path.join('.'),
            message: i.message,
          })),
        );
      }
      req.validated[part] = result.data;
    }
    next();
  };
