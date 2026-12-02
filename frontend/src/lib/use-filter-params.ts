import { useCallback } from 'react';
import { useSearchParams } from 'react-router';

/**
 * Keeps list filters in the URL so a filtered view survives reloads and can be shared.
 * `key` changes whenever a filter does: put it on the list component to reset its pagination.
 */
export function useFilterParams<K extends string>(keys: readonly K[]) {
  const [params, setParams] = useSearchParams();
  const values = Object.fromEntries(keys.map((k) => [k, params.get(k) || undefined])) as Record<
    K,
    string | undefined
  >;

  const set = useCallback(
    (patch: Partial<Record<K, string | undefined>>) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [k, v] of Object.entries(patch)) {
            if (v) next.set(k, v as string);
            else next.delete(k);
          }
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );

  const clear = useCallback(
    () =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          keys.forEach((k) => next.delete(k));
          return next;
        },
        { replace: true },
      ),
    [setParams, keys],
  );

  return {
    values,
    set,
    clear,
    active: keys.filter((k) => values[k]).length,
    key: keys.map((k) => values[k] ?? '').join('|'),
  };
}

/**
 * Dialog open-state kept in the URL (`?new=1`), so the ⌘K palette can deep-link to
 * "Create endpoint" and the browser back button closes the dialog.
 */
export function useDialogParam(name = 'new'): [boolean, (open: boolean) => void] {
  const [params, setParams] = useSearchParams();
  const open = params.get(name) === '1';
  const setOpen = useCallback(
    (next: boolean) =>
      setParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          if (next) p.set(name, '1');
          else p.delete(name);
          return p;
        },
        { replace: true },
      ),
    [setParams, name],
  );
  return [open, setOpen];
}
