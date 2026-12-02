import { useCallback, useState } from 'react';

/**
 * Cursor pagination state. The API only moves forward (`nextCursor`), so we remember the cursors
 * of earlier pages to support "Previous".
 *
 *   const pager = useCursorPagination();
 *   const q = useThings(filters, pager.cursor);
 *   <DataTable pagination={pager.props(q.data?.nextCursor, q.isFetching)} />
 *
 * Remount the component (give it a `key` built from the filters) when a filter changes.
 */
export function useCursorPagination() {
  const [stack, setStack] = useState<(string | undefined)[]>([undefined]);
  const cursor = stack[stack.length - 1];

  const push = useCallback((next: string) => setStack((s) => [...s, next]), []);
  const prev = useCallback(() => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)), []);
  const reset = useCallback(() => setStack([undefined]), []);

  const props = useCallback(
    (nextCursor: string | null | undefined, isFetching?: boolean) => ({
      hasNext: !!nextCursor,
      hasPrev: stack.length > 1,
      onNext: () => nextCursor && push(nextCursor),
      onPrev: prev,
      page: stack.length,
      isFetching,
    }),
    [stack.length, push, prev],
  );

  return { cursor, page: stack.length, props, reset };
}
