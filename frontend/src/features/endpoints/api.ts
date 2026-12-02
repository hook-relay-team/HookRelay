import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useProjectId } from '@/features/projects/api';
import { api, unwrap } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import type { Endpoint } from '@/types';

type Path = '/api/projects/{projectId}/endpoints';
type CreateBody = NonNullable<
  import('@/types/api').paths[Path]['post']['requestBody']
>['content']['application/json'];
type UpdateBody = NonNullable<
  import('@/types/api').paths[`${Path}/{endpointId}`]['patch']['requestBody']
>['content']['application/json'];

export function useEndpoints() {
  const projectId = useProjectId();
  return useQuery({
    queryKey: qk.endpoints(projectId),
    queryFn: async () =>
      (
        await unwrap(
          api.GET('/api/projects/{projectId}/endpoints', { params: { path: { projectId } } }),
        )
      ).endpoints,
  });
}

export function useEndpoint(endpointId: string) {
  const projectId = useProjectId();
  return useQuery({
    queryKey: qk.endpoint(projectId, endpointId),
    queryFn: async () =>
      (
        await unwrap(
          api.GET('/api/projects/{projectId}/endpoints/{endpointId}', {
            params: { path: { projectId, endpointId } },
          }),
        )
      ).endpoint,
  });
}

export function useEndpointStats(endpointId: string) {
  const projectId = useProjectId();
  return useQuery({
    queryKey: qk.endpointStats(projectId, endpointId),
    queryFn: async () =>
      unwrap(
        api.GET('/api/projects/{projectId}/endpoints/{endpointId}/stats', {
          params: { path: { projectId, endpointId } },
        }),
      ),
    refetchInterval: 30_000,
  });
}

export function useCreateEndpoint() {
  const projectId = useProjectId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: CreateBody) =>
      (
        await unwrap(
          api.POST('/api/projects/{projectId}/endpoints', {
            params: { path: { projectId } },
            body,
          }),
        )
      ).endpoint,
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.endpoints(projectId) }),
  });
}

export function useUpdateEndpoint(endpointId: string) {
  const projectId = useProjectId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: UpdateBody) =>
      (
        await unwrap(
          api.PATCH('/api/projects/{projectId}/endpoints/{endpointId}', {
            params: { path: { projectId, endpointId } },
            body,
          }),
        )
      ).endpoint,
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.endpoints(projectId) }),
  });
}

/** For list rows, where the endpoint id is only known at call time. */
export function useToggleEndpoint() {
  const projectId = useProjectId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ endpointId, enabled }: { endpointId: string; enabled: boolean }) =>
      (
        await unwrap(
          api.PATCH('/api/projects/{projectId}/endpoints/{endpointId}', {
            params: { path: { projectId, endpointId } },
            body: { enabled },
          }),
        )
      ).endpoint,
    // Optimistic: the switch flips immediately and rolls back if the server refuses.
    onMutate: async ({ endpointId, enabled }) => {
      await qc.cancelQueries({ queryKey: qk.endpoints(projectId) });
      const list = qk.endpoints(projectId);
      const one = qk.endpoint(projectId, endpointId);
      const previous = {
        list: qc.getQueryData<Endpoint[]>(list),
        one: qc.getQueryData<Endpoint>(one),
      };
      // Re-enabling also clears the auto-disable state, as the server does.
      const patch = (e: Endpoint): Endpoint => ({
        ...e,
        enabled,
        ...(enabled && { disabledReason: null, disabledAt: null, consecutiveFailures: 0 }),
      });
      qc.setQueryData<Endpoint[]>(list, (old) =>
        old?.map((e) => (e.id === endpointId ? patch(e) : e)),
      );
      qc.setQueryData<Endpoint>(one, (old) => old && patch(old));
      return { previous, list, one };
    },
    onError: (_err, _vars, ctx) => {
      if (!ctx) return;
      qc.setQueryData(ctx.list, ctx.previous.list);
      qc.setQueryData(ctx.one, ctx.previous.one);
    },
    // The list key is a prefix of every endpoint key, so this also refreshes the detail page.
    onSettled: () => qc.invalidateQueries({ queryKey: qk.endpoints(projectId) }),
  });
}

export function useDeleteEndpoint() {
  const projectId = useProjectId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (endpointId: string) =>
      unwrap(
        api.DELETE('/api/projects/{projectId}/endpoints/{endpointId}', {
          params: { path: { projectId, endpointId } },
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.endpoints(projectId) }),
  });
}

export function useSecretLoader(endpointId: string) {
  const projectId = useProjectId();
  /** Fetched only when the user reveals or copies it, so secrets never sit in list responses. */
  return async () =>
    (
      await unwrap(
        api.GET('/api/projects/{projectId}/endpoints/{endpointId}/secret', {
          params: { path: { projectId, endpointId } },
        }),
      )
    ).secret;
}

export function useRotateSecret(endpointId: string) {
  const projectId = useProjectId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () =>
      unwrap(
        api.POST('/api/projects/{projectId}/endpoints/{endpointId}/rotate-secret', {
          params: { path: { projectId, endpointId } },
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.endpoint(projectId, endpointId) }),
  });
}

export function useTestEndpoint(endpointId: string) {
  const projectId = useProjectId();
  return useMutation({
    mutationFn: async (body: { eventType?: string }) =>
      (
        await unwrap(
          api.POST('/api/projects/{projectId}/endpoints/{endpointId}/test', {
            params: { path: { projectId, endpointId } },
            body,
          }),
        )
      ).result,
  });
}
