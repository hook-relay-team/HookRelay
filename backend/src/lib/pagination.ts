import { Types } from 'mongoose';
import { badRequest } from './errors.js';

type Filter = Record<string, unknown>;

/** Opaque cursor over (createdAt desc, _id desc): stable while new rows arrive at the head. */
export const encodeCursor = (createdAt: Date, id: Types.ObjectId) =>
  Buffer.from(`${createdAt.getTime()}_${id.toString()}`).toString('base64url');

function decodeCursor(cursor: string) {
  const [t, id] = Buffer.from(cursor, 'base64url').toString().split('_');
  if (!t || !id || !Types.ObjectId.isValid(id) || Number.isNaN(Number(t))) {
    throw badRequest('Invalid cursor');
  }
  return { createdAt: new Date(Number(t)), id: new Types.ObjectId(id) };
}

/**
 * `find` must apply the filter, sort `{ createdAt: -1, _id: -1 }` and the given limit.
 * Fetches one extra row to know whether another page exists.
 */
export async function paginate<T extends { _id: Types.ObjectId; createdAt: Date }>(
  find: (filter: Filter, limit: number) => PromiseLike<T[]>,
  filter: Filter,
  opts: { limit: number; cursor?: string },
) {
  const clauses: Filter[] = [filter];
  if (opts.cursor) {
    const c = decodeCursor(opts.cursor);
    clauses.push({
      $or: [{ createdAt: { $lt: c.createdAt } }, { createdAt: c.createdAt, _id: { $lt: c.id } }],
    });
  }
  const rows = await find({ $and: clauses }, opts.limit + 1);
  const page = rows.slice(0, opts.limit);
  const last = page.at(-1);
  return {
    rows: page,
    nextCursor: rows.length > opts.limit && last ? encodeCursor(last.createdAt, last._id) : null,
  };
}
