import createClient, { type Middleware } from 'openapi-fetch';
import type { paths } from '@/types/api';

/** Empty means same-origin: the Vite dev server and the production nginx both proxy /api. */
export const API_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Called when the session can't be refreshed; the auth provider uses it to drop the user. */
let onSessionExpired: (() => void) | undefined;
export const setSessionExpiredHandler = (fn: (() => void) | undefined) => {
  onSessionExpired = fn;
};

// One refresh at a time: parallel 401s share a single rotation (the server revokes reused tokens).
let refreshing: Promise<boolean> | null = null;
const refresh = () =>
  (refreshing ??= fetch(`${API_URL}/api/auth/refresh`, { method: 'POST', credentials: 'include' })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    }));

// A Request body can be sent once, so keep a clone to replay after a successful refresh.
const clones = new WeakMap<Request, Request>();
const refreshOn401: Middleware = {
  onRequest({ request }) {
    clones.set(request, request.clone());
    return request;
  },
  async onResponse({ request, response }) {
    if (response.status !== 401 || new URL(request.url).pathname.startsWith('/api/auth/')) {
      return undefined;
    }
    if (!(await refresh())) {
      onSessionExpired?.();
      return undefined;
    }
    const retry = clones.get(request);
    return retry ? fetch(retry) : undefined;
  },
};

export const api = createClient<paths>({ baseUrl: API_URL, credentials: 'include' });
api.use(refreshOn401);

interface Result<T> {
  data?: T;
  error?: unknown;
  response: Response;
}

/** Turns an openapi-fetch result into its data, or throws an ApiError with the server's message. */
export async function unwrap<T>(request: Promise<Result<T>>): Promise<T> {
  const { data, error, response } = await request;
  if (error !== undefined || !response.ok) {
    const e = (
      error as { error?: { code?: string; message?: string; details?: unknown } } | undefined
    )?.error;
    throw new ApiError(
      response.status,
      e?.code ?? 'unknown_error',
      e?.message ?? `Request failed (${response.status})`,
      e?.details,
    );
  }
  return data as T; // undefined for 204 responses
}

export const errorMessage = (err: unknown, fallback = 'Something went wrong') =>
  err instanceof Error ? err.message : fallback;

/** Maps server field errors ({ path, message }[]) to react-hook-form's setError. */
export function fieldErrors(err: unknown): { path: string; message: string }[] {
  if (!(err instanceof ApiError) || !Array.isArray(err.details)) return [];
  return (err.details as { path?: string; message?: string }[])
    .filter((d) => d.path && d.message)
    .map((d) => ({ path: d.path as string, message: d.message as string }));
}
