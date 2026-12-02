import { Agent, request } from 'undici';
import { parseRetryAfter } from './backoff.js';
import { resolveSafe, SsrfError } from './ssrf-guard.js';
import { signatureHeader } from './signing.js';

export const MAX_RESPONSE_BYTES = 10 * 1024;
// Headers a customer must not override: they carry the signature or define the framing.
const RESERVED = new Set([
  'content-type',
  'content-length',
  'host',
  'user-agent',
  'webhook-id',
  'webhook-timestamp',
  'webhook-signature',
]);

export interface AttemptResult {
  requestHeaders: Record<string, string>;
  requestBody: string;
  responseStatus?: number;
  responseHeaders?: Record<string, string>;
  responseBody?: string;
  durationMs: number;
  error?: { type: string; message: string };
  retryAfterMs?: number;
  /** 2xx */
  success: boolean;
}

export interface SendInput {
  url: string;
  /** Active signing secrets, current first. */
  secrets: string[];
  customHeaders?: { key: string; value: string }[];
  timeoutMs: number;
  /** Standard Webhooks message id (stable across retries of one delivery). */
  messageId: string;
  body: string;
  allowPrivate?: boolean;
}

export function classifyError(err: unknown): { type: string; message: string } {
  if (err instanceof SsrfError) return { type: 'ssrf_blocked', message: err.message };
  const e = err as { code?: string; name?: string; message?: string; cause?: { code?: string } };
  const code = e.code ?? e.cause?.code ?? '';
  const message = e.message ?? String(err);
  if (e.name === 'TimeoutError' || e.name === 'AbortError' || /TIMEOUT/.test(code)) {
    return { type: 'timeout', message: 'Request timed out' };
  }
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return { type: 'dns', message };
  if (code === 'ECONNREFUSED') return { type: 'connection_refused', message };
  if (code === 'ECONNRESET' || code === 'UND_ERR_SOCKET')
    return { type: 'connection_reset', message };
  if (/CERT|SSL|TLS|SELF_SIGNED/.test(code)) return { type: 'tls', message };
  return { type: 'network', message };
}

async function readCapped(body: AsyncIterable<Uint8Array>, max: number): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of body) {
    chunks.push(Buffer.from(chunk));
    size += chunk.length;
    if (size >= max) break; // stop reading; the agent is closed afterwards
  }
  return Buffer.concat(chunks).subarray(0, max).toString('utf8');
}

/**
 * POSTs a signed webhook. DNS is resolved and checked first, and the connection is pinned to the
 * checked IP so a hostname cannot rebind to a private address in between. Redirects are not
 * followed. Never throws: failures are reported in the result.
 */
export async function sendWebhook(input: SendInput): Promise<AttemptResult> {
  const timestamp = Math.floor(Date.now() / 1000);
  const requestHeaders: Record<string, string> = {
    'content-type': 'application/json',
    'user-agent': 'HookRelay/1.0',
    'webhook-id': input.messageId,
    'webhook-timestamp': String(timestamp),
    'webhook-signature': signatureHeader(input.secrets, input.messageId, timestamp, input.body),
  };
  for (const { key, value } of input.customHeaders ?? []) {
    if (!RESERVED.has(key.toLowerCase())) requestHeaders[key] = value;
  }

  const started = Date.now();
  const base = { requestHeaders, requestBody: input.body };
  let agent: Agent | undefined;
  try {
    const { url, address, family } = await resolveSafe(input.url, input.allowPrivate);
    agent = new Agent({
      connect: {
        lookup: (_host, opts, cb) => {
          // Node may ask for all addresses or a single one depending on the caller.
          if ((opts as { all?: boolean }).all) {
            (cb as unknown as (e: null, a: { address: string; family: number }[]) => void)(null, [
              { address, family },
            ]);
          } else cb(null, address, family);
        },
      },
    });
    const res = await request(url, {
      method: 'POST',
      headers: requestHeaders,
      body: input.body,
      dispatcher: agent,
      signal: AbortSignal.timeout(input.timeoutMs),
    });
    const responseBody = await readCapped(res.body, MAX_RESPONSE_BYTES);
    const responseHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(res.headers)) {
      if (v !== undefined) responseHeaders[k] = Array.isArray(v) ? v.join(', ') : String(v);
    }
    const success = res.statusCode >= 200 && res.statusCode < 300;
    return {
      ...base,
      success,
      responseStatus: res.statusCode,
      responseHeaders,
      responseBody,
      durationMs: Date.now() - started,
      retryAfterMs:
        res.statusCode === 429 || res.statusCode === 503
          ? parseRetryAfter(responseHeaders['retry-after'])
          : undefined,
    };
  } catch (err) {
    return { ...base, success: false, durationMs: Date.now() - started, error: classifyError(err) };
  } finally {
    // destroy() (not close()) so a half-read body or hung socket cannot linger.
    void agent?.destroy();
  }
}
