import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { qk } from '@/lib/query-keys';
import type { Endpoint } from '@/types';

vi.mock('@/features/projects/api', () => ({ useProjectId: () => 'p1' }));

const endpoint = (over: Partial<Endpoint> = {}): Endpoint => ({
  id: 'e1',
  url: 'https://example.com/hook',
  description: '',
  eventTypes: [],
  enabled: true,
  headers: [],
  timeoutMs: 15000,
  rateLimitPerSec: 10,
  consecutiveFailures: 0,
  disabledReason: null,
  disabledAt: null,
  hasPreviousSecret: false,
  previousSecretExpiresAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  ...over,
});

let respond: () => Response | Promise<Response>;

// The client captures global fetch when created, so stub it before importing the hooks.
async function setup(initial: Endpoint[]) {
  vi.resetModules();
  vi.stubEnv('VITE_API_URL', 'http://localhost');
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => respond()),
  );
  const { useToggleEndpoint } = await import('./api');
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(qk.endpoints('p1'), initial);
  client.setQueryData(qk.endpoint('p1', 'e1'), initial[0]);
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const hook = renderHook(() => useToggleEndpoint(), { wrapper });
  const list = () => client.getQueryData<Endpoint[]>(qk.endpoints('p1'))?.[0];
  const one = () => client.getQueryData<Endpoint>(qk.endpoint('p1', 'e1'));
  return { hook, list, one };
}

beforeEach(() => {
  respond = () =>
    new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('optimistic endpoint toggle', () => {
  it('flips the list and the detail cache before the server answers', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    respond = async () => {
      await gate;
      return new Response(JSON.stringify({ endpoint: endpoint({ enabled: false }) }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    const { hook, list, one } = await setup([endpoint()]);

    act(() => hook.result.current.mutate({ endpointId: 'e1', enabled: false }));
    await waitFor(() => expect(list()?.enabled).toBe(false)); // request still in flight
    expect(one()?.enabled).toBe(false);
    expect(hook.result.current.isPending).toBe(true);

    release();
    await waitFor(() => expect(hook.result.current.isSuccess).toBe(true));
    expect(list()?.enabled).toBe(false);
  });

  it('re-enabling also clears the auto-disable state straight away', async () => {
    const disabled = endpoint({
      enabled: false,
      disabledReason: 'Auto-disabled after 20 consecutive failures',
      disabledAt: '2026-01-02T00:00:00.000Z',
      consecutiveFailures: 20,
    });
    const { hook, list } = await setup([disabled]);
    act(() => hook.result.current.mutate({ endpointId: 'e1', enabled: true }));
    await waitFor(() =>
      expect(list()).toMatchObject({ enabled: true, disabledReason: null, consecutiveFailures: 0 }),
    );
  });

  it('rolls back to the previous state if the server rejects the change', async () => {
    respond = () =>
      new Response(JSON.stringify({ error: { code: 'internal_error', message: 'boom' } }), {
        status: 500,
        headers: { 'content-type': 'application/json' },
      });
    const { hook, list, one } = await setup([endpoint()]);

    act(() => hook.result.current.mutate({ endpointId: 'e1', enabled: false }));
    await waitFor(() => expect(hook.result.current.isError).toBe(true));
    expect(list()?.enabled).toBe(true);
    expect(one()?.enabled).toBe(true);
  });
});
