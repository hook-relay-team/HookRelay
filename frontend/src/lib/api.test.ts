import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Handler = (req: Request) => Response | Promise<Response>;
let handlers: Record<string, Handler>;
let calls: string[];

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

// The client captures global fetch when created, so stub it before importing the module.
async function load() {
  vi.resetModules();
  vi.stubEnv('VITE_API_URL', 'http://localhost'); // Node's Request needs an absolute URL; browsers don't
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request | string, init?: RequestInit) => {
      const req = input instanceof Request ? input : new Request(input, init);
      const key = `${req.method} ${new URL(req.url).pathname}`;
      calls.push(key);
      const h = handlers[key];
      if (!h) throw new Error(`unexpected request: ${key}`);
      return h(req);
    }),
  );
  return import('./api');
}

beforeEach(() => {
  calls = [];
  handlers = {};
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('api client', () => {
  it('refreshes once on 401 and replays the request, including its body', async () => {
    let attempts = 0;
    let replayedBody = '';
    handlers['POST /api/projects'] = async (req) => {
      if (++attempts === 1)
        return json(401, { error: { code: 'unauthorized', message: 'expired' } });
      replayedBody = await req.text();
      return json(201, { project: { id: 'p1', name: 'Acme' } });
    };
    handlers['POST /api/auth/refresh'] = () => json(200, { ok: true });

    const { api, unwrap } = await load();
    const res = await unwrap(api.POST('/api/projects', { body: { name: 'Acme' } }));
    expect(res.project.id).toBe('p1');
    expect(calls).toEqual(['POST /api/projects', 'POST /api/auth/refresh', 'POST /api/projects']);
    expect(JSON.parse(replayedBody)).toEqual({ name: 'Acme' });
  });

  it('shares a single refresh between parallel 401s', async () => {
    const seen = new Set<string>();
    handlers['GET /api/projects'] = () =>
      seen.has('r')
        ? json(200, { projects: [] })
        : json(401, { error: { code: 'unauthorized', message: 'x' } });
    handlers['GET /api/me'] = () =>
      seen.has('r')
        ? json(200, { user: { id: 'u' } })
        : json(401, { error: { code: 'unauthorized', message: 'x' } });
    handlers['POST /api/auth/refresh'] = async () => {
      await new Promise((r) => setTimeout(r, 20));
      seen.add('r');
      return json(200, { ok: true });
    };

    const { api, unwrap } = await load();
    await Promise.all([unwrap(api.GET('/api/projects')), unwrap(api.GET('/api/me'))]);
    expect(calls.filter((c) => c === 'POST /api/auth/refresh')).toHaveLength(1);
  });

  it('signals session expiry when the refresh fails, and surfaces the 401', async () => {
    handlers['GET /api/me'] = () =>
      json(401, { error: { code: 'unauthorized', message: 'Authentication required' } });
    handlers['POST /api/auth/refresh'] = () =>
      json(401, { error: { code: 'unauthorized', message: 'Session expired' } });

    const { api, unwrap, setSessionExpiredHandler, ApiError } = await load();
    const expired = vi.fn();
    setSessionExpiredHandler(expired);
    await expect(unwrap(api.GET('/api/me'))).rejects.toMatchObject({ status: 401 });
    expect(expired).toHaveBeenCalledOnce();
    expect(ApiError).toBeDefined();
  });

  it('does not try to refresh for failed logins', async () => {
    handlers['POST /api/auth/login'] = () =>
      json(401, { error: { code: 'unauthorized', message: 'Invalid email or password' } });
    const { api, unwrap } = await load();
    await expect(
      unwrap(api.POST('/api/auth/login', { body: { email: 'a@b.co', password: 'x' } })),
    ).rejects.toThrow('Invalid email or password');
    expect(calls).toEqual(['POST /api/auth/login']);
  });

  it('turns server errors into ApiError with code, message and details', async () => {
    handlers['POST /api/projects'] = () =>
      json(400, {
        error: {
          code: 'bad_request',
          message: 'Validation failed',
          details: [{ path: 'name', message: 'Required' }],
        },
      });
    const { api, unwrap, fieldErrors } = await load();
    const err = await unwrap(api.POST('/api/projects', { body: { name: '' } })).catch(
      (e: unknown) => e,
    );
    expect(err).toMatchObject({ status: 400, code: 'bad_request', message: 'Validation failed' });
    expect(fieldErrors(err)).toEqual([{ path: 'name', message: 'Required' }]);
  });
});
