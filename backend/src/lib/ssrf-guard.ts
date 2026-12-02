import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { env } from '../config/env.js';

export class SsrfError extends Error {}

function ipv4Blocked(ip: string): boolean {
  const [a = 0, b = 0] = ip.split('.').map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) || // link-local, includes cloud metadata 169.254.169.254
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

export function isBlockedIp(ip: string): boolean {
  if (isIP(ip) === 4) return ipv4Blocked(ip);
  const v6 = ip.toLowerCase();
  const mapped = v6.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped?.[1]) return ipv4Blocked(mapped[1]);
  return (
    v6 === '::' ||
    v6 === '::1' ||
    /^fe[89ab]/.test(v6) || // link-local fe80::/10
    /^f[cd]/.test(v6) // unique local fc00::/7
  );
}

/** Static URL checks (scheme, credentials). Also used when saving an endpoint. */
export function assertUrlAllowed(raw: string, allowPrivate = env.ALLOW_PRIVATE_TARGETS): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new SsrfError('Invalid URL');
  }
  if (url.protocol !== 'https:' && !(allowPrivate && url.protocol === 'http:')) {
    throw new SsrfError('URL must use https');
  }
  if (url.username || url.password) throw new SsrfError('URL must not contain credentials');
  return url;
}

/**
 * Resolve DNS and reject blocked addresses. Returns the pinned IP so the caller connects to
 * exactly the address that was checked (prevents DNS rebinding between check and connect).
 */
export async function resolveSafe(
  raw: string,
  allowPrivate = env.ALLOW_PRIVATE_TARGETS,
): Promise<{ url: URL; address: string; family: 4 | 6 }> {
  const url = assertUrlAllowed(raw, allowPrivate);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const ipFamily = isIP(host);
  const addrs = ipFamily
    ? [{ address: host, family: ipFamily }]
    : await lookup(host, { all: true, verbatim: true });
  const first = addrs[0];
  if (!first) throw new SsrfError(`DNS resolution failed for ${host}`);
  if (!allowPrivate) {
    for (const a of addrs) {
      if (isBlockedIp(a.address)) {
        throw new SsrfError(`Target resolves to a blocked address (${a.address})`);
      }
    }
  }
  return { url, address: first.address, family: first.family as 4 | 6 };
}
