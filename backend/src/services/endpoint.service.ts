import { randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import { env } from '../config/env.js';
import { decrypt, encrypt } from '../lib/crypto.js';
import { badRequest, notFound } from '../lib/errors.js';
import { sendWebhook } from '../lib/http-delivery.js';
import { generateSecret } from '../lib/signing.js';
import { assertUrlAllowed, isBlockedIp, SsrfError } from '../lib/ssrf-guard.js';
import { Endpoint } from '../models/endpoint.js';
import { Delivery } from '../models/event.js';

type EndpointDoc = InstanceType<typeof Endpoint>;
const GRACE_MS = 24 * 3_600_000;

export const serializeEndpoint = (e: EndpointDoc) => ({
  id: e.id as string,
  url: e.url,
  description: e.description,
  eventTypes: e.eventTypes,
  enabled: e.enabled,
  headers: e.headers.map((h) => ({ key: h.key ?? '', value: h.value ?? '' })),
  timeoutMs: e.timeoutMs,
  rateLimitPerSec: e.rateLimitPerSec,
  consecutiveFailures: e.consecutiveFailures,
  disabledReason: e.disabledReason ?? null,
  disabledAt: e.disabledAt?.toISOString() ?? null,
  hasPreviousSecret: previousActive(e),
  previousSecretExpiresAt: previousActive(e)
    ? (e.previousSecretExpiresAt?.toISOString() ?? null)
    : null,
  createdAt: e.createdAt.toISOString(),
});

const previousActive = (e: EndpointDoc) =>
  !!e.previousSecret && !!e.previousSecretExpiresAt && e.previousSecretExpiresAt > new Date();

/** Plaintext secrets that are valid right now: current first, then the previous one during grace. */
export const activeSecrets = (e: EndpointDoc): string[] => {
  const secrets = [decrypt(e.secret)];
  if (previousActive(e) && e.previousSecret) secrets.push(decrypt(e.previousSecret));
  return secrets;
};

/** Rejects non-https URLs (unless private targets are allowed) and literal private IPs. */
function checkUrl(url: string) {
  try {
    const u = assertUrlAllowed(url);
    const host = u.hostname.replace(/^\[|\]$/g, '');
    if (!env.ALLOW_PRIVATE_TARGETS && isIP(host) && isBlockedIp(host)) {
      throw new SsrfError('URL points to a private or reserved address');
    }
  } catch (err) {
    if (err instanceof SsrfError)
      throw badRequest(err.message, [{ in: 'body', path: 'url', message: err.message }]);
    throw err;
  }
}

export async function getEndpoint(projectId: string, id: string) {
  const doc = await Endpoint.findOne({ _id: id, projectId });
  if (!doc) throw notFound('Endpoint');
  return doc;
}

export const listEndpoints = async (projectId: string) =>
  (await Endpoint.find({ projectId }).sort({ createdAt: -1 })).map(serializeEndpoint);

export async function createEndpoint(
  projectId: string,
  input: {
    url: string;
    description?: string;
    eventTypes?: string[];
    enabled?: boolean;
    headers?: { key: string; value: string }[];
    timeoutMs?: number;
    rateLimitPerSec?: number;
  },
) {
  checkUrl(input.url);
  const secret = generateSecret();
  const doc = await Endpoint.create({ projectId, ...input, secret: encrypt(secret) });
  return { ...serializeEndpoint(doc), secret };
}

export async function updateEndpoint(
  projectId: string,
  id: string,
  patch: Partial<Parameters<typeof createEndpoint>[1]>,
) {
  if (patch.url) checkUrl(patch.url);
  const doc = await getEndpoint(projectId, id);
  doc.set(patch);
  if (patch.enabled === true) {
    // Re-enabling clears the auto-disable state so the failure counters start fresh.
    doc.set({
      disabledReason: undefined,
      disabledAt: undefined,
      consecutiveFailures: 0,
      firstFailureAt: undefined,
    });
  }
  await doc.save();
  return serializeEndpoint(doc);
}

/** PUT semantics: the body is the whole configuration, so anything omitted goes back to its default. */
export const replaceEndpoint = (
  projectId: string,
  id: string,
  input: Parameters<typeof createEndpoint>[1],
) =>
  updateEndpoint(projectId, id, {
    description: '',
    eventTypes: [],
    enabled: true,
    headers: [],
    timeoutMs: 15_000,
    rateLimitPerSec: 10,
    ...input,
  });

export async function deleteEndpoint(projectId: string, id: string) {
  const doc = await getEndpoint(projectId, id);
  await doc.deleteOne();
  // Pending deliveries to a deleted endpoint can never succeed; the worker also skips them.
  await Delivery.updateMany(
    { endpointId: doc._id, status: { $in: ['pending', 'retrying', 'delivering'] } },
    { status: 'dead', lastError: 'Endpoint deleted', completedAt: new Date() },
  );
}

export async function revealSecret(projectId: string, id: string) {
  const doc = await getEndpoint(projectId, id);
  const [secret, previousSecret] = activeSecrets(doc);
  return { secret: secret as string, previousSecret: previousSecret ?? null };
}

/** New secret now; the old one keeps signing alongside it for 24h so receivers can switch over. */
export async function rotateSecret(projectId: string, id: string) {
  const doc = await getEndpoint(projectId, id);
  doc.previousSecret = doc.secret;
  doc.previousSecretExpiresAt = new Date(Date.now() + GRACE_MS);
  doc.secret = encrypt(generateSecret());
  await doc.save();
  return { endpoint: serializeEndpoint(doc), ...(await revealSecret(projectId, id)) };
}

/** Sends a sample event once, synchronously, and reports the outcome. Not stored as a delivery. */
export async function sendTestEvent(
  projectId: string,
  id: string,
  input: { eventType?: string; payload?: Record<string, unknown> },
) {
  const doc = await getEndpoint(projectId, id);
  const eventType = input.eventType ?? 'endpoint.test';
  const body = JSON.stringify({
    type: eventType,
    timestamp: new Date().toISOString(),
    data: input.payload ?? { message: 'This is a test event from HookRelay.' },
  });
  const r = await sendWebhook({
    url: doc.url,
    secrets: activeSecrets(doc),
    customHeaders: doc.headers.map((h) => ({ key: h.key ?? '', value: h.value ?? '' })),
    timeoutMs: doc.timeoutMs,
    messageId: `msg_test_${randomUUID()}`,
    body,
  });
  return {
    success: r.success,
    status: r.responseStatus ?? null,
    durationMs: r.durationMs,
    responseBody: r.responseBody ?? null,
    error: r.error ?? null,
  };
}
