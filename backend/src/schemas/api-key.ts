import { z } from './zod.js';

export const createApiKeyBody = z
  .object({ name: z.string().trim().min(1).max(100) })
  .openapi('CreateApiKeyBody');

export const apiKeyResponse = z
  .object({
    id: z.string(),
    name: z.string(),
    prefix: z.string(),
    lastUsedAt: z.string().nullable(),
    revokedAt: z.string().nullable(),
    createdAt: z.string(),
  })
  .openapi('ApiKey');

export const createdApiKeyResponse = apiKeyResponse
  .extend({ key: z.string().openapi({ description: 'Full key, shown only once' }) })
  .openapi('CreatedApiKey');
