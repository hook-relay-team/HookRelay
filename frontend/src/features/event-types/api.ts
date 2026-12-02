import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useProjectId } from '@/features/projects/api';
import { api, unwrap } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import type { EventType } from '@/types';

export function useEventTypes() {
  const projectId = useProjectId();
  return useQuery({
    queryKey: qk.eventTypes(projectId),
    queryFn: async () =>
      (
        await unwrap(
          api.GET('/api/projects/{projectId}/event-types', { params: { path: { projectId } } }),
        )
      ).eventTypes,
  });
}

export function useCreateEventType() {
  const projectId = useProjectId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: {
      name: string;
      description?: string;
      examplePayload?: Record<string, unknown>;
    }) =>
      (
        await unwrap(
          api.POST('/api/projects/{projectId}/event-types', {
            params: { path: { projectId } },
            body,
          }),
        )
      ).eventType,
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.eventTypes(projectId) }),
  });
}

export function useUpdateEventType() {
  const projectId = useProjectId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      typeId,
      ...body
    }: {
      typeId: string;
      description?: string;
      examplePayload?: Record<string, unknown> | null;
      archived?: boolean;
    }) =>
      (
        await unwrap(
          api.PATCH('/api/projects/{projectId}/event-types/{typeId}', {
            params: { path: { projectId, typeId } },
            body,
          }),
        )
      ).eventType,
    onMutate: async ({ typeId, archived }) => {
      if (archived === undefined) return undefined; // only archive/restore is worth showing early
      await qc.cancelQueries({ queryKey: qk.eventTypes(projectId) });
      const key = qk.eventTypes(projectId);
      const previous = qc.getQueryData<EventType[]>(key);
      qc.setQueryData<EventType[]>(key, (old) =>
        old?.map((t) => (t.id === typeId ? { ...t, archived } : t)),
      );
      return { key, previous };
    },
    onError: (_err, _vars, ctx) => ctx && qc.setQueryData(ctx.key, ctx.previous),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.eventTypes(projectId) }),
  });
}

export function useDeleteEventType() {
  const projectId = useProjectId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (typeId: string) =>
      unwrap(
        api.DELETE('/api/projects/{projectId}/event-types/{typeId}', {
          params: { path: { projectId, typeId } },
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.eventTypes(projectId) }),
  });
}
