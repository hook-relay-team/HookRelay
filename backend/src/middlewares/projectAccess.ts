import type { RequestHandler } from 'express';
import { getOwnedProject } from '../services/project.service.js';

/** For routes under /projects/:projectId. Ownership check on every request, so no IDOR. */
export const requireProject: RequestHandler = async (req, _res, next) => {
  const project = await getOwnedProject(req.params.projectId as string, req.userId as string);
  req.projectId = project.id as string;
  next();
};
