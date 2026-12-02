import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const generateSecret = () => `whsec_${randomBytes(24).toString('base64')}`;

/** Standard Webhooks key: the base64 part after `whsec_` is the raw HMAC key. */
function rawKey(secret: string): Buffer {
  return Buffer.from(secret.startsWith('whsec_') ? secret.slice(6) : secret, 'base64');
}

export function sign(secret: string, id: string, timestamp: number, body: string): string {
  const mac = createHmac('sha256', rawKey(secret))
    .update(`${id}.${timestamp}.${body}`)
    .digest('base64');
  return `v1,${mac}`;
}

/** One signature per active secret, space-separated (current first, then previous). */
export function signatureHeader(secrets: string[], id: string, timestamp: number, body: string) {
  return secrets.map((s) => sign(s, id, timestamp, body)).join(' ');
}

export function verify(
  secrets: string[],
  headers: { id: string; timestamp: string; signature: string },
  body: string,
  toleranceSec = 300,
  now = Date.now(),
): boolean {
  const ts = Number(headers.timestamp);
  if (!Number.isFinite(ts) || Math.abs(now / 1000 - ts) > toleranceSec) return false;
  const given = headers.signature.split(' ');
  return secrets.some((s) => {
    const expected = Buffer.from(sign(s, headers.id, ts, body));
    return given.some((g) => {
      const gb = Buffer.from(g);
      return gb.length === expected.length && timingSafeEqual(gb, expected);
    });
  });
}
