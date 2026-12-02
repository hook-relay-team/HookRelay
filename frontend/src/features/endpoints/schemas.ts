import { z } from 'zod';

// Mirrors backend/src/schemas/endpoint.ts so mistakes are caught before the request.
const HEADER_NAME = /^[A-Za-z0-9-]{1,64}$/;

export const endpointSchema = z.object({
  url: z
    .string()
    .trim()
    .min(1, 'Enter the URL that should receive events')
    .max(2048, 'That URL is too long')
    .url('Enter a full URL, e.g. https://example.com/webhooks'),
  description: z.string().max(500, 'Use at most 500 characters'),
  eventTypes: z.array(z.string()),
  headers: z
    .array(z.object({ key: z.string(), value: z.string() }))
    .max(20, 'At most 20 headers')
    .superRefine((rows, ctx) => {
      for (const r of rows) {
        if (!r.key.trim() && !r.value.trim()) continue; // blank rows are dropped on submit
        if (!HEADER_NAME.test(r.key.trim())) {
          ctx.addIssue({
            code: 'custom',
            message: 'Header names use letters, digits and hyphens (max 64)',
          });
          return;
        }
        if (r.value.length > 512 || /[\r\n]/.test(r.value)) {
          ctx.addIssue({
            code: 'custom',
            message: 'Header values must be one line, up to 512 characters',
          });
          return;
        }
      }
    }),
  timeoutSec: z
    .number({ error: 'Enter a number of seconds' })
    .int('Use whole seconds')
    .min(1, 'At least 1 second')
    .max(60, 'At most 60 seconds'),
  rateLimitPerSec: z
    .number({ error: 'Enter a number' })
    .int('Use a whole number')
    .min(1, 'At least 1 per second')
    .max(1000, 'At most 1000 per second'),
  enabled: z.boolean(),
});
export type EndpointValues = z.infer<typeof endpointSchema>;

export const defaultEndpointValues: EndpointValues = {
  url: '',
  description: '',
  eventTypes: [],
  headers: [],
  timeoutSec: 15,
  rateLimitPerSec: 10,
  enabled: true,
};

/** Form values to the API body (drops blank header rows, seconds to ms). */
export const toEndpointBody = (v: EndpointValues) => ({
  url: v.url.trim(),
  description: v.description.trim(),
  eventTypes: v.eventTypes,
  enabled: v.enabled,
  headers: v.headers
    .filter((h) => h.key.trim() || h.value.trim())
    .map((h) => ({ key: h.key.trim(), value: h.value })),
  timeoutMs: v.timeoutSec * 1000,
  rateLimitPerSec: v.rateLimitPerSec,
});
