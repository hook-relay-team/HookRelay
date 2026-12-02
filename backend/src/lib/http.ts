import type { Request } from 'express';
import type { ZodType, z } from 'zod';

/** Typed access to what validate() parsed, e.g. `valid(req, 'body', createBody)`. */
export const valid = <T extends ZodType>(
  req: Request,
  part: 'body' | 'query' | 'params',
  _schema: T,
): z.output<T> => req.validated[part] as z.output<T>;

export const uid = (req: Request) => req.userId as string;
export const pid = (req: Request) => req.projectId as string;
