import { describe, expect, it } from 'vitest';
import { generateSecret, sign, signatureHeader, verify } from '../src/lib/signing.js';
import { nextDelayMs, parseRetryAfter } from '../src/lib/backoff.js';
import { assertUrlAllowed, isBlockedIp, resolveSafe } from '../src/lib/ssrf-guard.js';
import { decrypt, encrypt } from '../src/lib/crypto.js';

describe('signing', () => {
  const body = '{"a":1}';
  const ts = Math.floor(Date.now() / 1000);

  it('produces a v1 signature that verifies', () => {
    const s = generateSecret();
    const sig = sign(s, 'msg_1', ts, body);
    expect(sig.startsWith('v1,')).toBe(true);
    expect(verify([s], { id: 'msg_1', timestamp: String(ts), signature: sig }, body)).toBe(true);
  });

  it('sends both signatures during rotation and either secret verifies', () => {
    const [cur, prev] = [generateSecret(), generateSecret()];
    const header = signatureHeader([cur, prev], 'msg_1', ts, body);
    expect(header.split(' ')).toHaveLength(2);
    const h = { id: 'msg_1', timestamp: String(ts), signature: header };
    expect(verify([cur], h, body)).toBe(true);
    expect(verify([prev], h, body)).toBe(true);
    expect(verify([generateSecret()], h, body)).toBe(false);
  });

  it('rejects tampered bodies and stale timestamps', () => {
    const s = generateSecret();
    const sig = sign(s, 'm', ts, body);
    expect(verify([s], { id: 'm', timestamp: String(ts), signature: sig }, body + 'x')).toBe(false);
    const old = ts - 600;
    const oldSig = sign(s, 'm', old, body);
    expect(verify([s], { id: 'm', timestamp: String(old), signature: oldSig }, body)).toBe(false);
  });
});

describe('backoff', () => {
  const mid = () => 0.5; // jitter factor 1.0
  it('follows the schedule', () => {
    const delays = [1, 2, 3, 4, 5, 6, 7].map((n) => nextDelayMs(n, undefined, mid));
    expect(delays).toEqual([
      5_000, 300_000, 1_800_000, 7_200_000, 18_000_000, 36_000_000, 36_000_000,
    ]);
    expect(nextDelayMs(20, undefined, mid)).toBe(36_000_000);
  });
  it('keeps jitter within +/-20%', () => {
    expect(nextDelayMs(1, undefined, () => 0)).toBe(4_000);
    expect(nextDelayMs(1, undefined, () => 1)).toBe(6_000);
  });
  it('honours Retry-After as a floor, capped at 24h', () => {
    expect(nextDelayMs(1, 60_000, mid)).toBe(60_000);
    expect(nextDelayMs(1, 1e12, mid)).toBe(24 * 3_600_000);
    expect(parseRetryAfter('30')).toBe(30_000);
    expect(parseRetryAfter('garbage')).toBeUndefined();
  });
});

describe('ssrf guard', () => {
  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '192.168.0.5',
    '172.20.0.1',
    '169.254.169.254',
    '::1',
    'fe80::1',
    '::ffff:10.0.0.1',
  ])('blocks %s', (ip) => expect(isBlockedIp(ip)).toBe(true));
  it.each(['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111'])('allows %s', (ip) =>
    expect(isBlockedIp(ip)).toBe(false),
  );
  it('requires https unless private targets are allowed', () => {
    expect(() => assertUrlAllowed('http://example.com', false)).toThrow();
    expect(() => assertUrlAllowed('http://localhost:4100', true)).not.toThrow();
    expect(() => assertUrlAllowed('https://u:p@example.com', false)).toThrow();
  });
  it('rejects a literal private IP target', async () => {
    await expect(resolveSafe('https://127.0.0.1/hook', false)).rejects.toThrow(/blocked/);
    await expect(resolveSafe('https://169.254.169.254/', false)).rejects.toThrow(/blocked/);
  });
});

describe('crypto', () => {
  it('round-trips and rejects tampering', () => {
    const blob = encrypt('whsec_abc');
    expect(decrypt(blob)).toBe('whsec_abc');
    const bad = Buffer.from(blob, 'base64');
    bad[bad.length - 1] = (bad[bad.length - 1] ?? 0) ^ 1;
    expect(() => decrypt(bad.toString('base64'))).toThrow();
  });
});
