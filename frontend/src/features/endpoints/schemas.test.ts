import { describe, expect, it } from 'vitest';
import { defaultEndpointValues, endpointSchema, toEndpointBody } from './schemas';

const ok = { ...defaultEndpointValues, url: 'https://example.com/hook' };
const messages = (v: object) => {
  const r = endpointSchema.safeParse(v);
  return r.success ? [] : r.error.issues.map((i) => i.message);
};

describe('endpoint form rules', () => {
  it('accepts sensible values', () => {
    expect(endpointSchema.safeParse(ok).success).toBe(true);
  });

  it('requires a real URL', () => {
    expect(messages({ ...ok, url: '' })).toContain('Enter the URL that should receive events');
    expect(messages({ ...ok, url: 'example.com/hook' })).toContain(
      'Enter a full URL, e.g. https://example.com/webhooks',
    );
  });

  it('keeps timeout and rate limit within the backend bounds', () => {
    expect(messages({ ...ok, timeoutSec: 0 })).toContain('At least 1 second');
    expect(messages({ ...ok, timeoutSec: 61 })).toContain('At most 60 seconds');
    expect(messages({ ...ok, rateLimitPerSec: 1001 })).toContain('At most 1000 per second');
    expect(messages({ ...ok, rateLimitPerSec: 1.5 })).toContain('Use a whole number');
  });

  it('validates custom header names and values, ignoring blank rows', () => {
    expect(endpointSchema.safeParse({ ...ok, headers: [{ key: '', value: '' }] }).success).toBe(
      true,
    );
    expect(messages({ ...ok, headers: [{ key: 'bad name', value: 'x' }] })[0]).toMatch(
      /Header names/,
    );
    expect(messages({ ...ok, headers: [{ key: 'X-Team', value: 'a\nb' }] })[0]).toMatch(/one line/);
    expect(
      endpointSchema.safeParse({ ...ok, headers: [{ key: 'X-Team', value: 'billing' }] }).success,
    ).toBe(true);
  });
});

describe('toEndpointBody', () => {
  it('converts seconds to milliseconds, trims, and drops blank header rows', () => {
    expect(
      toEndpointBody({
        ...ok,
        url: '  https://example.com/hook ',
        timeoutSec: 20,
        eventTypes: ['invoice.paid'],
        headers: [
          { key: ' X-Team ', value: 'billing' },
          { key: '', value: '' },
        ],
      }),
    ).toEqual({
      url: 'https://example.com/hook',
      description: '',
      eventTypes: ['invoice.paid'],
      enabled: true,
      headers: [{ key: 'X-Team', value: 'billing' }],
      timeoutMs: 20000,
      rateLimitPerSec: 10,
    });
  });
});
