import { describe, expect, it } from 'vitest';
import { formatDuration, formatPercent, relativeTime, truncateMiddle } from './format';

describe('format', () => {
  const now = Date.parse('2026-01-01T12:00:00Z');
  it('describes times relative to now, past and future', () => {
    expect(relativeTime('2026-01-01T11:57:00Z', now)).toBe('3 minutes ago');
    expect(relativeTime('2026-01-01T14:00:00Z', now)).toBe('in 2 hours');
    expect(relativeTime('2026-01-01T11:59:59Z', now)).toBe('just now');
    expect(relativeTime(null)).toBe('–');
  });
  it('formats durations, percentages and ids', () => {
    expect(formatDuration(87)).toBe('87 ms');
    expect(formatDuration(1500)).toBe('1.50 s');
    expect(formatDuration(null)).toBe('–');
    expect(formatPercent(0.9921)).toBe('99.2%');
    expect(formatPercent(1)).toBe('100%');
    expect(formatPercent(null)).toBe('–');
    expect(truncateMiddle('6b0b26258924f86dc387a4e3', 5)).toBe('6b0b2…7a4e3');
  });
});
