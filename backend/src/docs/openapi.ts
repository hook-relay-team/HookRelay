import { OpenApiGeneratorV31, OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import type { ZodType } from 'zod';
import * as ak from '../schemas/api-key.js';
import * as au from '../schemas/auth.js';
import { idParams, projectParams } from '../schemas/common.js';
import * as ep from '../schemas/endpoint.js';
import * as et from '../schemas/event-type.js';
import * as ev from '../schemas/event.js';
import * as lg from '../schemas/logs.js';
import * as pr from '../schemas/project.js';
import * as r from '../schemas/responses.js';
import { z } from '../schemas/zod.js';

// NOTE: keep this file free of env/db imports: `npm run openapi:export` runs without config.

type Auth = 'cookie' | 'apiKey' | 'none';

interface Op {
  method: 'get' | 'post' | 'put' | 'patch' | 'delete';
  /** Express-style path, e.g. /api/projects/:projectId */
  path: string;
  tag: string;
  summary: string;
  description?: string;
  auth?: Auth;
  params?: ZodType;
  query?: ZodType;
  body?: ZodType;
  status?: number;
  /** Response schema; omit for 204. */
  response?: ZodType;
  /** Extra statuses this route can return, beyond the generic ones. */
  errors?: Record<number, string>;
  /** Alternative success status (e.g. 200 for an idempotent replay). */
  alsoOk?: Record<number, { description: string; schema: ZodType }>;
}

const registry = new OpenAPIRegistry();

registry.registerComponent('securitySchemes', 'cookieAuth', {
  type: 'apiKey',
  in: 'cookie',
  name: 'hr_access',
  description:
    'Session cookie set by POST /api/auth/login or /signup. It is httpOnly; sign in through the API or the app and Swagger UI will send it automatically.',
});
registry.registerComponent('securitySchemes', 'bearerAuth', {
  type: 'http',
  scheme: 'bearer',
  bearerFormat: 'hr_live_...',
  description: 'Project API key from the dashboard, sent as `Authorization: Bearer hr_live_...`.',
});

export interface RegisteredOp {
  method: string;
  path: string; // OpenAPI form: /api/projects/{projectId}
  status: number;
  schema?: ZodType;
}
/** Used by contract tests to validate real responses against the documented schemas. */
export const registeredOps: RegisteredOp[] = [];

const toOpenApiPath = (p: string) => p.replace(/:(\w+)/g, '{$1}');
const json = (schema: ZodType) => ({ 'application/json': { schema } });
const errorContent = json(r.errorResponse);

function op(o: Op) {
  const auth = o.auth ?? 'cookie';
  const status = o.status ?? 200;
  const path = toOpenApiPath(o.path);
  const responses: Record<string, object> = {
    [status]: o.response
      ? { description: 'Success', content: json(o.response) }
      : { description: 'Success, no content' },
  };
  for (const [code, x] of Object.entries(o.alsoOk ?? {})) {
    responses[code] = { description: x.description, content: json(x.schema) };
  }
  if (o.body || o.query || o.params) {
    responses['400'] = { description: 'Validation failed', content: errorContent };
  }
  if (auth !== 'none') {
    responses['401'] = { description: 'Not authenticated', content: errorContent };
  }
  if (o.params) responses['404'] = { description: 'Not found', content: errorContent };
  for (const [code, description] of Object.entries(o.errors ?? {})) {
    responses[code] = { description, content: errorContent };
  }
  responses['429'] = { description: 'Rate limited', content: errorContent };

  registry.registerPath({
    method: o.method,
    path,
    tags: [o.tag],
    summary: o.summary,
    description: o.description,
    security: auth === 'none' ? [] : [auth === 'apiKey' ? { bearerAuth: [] } : { cookieAuth: [] }],
    request: {
      params: o.params as never,
      query: o.query as never,
      body: o.body ? { required: true, content: json(o.body) } : undefined,
    },
    responses,
  });
  registeredOps.push({ method: o.method, path, status, schema: o.response });
}

const P = '/api/projects/:projectId';
const proj = projectParams;
const user = z.object({ user: au.userResponse });

// ---------------------------------------------------------------- Auth
op({
  method: 'post',
  path: '/api/auth/signup',
  tag: 'Auth',
  auth: 'none',
  summary: 'Create an account',
  description: 'Signs the user in (session cookies are set) and sends a verification email.',
  body: au.signupBody,
  status: 201,
  response: user,
  errors: { 409: 'Email already registered' },
});
op({
  method: 'post',
  path: '/api/auth/login',
  tag: 'Auth',
  auth: 'none',
  summary: 'Log in',
  description: 'Sets the `hr_access` (15 min) and `hr_refresh` (rotating) httpOnly cookies.',
  body: au.loginBody,
  response: user,
});
op({
  method: 'post',
  path: '/api/auth/refresh',
  tag: 'Auth',
  auth: 'none',
  summary: 'Rotate the refresh token',
  description:
    'Reads the `hr_refresh` cookie, issues a new access and refresh token. Reusing an old refresh token revokes the whole session family.',
  response: r.okResponse,
});
op({
  method: 'post',
  path: '/api/auth/logout',
  tag: 'Auth',
  auth: 'none',
  summary: 'Log out',
  description: 'Revokes the refresh-token family and clears the cookies.',
  status: 204,
});
op({
  method: 'post',
  path: '/api/auth/forgot-password',
  tag: 'Auth',
  auth: 'none',
  summary: 'Request a password reset email',
  description: 'Always answers 200 so it cannot be used to discover registered emails.',
  body: au.forgotBody,
  response: r.okResponse,
});
op({
  method: 'post',
  path: '/api/auth/reset-password',
  tag: 'Auth',
  auth: 'none',
  summary: 'Set a new password from an emailed token',
  description: 'Tokens are single-use and valid for 1 hour. All sessions are signed out.',
  body: au.resetBody,
  response: r.okResponse,
});
op({
  method: 'post',
  path: '/api/auth/verify-email',
  tag: 'Auth',
  auth: 'none',
  summary: 'Verify an email address',
  body: au.verifyBody,
  response: r.okResponse,
});
op({
  method: 'post',
  path: '/api/auth/resend-verification',
  tag: 'Auth',
  summary: 'Resend the verification email',
  response: r.okResponse,
});

// ---------------------------------------------------------------- Profile
op({
  method: 'get',
  path: '/api/me',
  tag: 'Profile',
  summary: 'Get the signed-in user',
  response: user,
});
op({
  method: 'patch',
  path: '/api/me',
  tag: 'Profile',
  summary: 'Update profile name',
  body: au.updateProfileBody,
  response: user,
});
op({
  method: 'post',
  path: '/api/me/password',
  tag: 'Profile',
  summary: 'Change password',
  body: au.changePasswordBody,
  response: r.okResponse,
});
op({
  method: 'delete',
  path: '/api/me',
  tag: 'Profile',
  summary: 'Delete the account',
  description: 'Requires the current password. Deletes all owned projects and their data.',
  body: au.deleteAccountBody,
  status: 204,
});

// ---------------------------------------------------------------- Projects
op({
  method: 'get',
  path: '/api/projects',
  tag: 'Projects',
  summary: 'List your projects',
  response: z.object({ projects: z.array(pr.projectResponse) }),
});
op({
  method: 'post',
  path: '/api/projects',
  tag: 'Projects',
  summary: 'Create a project',
  body: pr.createProjectBody,
  status: 201,
  response: z.object({ project: pr.projectResponse }),
});
op({
  method: 'get',
  path: P,
  tag: 'Projects',
  summary: 'Get a project',
  params: proj,
  response: z.object({ project: pr.projectResponse }),
});
op({
  method: 'patch',
  path: P,
  tag: 'Projects',
  summary: 'Rename a project or change its settings',
  description:
    'Changing `retentionDays` re-computes the expiry of existing events, deliveries and attempts.',
  params: proj,
  body: pr.updateProjectBody,
  response: z.object({ project: pr.projectResponse }),
});
op({
  method: 'delete',
  path: P,
  tag: 'Projects',
  summary: 'Delete a project and all its data',
  params: proj,
  status: 204,
});

// ---------------------------------------------------------------- API keys
op({
  method: 'get',
  path: `${P}/api-keys`,
  tag: 'API keys',
  summary: 'List API keys',
  description: 'Only the prefix is returned; the full key is shown once at creation.',
  params: proj,
  response: z.object({ apiKeys: z.array(ak.apiKeyResponse) }),
});
op({
  method: 'post',
  path: `${P}/api-keys`,
  tag: 'API keys',
  summary: 'Create an API key',
  description: 'The full `key` is in this response only. Store it now.',
  params: proj,
  body: ak.createApiKeyBody,
  status: 201,
  response: z.object({ apiKey: ak.createdApiKeyResponse }),
});
op({
  method: 'delete',
  path: `${P}/api-keys/:keyId`,
  tag: 'API keys',
  summary: 'Revoke an API key',
  params: idParams('keyId'),
  response: z.object({ apiKey: ak.apiKeyResponse }),
});

// ---------------------------------------------------------------- Event types
op({
  method: 'get',
  path: `${P}/event-types`,
  tag: 'Event types',
  summary: 'List the event-type catalog',
  params: proj,
  response: z.object({ eventTypes: z.array(et.eventTypeResponse) }),
});
op({
  method: 'post',
  path: `${P}/event-types`,
  tag: 'Event types',
  summary: 'Create an event type',
  params: proj,
  body: et.createEventTypeBody,
  status: 201,
  response: z.object({ eventType: et.eventTypeResponse }),
  errors: { 409: 'Name already exists in this project' },
});
op({
  method: 'patch',
  path: `${P}/event-types/:typeId`,
  tag: 'Event types',
  summary: 'Update or archive an event type',
  params: idParams('typeId'),
  body: et.updateEventTypeBody,
  response: z.object({ eventType: et.eventTypeResponse }),
});
op({
  method: 'delete',
  path: `${P}/event-types/:typeId`,
  tag: 'Event types',
  summary: 'Delete an event type',
  params: idParams('typeId'),
  status: 204,
});

// ---------------------------------------------------------------- Endpoints
const epParams = idParams('endpointId');
op({
  method: 'get',
  path: `${P}/endpoints`,
  tag: 'Endpoints',
  summary: 'List endpoints',
  params: proj,
  response: z.object({ endpoints: z.array(ep.endpointResponse) }),
});
op({
  method: 'post',
  path: `${P}/endpoints`,
  tag: 'Endpoints',
  summary: 'Create an endpoint',
  description:
    'Generates the signing secret, returned here and via `GET .../secret`. Non-https URLs and private or reserved IP literals are rejected (http is allowed only when the server runs with ALLOW_PRIVATE_TARGETS).',
  params: proj,
  body: ep.createEndpointBody,
  status: 201,
  response: z.object({ endpoint: r.createdEndpointResponse }),
});
op({
  method: 'get',
  path: `${P}/endpoints/:endpointId`,
  tag: 'Endpoints',
  summary: 'Get an endpoint',
  params: epParams,
  response: z.object({ endpoint: ep.endpointResponse }),
});
op({
  method: 'put',
  path: `${P}/endpoints/:endpointId`,
  tag: 'Endpoints',
  summary: 'Replace an endpoint',
  description:
    'Full replacement: `url` is required and every field you leave out returns to its default. Use PATCH to change only some fields. The signing secret is not affected.',
  params: epParams,
  body: ep.createEndpointBody,
  response: z.object({ endpoint: ep.endpointResponse }),
});
op({
  method: 'patch',
  path: `${P}/endpoints/:endpointId`,
  tag: 'Endpoints',
  summary: 'Update an endpoint',
  description:
    'Setting `enabled: true` also clears an auto-disable and resets the failure counters.',
  params: epParams,
  body: ep.updateEndpointBody,
  response: z.object({ endpoint: ep.endpointResponse }),
});
op({
  method: 'delete',
  path: `${P}/endpoints/:endpointId`,
  tag: 'Endpoints',
  summary: 'Delete an endpoint',
  description: 'Open deliveries to it are marked dead.',
  params: epParams,
  status: 204,
});
op({
  method: 'get',
  path: `${P}/endpoints/:endpointId/secret`,
  tag: 'Endpoints',
  summary: 'Reveal the signing secret(s)',
  description: '`previousSecret` is set only during the 24h rotation grace period.',
  params: epParams,
  response: ep.secretResponse,
});
op({
  method: 'post',
  path: `${P}/endpoints/:endpointId/rotate-secret`,
  tag: 'Endpoints',
  summary: 'Rotate the signing secret',
  description:
    'The old secret keeps signing alongside the new one for 24 hours: both signatures are sent in `webhook-signature`.',
  params: epParams,
  response: r.rotatedSecretResponse,
});
op({
  method: 'post',
  path: `${P}/endpoints/:endpointId/test`,
  tag: 'Endpoints',
  summary: 'Send a test event',
  description:
    'Delivers a sample payload immediately and returns the outcome. It is not stored as a delivery.',
  params: epParams,
  body: ep.testEndpointBody,
  response: z.object({ result: ep.testResultResponse }),
});
op({
  method: 'get',
  path: `${P}/endpoints/:endpointId/stats`,
  tag: 'Endpoints',
  summary: 'Endpoint health (last 24h)',
  params: epParams,
  response: r.endpointStatsResponse,
});

// ---------------------------------------------------------------- Ingestion (public API)
op({
  method: 'post',
  path: '/api/v1/events',
  tag: 'Events',
  auth: 'apiKey',
  summary: 'Send an event',
  description:
    'Persists the event, fans it out to every enabled endpoint subscribed to `eventType`, and queues the deliveries. A repeated idempotency key (body field or `Idempotency-Key` header) returns the original event with 200. Payloads over 256 KB are rejected with 413.',
  body: ev.ingestBody,
  status: 202,
  response: ev.ingestResponse,
  alsoOk: {
    200: {
      description: 'Idempotency key already used: the original event',
      schema: ev.ingestResponse,
    },
  },
  errors: { 413: 'Payload too large' },
});

// ---------------------------------------------------------------- Events & deliveries (logs)
const page = z.object({
  nextCursor: z
    .string()
    .nullable()
    .openapi({ description: 'Pass as `cursor` for the next page; null at the end' }),
});
op({
  method: 'get',
  path: `${P}/events`,
  tag: 'Events',
  summary: 'List events',
  description: 'Newest first. `q` matches an event ID or an idempotency key.',
  params: proj,
  query: lg.listEventsQuery,
  response: page.extend({ events: z.array(r.eventListItem) }),
});
op({
  method: 'get',
  path: `${P}/events/:eventId`,
  tag: 'Events',
  summary: 'Get an event with its deliveries',
  params: idParams('eventId'),
  response: z.object({ event: r.eventDetail }),
});
op({
  method: 'post',
  path: `${P}/events/:eventId/resend`,
  tag: 'Events',
  summary: 'Resend an event to one endpoint',
  description: 'Creates a new delivery for the endpoint.',
  params: idParams('eventId'),
  body: lg.resendBody,
  status: 202,
  response: z.object({ delivery: r.deliveryItem }),
  errors: { 409: 'The endpoint is disabled' },
});
op({
  method: 'get',
  path: `${P}/deliveries`,
  tag: 'Deliveries',
  summary: 'List deliveries',
  description: 'Newest first, filterable, cursor-paginated.',
  params: proj,
  query: lg.listDeliveriesQuery,
  response: page.extend({ deliveries: z.array(r.deliveryItem) }),
});
op({
  method: 'post',
  path: `${P}/deliveries/replay`,
  tag: 'Deliveries',
  summary: 'Bulk replay failed or dead deliveries',
  description:
    'Replays up to `limit` deliveries matching the filter. Deliveries whose endpoint is disabled are skipped and counted.',
  params: proj,
  body: lg.replayBody,
  status: 202,
  response: r.replayResult,
});
op({
  method: 'get',
  path: `${P}/deliveries/:deliveryId`,
  tag: 'Deliveries',
  summary: 'Get a delivery with every attempt',
  params: idParams('deliveryId'),
  response: z.object({ delivery: r.deliveryDetail }),
});
op({
  method: 'post',
  path: `${P}/deliveries/:deliveryId/retry`,
  tag: 'Deliveries',
  summary: 'Retry one failed or dead delivery',
  description: 'Starts a fresh retry budget and keeps the attempt history.',
  params: idParams('deliveryId'),
  status: 202,
  response: z.object({ delivery: r.deliveryDetail }),
  errors: { 409: 'Not failed/dead, or the endpoint is disabled or gone' },
});

// ---------------------------------------------------------------- Stats
op({
  method: 'get',
  path: `${P}/stats`,
  tag: 'Stats',
  summary: 'Dashboard statistics',
  params: proj,
  query: lg.statsQuery,
  response: r.projectStatsResponse,
});

// ---------------------------------------------------------------- Health
op({
  method: 'get',
  path: '/healthz',
  tag: 'Health',
  auth: 'none',
  summary: 'Liveness probe',
  response: z.object({ status: z.literal('ok') }),
});
op({
  method: 'get',
  path: '/readyz',
  tag: 'Health',
  auth: 'none',
  summary: 'Readiness probe (MongoDB and Redis)',
  response: z.object({ status: z.string(), mongo: z.string(), redis: z.string() }),
  errors: { 503: 'A dependency is down' },
});

let document: ReturnType<OpenApiGeneratorV31['generateDocument']> | undefined;
export function buildOpenApiDocument() {
  document ??= new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'HookRelay API',
      version: '1.0.0',
      description:
        'Reliable webhook delivery. Send events with an API key (`/api/v1/events`); manage projects, endpoints and logs with the dashboard session.',
    },
    servers: [{ url: '/' }],
    tags: [
      'Auth',
      'Profile',
      'Projects',
      'API keys',
      'Event types',
      'Endpoints',
      'Events',
      'Deliveries',
      'Stats',
      'Health',
    ].map((name) => ({ name })),
  });
  return document;
}
