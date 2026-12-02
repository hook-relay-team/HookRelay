import { ApiKey } from '../models/api-key.js';
import { randomToken, sha256 } from '../lib/crypto.js';
import { notFound } from '../lib/errors.js';

const serialize = (k: InstanceType<typeof ApiKey>) => ({
  id: k.id as string,
  name: k.name,
  prefix: k.prefix,
  lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
  revokedAt: k.revokedAt?.toISOString() ?? null,
  createdAt: k.createdAt.toISOString(),
});

export const listApiKeys = async (projectId: string) =>
  (await ApiKey.find({ projectId }).sort({ createdAt: -1 })).map(serialize);

export async function createApiKey(projectId: string, name: string) {
  const key = `hr_live_${randomToken(24)}`;
  const doc = await ApiKey.create({
    projectId,
    name,
    prefix: key.slice(0, 12), // "hr_live_" + 4 chars, safe to display
    keyHash: sha256(key),
  });
  return { ...serialize(doc), key };
}

export async function revokeApiKey(projectId: string, keyId: string) {
  const doc = await ApiKey.findOneAndUpdate(
    { _id: keyId, projectId, revokedAt: null },
    { revokedAt: new Date() },
    { returnDocument: 'after' },
  );
  if (!doc) throw notFound('API key');
  return serialize(doc);
}
