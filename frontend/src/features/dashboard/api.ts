import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useProjectId } from '@/features/projects/api';
import { api, unwrap } from '@/lib/api';
import { qk } from '@/lib/query-keys';

export type Range = '24h' | '7d' | '30d';

export function useStats(range: Range) {
  const projectId = useProjectId();
  return useQuery({
    queryKey: qk.stats(projectId, range),
    queryFn: () =>
      unwrap(
        api.GET('/api/projects/{projectId}/stats', {
          params: { path: { projectId }, query: { range } },
        }),
      ),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });
}
