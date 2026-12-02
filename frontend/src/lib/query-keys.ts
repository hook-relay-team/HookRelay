/** Every TanStack Query key lives here so invalidation is predictable and typo-proof. */
export const qk = {
  me: ['me'] as const,
  projects: ['projects'] as const,
  project: (projectId: string) => ['projects', projectId] as const,
  apiKeys: (projectId: string) => ['projects', projectId, 'api-keys'] as const,
  eventTypes: (projectId: string) => ['projects', projectId, 'event-types'] as const,
  endpoints: (projectId: string) => ['projects', projectId, 'endpoints'] as const,
  endpoint: (projectId: string, endpointId: string) =>
    ['projects', projectId, 'endpoints', endpointId] as const,
  endpointSecret: (projectId: string, endpointId: string) =>
    ['projects', projectId, 'endpoints', endpointId, 'secret'] as const,
  endpointStats: (projectId: string, endpointId: string) =>
    ['projects', projectId, 'endpoints', endpointId, 'stats'] as const,
  events: (projectId: string, filters?: object) =>
    ['projects', projectId, 'events', filters ?? {}] as const,
  event: (projectId: string, eventId: string) =>
    ['projects', projectId, 'events', 'detail', eventId] as const,
  deliveries: (projectId: string, filters?: object) =>
    ['projects', projectId, 'deliveries', filters ?? {}] as const,
  delivery: (projectId: string, deliveryId: string) =>
    ['projects', projectId, 'deliveries', 'detail', deliveryId] as const,
  stats: (projectId: string, range: string) => ['projects', projectId, 'stats', range] as const,
  /** Prefixes for broad invalidation after replay/retry. */
  logs: (projectId: string) => ['projects', projectId] as const,
};
