import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useProjectId } from '@/features/projects/api';
import { api, unwrap } from '@/lib/api';
import { qk } from '@/lib/query-keys';

export function useApiKeys() {
  const projectId = useProjectId();
  return useQuery({
    queryKey: qk.apiKeys(projectId),
    queryFn: async () =>
      (
        await unwrap(
          api.GET('/api/projects/{projectId}/api-keys', { params: { path: { projectId } } }),
        )
      ).apiKeys,
  });
}

export function useCreateApiKey() {
  const projectId = useProjectId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: { name: string }) =>
      (
        await unwrap(
          api.POST('/api/projects/{projectId}/api-keys', { params: { path: { projectId } }, body }),
        )
      ).apiKey,
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.apiKeys(projectId) }),
  });
}

export function useRevokeApiKey() {
  const projectId = useProjectId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (keyId: string) =>
      unwrap(
        api.DELETE('/api/projects/{projectId}/api-keys/{keyId}', {
          params: { path: { projectId, keyId } },
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.apiKeys(projectId) }),
  });
}
