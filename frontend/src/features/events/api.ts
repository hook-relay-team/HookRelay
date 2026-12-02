import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useProjectId } from '@/features/projects/api';
import { api, unwrap } from '@/lib/api';
import { qk } from '@/lib/query-keys';

export interface EventFilters {
  eventType?: string;
  q?: string;
  from?: string;
  to?: string;
}

export function useEvents(filters: EventFilters, cursor?: string, limit = 25) {
  const projectId = useProjectId();
  return useQuery({
    queryKey: qk.events(projectId, { ...filters, cursor, limit }),
    queryFn: () =>
      unwrap(
        api.GET('/api/projects/{projectId}/events', {
          params: { path: { projectId }, query: { ...filters, cursor, limit } },
        }),
      ),
    placeholderData: keepPreviousData,
  });
}

export function useEvent(eventId: string) {
  const projectId = useProjectId();
  return useQuery({
    queryKey: qk.event(projectId, eventId),
    queryFn: async () =>
      (
        await unwrap(
          api.GET('/api/projects/{projectId}/events/{eventId}', {
            params: { path: { projectId, eventId } },
          }),
        )
      ).event,
  });
}

export function useResendEvent(eventId: string) {
  const projectId = useProjectId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (endpointId: string) =>
      (
        await unwrap(
          api.POST('/api/projects/{projectId}/events/{eventId}/resend', {
            params: { path: { projectId, eventId } },
            body: { endpointId },
          }),
        )
      ).delivery,
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.logs(projectId) }),
  });
}
