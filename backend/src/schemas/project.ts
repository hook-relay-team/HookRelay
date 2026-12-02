import { z } from './zod.js';

export const projectSettings = z
  .object({
    maxAttempts: z.number().int().min(1).max(8),
    retentionDays: z.number().int().min(1).max(365),
    autoDisableThreshold: z.number().int().min(1).max(1000),
    autoDisableWindowHours: z.number().int().min(1).max(720),
  })
  .openapi('ProjectSettings');

export const createProjectBody = z
  .object({ name: z.string().trim().min(1).max(100) })
  .openapi('CreateProjectBody');

export const updateProjectBody = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    settings: projectSettings.partial().optional(),
  })
  .openapi('UpdateProjectBody');

export const projectResponse = z
  .object({
    id: z.string(),
    name: z.string(),
    settings: projectSettings,
    createdAt: z.string(),
  })
  .openapi('Project');
