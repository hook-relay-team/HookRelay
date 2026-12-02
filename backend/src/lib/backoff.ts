/**
 * Delay after the Nth failed attempt. Attempt 1 is the immediate first try, so the retries wait:
 * 5s, 5m, 30m, 2h, 5h, 10h, 10h (8 attempts in total with the default policy).
 */
const SCHEDULE_MS = [5_000, 300_000, 1_800_000, 7_200_000, 18_000_000, 36_000_000, 36_000_000];
const MAX_RETRY_AFTER_MS = 24 * 3_600_000;

/**
 * Delay before the next attempt after `failedAttempts` (>= 1) failures. Applies +/-20% jitter;
 * a Retry-After from the receiver acts as a floor (capped at 24h so one header can't park a
 * delivery forever).
 */
export function nextDelayMs(
  failedAttempts: number,
  retryAfterMs?: number,
  rand: () => number = Math.random,
): number {
  const base = SCHEDULE_MS[Math.min(Math.max(failedAttempts, 1) - 1, SCHEDULE_MS.length - 1)] ?? 0;
  const jittered = Math.round(base * (0.8 + rand() * 0.4));
  return Math.max(jittered, Math.min(retryAfterMs ?? 0, MAX_RETRY_AFTER_MS));
}

export function parseRetryAfter(
  value: string | null | undefined,
  now = Date.now(),
): number | undefined {
  if (!value) return undefined;
  const secs = Number(value);
  if (Number.isFinite(secs)) return Math.max(0, secs * 1000);
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, date - now);
}
