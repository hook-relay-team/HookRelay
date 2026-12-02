import { z } from './zod.js';

export const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid id');
export const projectParams = z.object({ projectId: objectId });
export const idParams = (name: string) => z.object({ projectId: objectId, [name]: objectId });

export const eventTypeName = z
  .string()
  .regex(/^[a-zA-Z0-9_.:-]{1,128}$/, 'Use letters, digits and . _ : - (max 128)');
