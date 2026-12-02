import express from 'express';
import { verify } from '../lib/signing.js';

// Standalone on purpose: no env.ts import, so it starts without any server configuration.

export interface Received {
  at: string;
  path: string;
  query: Record<string, unknown>;
  headers: Record<string, string>;
  body: string;
  signature: 'valid' | 'invalid' | 'missing-secret';
  respondedWith: number;
}

/**
 * A tiny webhook receiver for local development and tests. Any path accepts POST.
 *
 * Query params steer the response (so you can force retries):
 *   status=500        respond with this status
 *   delay=3000        wait this many ms before responding
 *   failRate=0.5      fail (500) this fraction of requests at random
 *   retryAfter=30     add a Retry-After header (use with status=429 or 503)
 *   secret=whsec_...  signing secret(s), comma separated, to verify against (or MOCK_RECEIVER_SECRET)
 */
export function createMockReceiver(log: (line: string) => void = console.log) {
  const app = express();
  const received: Received[] = [];
  app.use(express.text({ type: '*/*', limit: '1mb' })); // raw body: signatures cover exact bytes

  app.get('/', (_req, res) => {
    res.json({ name: 'HookRelay mock receiver', received: received.length, see: '/received' });
  });
  app.get('/received', (_req, res) => {
    res.json({ received });
  });
  app.delete('/received', (_req, res) => {
    received.length = 0;
    res.status(204).end();
  });

  app.post('/{*path}', async (req, res) => {
    const q = req.query as Record<string, string | undefined>;
    const body = typeof req.body === 'string' ? req.body : '';
    const headers = Object.fromEntries(
      Object.entries(req.headers).map(([k, v]) => [k, Array.isArray(v) ? v.join(', ') : (v ?? '')]),
    );

    const secrets = (q.secret ?? process.env.MOCK_RECEIVER_SECRET ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const signature: Received['signature'] = !secrets.length
      ? 'missing-secret'
      : verify(
            secrets,
            {
              id: headers['webhook-id'] ?? '',
              timestamp: headers['webhook-timestamp'] ?? '',
              signature: headers['webhook-signature'] ?? '',
            },
            body,
          )
        ? 'valid'
        : 'invalid';

    if (q.delay) await new Promise((r) => setTimeout(r, Math.min(Number(q.delay) || 0, 120_000)));
    const random = q.failRate !== undefined && Math.random() < Number(q.failRate);
    const status = random ? 500 : Number(q.status) || 200;
    if (q.retryAfter) res.setHeader('Retry-After', q.retryAfter);

    const entry: Received = {
      at: new Date().toISOString(),
      path: req.path,
      query: req.query,
      headers,
      body,
      signature,
      respondedWith: status,
    };
    received.unshift(entry);
    received.length = Math.min(received.length, 100);
    log(
      `[mock-receiver] ${req.path} id=${headers['webhook-id'] ?? '-'} signature=${signature} -> ${status}`,
    );
    res.status(status).json({ ok: status < 400, signature });
  });

  return app;
}
