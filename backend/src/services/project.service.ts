import { Types } from 'mongoose';
import { ApiKey } from '../models/api-key.js';
import { EventType } from '../models/event-type.js';
import { Endpoint } from '../models/endpoint.js';
import { Delivery, DeliveryAttempt, Event } from '../models/event.js';
import { Project } from '../models/project.js';
import { notFound } from '../lib/errors.js';

const DAY = 86_400_000;

export const serializeProject = (p: InstanceType<typeof Project>) => ({
  id: p.id as string,
  name: p.name,
  settings: {
    maxAttempts: p.settings.maxAttempts,
    retentionDays: p.settings.retentionDays,
    autoDisableThreshold: p.settings.autoDisableThreshold,
    autoDisableWindowHours: p.settings.autoDisableWindowHours,
  },
  createdAt: p.createdAt.toISOString(),
});

/** Returns the project only if `userId` owns it; otherwise 404 (never reveals other users' ids). */
export async function getOwnedProject(projectId: string, userId: string) {
  const project = await Project.findOne({ _id: projectId, ownerId: userId });
  if (!project) throw notFound('Project');
  return project;
}

/** For callers that already passed the ownership check (e.g. behind requireProject). */
export async function getOwnedProjectById(projectId: string) {
  const project = await Project.findById(projectId);
  if (!project) throw notFound('Project');
  return project;
}

export const listProjects = async (userId: string) =>
  (await Project.find({ ownerId: userId }).sort({ createdAt: 1 })).map(serializeProject);

export async function createProject(userId: string, name: string) {
  return serializeProject(await Project.create({ name, ownerId: userId }));
}

export async function updateProject(
  project: InstanceType<typeof Project>,
  patch: { name?: string; settings?: Partial<InstanceType<typeof Project>['settings']> },
) {
  const retentionBefore = project.settings.retentionDays;
  if (patch.name) project.name = patch.name;
  for (const [k, v] of Object.entries(patch.settings ?? {})) {
    project.set(`settings.${k}`, v);
  }
  await project.save();
  if (project.settings.retentionDays !== retentionBefore) await applyRetention(project);
  return serializeProject(project);
}

/** TTL indexes can't read the project's setting, so each record carries its own expiresAt. */
async function applyRetention(project: InstanceType<typeof Project>) {
  const ms = project.settings.retentionDays * DAY;
  const pipeline = [{ $set: { expiresAt: { $add: ['$createdAt', ms] } } }];
  await Promise.all(
    [Event, Delivery, DeliveryAttempt].map((m) =>
      // Models share the same shape for this update; the cast keeps Mongoose's overloads happy.
      (m as typeof Event).updateMany({ projectId: project._id }, pipeline, {
        updatePipeline: true,
      }),
    ),
  );
}

export const retentionExpiry = (
  project: { settings: { retentionDays: number } },
  from = Date.now(),
) => new Date(from + project.settings.retentionDays * DAY);

/** Deletes a project and everything that belongs to it. */
export async function purgeProject(projectId: Types.ObjectId | string): Promise<void> {
  const id = new Types.ObjectId(projectId);
  await Promise.all([
    ApiKey.deleteMany({ projectId: id }),
    EventType.deleteMany({ projectId: id }),
    Endpoint.deleteMany({ projectId: id }),
    Event.deleteMany({ projectId: id }),
    Delivery.deleteMany({ projectId: id }),
    DeliveryAttempt.deleteMany({ projectId: id }),
  ]);
  await Project.deleteOne({ _id: id });
}
