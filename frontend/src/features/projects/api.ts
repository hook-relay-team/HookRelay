import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'react-router';
import { api, unwrap } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import type { Project } from '@/types';

export function useProjects() {
  return useQuery({
    queryKey: qk.projects,
    queryFn: async () => (await unwrap(api.GET('/api/projects'))).projects,
  });
}

type UpdateBody = NonNullable<
  import('@/types/api').paths['/api/projects/{projectId}']['patch']['requestBody']
>['content']['application/json'];

export function useUpdateProject() {
  const projectId = useProjectId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: UpdateBody) =>
      (
        await unwrap(
          api.PATCH('/api/projects/{projectId}', { params: { path: { projectId } }, body }),
        )
      ).project,
    onSuccess: (project) =>
      qc.setQueryData<Project[]>(qk.projects, (old) =>
        old?.map((p) => (p.id === project.id ? project : p)),
      ),
  });
}

export function useDeleteProject() {
  const projectId = useProjectId();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      unwrap(api.DELETE('/api/projects/{projectId}', { params: { path: { projectId } } })),
    onSuccess: () => {
      qc.removeQueries({ queryKey: qk.project(projectId) });
      qc.setQueryData<Project[]>(qk.projects, (old) => old?.filter((p) => p.id !== projectId));
    },
  });
}

export function useCreateProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: { name: string }) =>
      (await unwrap(api.POST('/api/projects', { body }))).project,
    onSuccess: (project) => {
      qc.setQueryData<Project[]>(qk.projects, (old) => [...(old ?? []), project]);
    },
  });
}

/** The project in the URL (/p/:projectId/...). Only valid inside the project routes. */
export function useProjectId(): string {
  const { projectId } = useParams();
  if (!projectId) throw new Error('useProjectId used outside /p/:projectId');
  return projectId;
}

export function useCurrentProject(): Project {
  const id = useProjectId();
  const { data } = useProjects();
  const project = data?.find((p) => p.id === id);
  if (!project) throw new Error('Current project is not loaded');
  return project;
}
