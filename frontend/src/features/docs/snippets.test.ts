/// <reference types="node" />
import nodeCrypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { GO_VERIFY, NODE_VERIFY, PYTHON_VERIFY, verifyTabs } from './snippets';

// The Node snippet is what users copy, so run exactly that text against the Standard Webhooks
// signing scheme (HMAC-SHA256 over "id.timestamp.body", key = base64-decoded secret).
const source = NODE_VERIFY.replace(/^import crypto.*$/m, '').replace('export function', 'function');
const verify = new Function('crypto', 'Buffer', `${source}\nreturn verifyWebhook;`)(
  nodeCrypto,
  Buffer,
) as (secret: string, headers: Record<string, string>, body: string) => void;

const secret = () => `whsec_${nodeCrypto.randomBytes(24).toString('base64')}`;
const sign = (s: string, id: string, ts: number, body: string) =>
  `v1,${nodeCrypto
    .createHmac('sha256', Buffer.from(s.slice(6), 'base64'))
    .update(`${id}.${ts}.${body}`)
    .digest('base64')}`;

const body = '{"id":"evt_1","type":"invoice.paid","data":{"amount":4900}}';
const now = () => Math.floor(Date.now() / 1000);
const headers = (secrets: string[], ts = now()) => ({
  'webhook-id': 'msg_1',
  'webhook-timestamp': String(ts),
  'webhook-signature': secrets.map((s) => sign(s, 'msg_1', ts, body)).join(' '),
});

describe('signature verification snippet (Node)', () => {
  it('accepts a valid signature', () => {
    const s = secret();
    expect(() => verify(s, headers([s]), body)).not.toThrow();
  });

  it('accepts either secret while a rotation is in its grace period', () => {
    const [current, previous] = [secret(), secret()];
    const h = headers([current, previous]);
    expect(() => verify(current, h, body)).not.toThrow();
    expect(() => verify(previous, h, body)).not.toThrow();
  });

  it('rejects the wrong secret and a tampered body', () => {
    const s = secret();
    expect(() => verify(secret(), headers([s]), body)).toThrow('Invalid signature');
    expect(() => verify(s, headers([s]), `${body} `)).toThrow('Invalid signature');
  });

  it('rejects stale and future timestamps (replay protection)', () => {
    const s = secret();
    expect(() => verify(s, headers([s], now() - 600), body)).toThrow('Timestamp outside tolerance');
    expect(() => verify(s, headers([s], now() + 600), body)).toThrow('Timestamp outside tolerance');
    expect(() => verify(s, headers([s], now() - 240), body)).not.toThrow(); // within 5 minutes
  });

  it('rejects requests missing the headers', () => {
    expect(() => verify(secret(), { 'webhook-id': 'x' }, body)).toThrow('Missing webhook headers');
  });
});

describe('verification snippets in other languages', () => {
  it('all state the same rules: 5 minute tolerance, constant-time compare, rotation', () => {
    for (const code of [NODE_VERIFY, PYTHON_VERIFY, GO_VERIFY]) {
      expect(code).toMatch(/5 \* 60|5 \* time\.Minute/);
      expect(code).toMatch(/timingSafeEqual|compare_digest|hmac\.Equal/);
      expect(code).toMatch(/whsec_/);
      expect(code).toMatch(/v1/);
    }
    expect(verifyTabs.map((t) => t.id)).toEqual(['node', 'python', 'go']);
  });
});
