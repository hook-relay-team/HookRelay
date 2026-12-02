const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 31_536_000],
  ['month', 2_592_000],
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60],
  ['second', 1],
];

/** "3 minutes ago" / "in 2 hours". Pair with `formatDateTime` in a tooltip for the exact time. */
export function relativeTime(input: string | Date | null | undefined, now = Date.now()): string {
  if (!input) return '–';
  const diffSec = Math.round((new Date(input).getTime() - now) / 1000);
  if (Math.abs(diffSec) < 5) return 'just now';
  for (const [unit, secs] of UNITS) {
    if (Math.abs(diffSec) >= secs) return rtf.format(Math.round(diffSec / secs), unit);
  }
  return 'just now';
}

export function formatDateTime(input: string | Date | null | undefined): string {
  if (!input) return '–';
  return new Intl.DateTimeFormat('en', {
    dateStyle: 'medium',
    timeStyle: 'medium',
  }).format(new Date(input));
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms == null) return '–';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1)} s`;
}

export const formatNumber = (n: number | null | undefined) =>
  n == null
    ? '–'
    : new Intl.NumberFormat('en', { notation: n >= 100_000 ? 'compact' : 'standard' }).format(n);

/** Takes a 0..1 ratio. */
export const formatPercent = (ratio: number | null | undefined, digits = 1) =>
  ratio == null ? '–' : `${(ratio * 100).toFixed(digits).replace(/\.0+$/, '')}%`;

export function truncateMiddle(s: string, keep = 6): string {
  return s.length <= keep * 2 + 1 ? s : `${s.slice(0, keep)}…${s.slice(-keep)}`;
}
