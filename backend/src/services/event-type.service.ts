import { EventType } from '../models/event-type.js';
import { conflict, notFound } from '../lib/errors.js';

const serialize = (t: InstanceType<typeof EventType>) => ({
  id: t.id as string,
  name: t.name,
  description: t.description,
  examplePayload: (t.examplePayload as Record<string, unknown> | null | undefined) ?? null,
  archived: t.archived,
  createdAt: t.createdAt.toISOString(),
});

export const listEventTypes = async (projectId: string) =>
  (await EventType.find({ projectId }).sort({ name: 1 })).map(serialize);

export async function createEventType(
  projectId: string,
  input: { name: string; description?: string; examplePayload?: Record<string, unknown> },
) {
  if (await EventType.exists({ projectId, name: input.name })) {
    throw conflict(`Event type "${input.name}" already exists`);
  }
  return serialize(await EventType.create({ projectId, ...input }));
}

export async function updateEventType(
  projectId: string,
  id: string,
  patch: {
    description?: string;
    examplePayload?: Record<string, unknown> | null;
    archived?: boolean;
  },
) {
  const doc = await EventType.findOneAndUpdate({ _id: id, projectId }, patch, {
    returnDocument: 'after',
  });
  if (!doc) throw notFound('Event type');
  return serialize(doc);
}

export async function deleteEventType(projectId: string, id: string) {
  if (!(await EventType.findOneAndDelete({ _id: id, projectId }))) throw notFound('Event type');
}
