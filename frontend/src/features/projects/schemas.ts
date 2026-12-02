import { z } from 'zod';

export const projectNameSchema = z.object({
  name: z.string().trim().min(1, 'Give the project a name').max(100, 'Use at most 100 characters'),
});
export type ProjectNameValues = z.infer<typeof projectNameSchema>;
