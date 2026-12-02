import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useProjectId } from '@/features/projects/api';
import { api, unwrap } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import type { DeliveryStatus } from '@/types';

export interface DeliveryFilters {
  status?: DeliveryStatus;
  endpointId?: string;
  eventType?: string;
  eventId?: string;
  from?: string;
  to?: string;
}

const ACTIVE: DeliveryStatus[] = ['pending', 'delivering', 'retrying'];
export const isActive = (s: DeliveryStatus) => ACTIVE.includes(s);

export function useDeliveries(filters: DeliveryFilters, cursor?: string, limit = 25) {
  const projectId = useProjectId();
  return useQuery({
    queryKey: qk.deliveries(projectId, { ...filters, cursor, limit }),
    queryFn: () =>
      unwrap(
        api.GET('/api/projects/{projectId}/deliveries', {
          params: { path: { projectId }, query: { ...filters, cursor, limit } },
        }),
      ),
    placeholderData: keepPreviousData,
  });
}

export function useDelivery(deliveryId: string) {
  const projectId = useProjectId();
  return useQuery({
    queryKey: qk.delivery(projectId, deliveryId),
    queryFn: async () =>
      (
        await unwrap(
          api.GET('/api/projects/{projectId}/deliveries/{deliveryId}', {
            params: { path: { projectId, deliveryId } },
          }),
        )
      ).delivery,
    // Watch a delivery that is still in flight, so a retry shows its result without a reload.
    refetchInterval: (q) => (q.state.data && isActive(q.state.data.status) ? 4000 : false),
  });
}

export function useRetryDelivery() {
  const projectId = useProjectId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (deliveryId: string) =>
      (
        await unwrap(
          api.POST('/api/projects/{projectId}/deliveries/{deliveryId}/retry', {
            params: { path: { projectId, deliveryId } },
          }),
        )
      ).delivery,
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.logs(projectId) }),
  });
}

export interface ReplayFilter {
  status?: 'failed' | 'dead';
  endpointId?: string;
  eventType?: string;
  from?: string;
  to?: string;
}

export function useBulkReplay() {
  const projectId = useProjectId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (filter: ReplayFilter) =>
      unwrap(
        api.POST('/api/projects/{projectId}/deliveries/replay', {
          params: { path: { projectId } },
          body: { filter, limit: 500 },
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.logs(projectId) }),
  });
}
