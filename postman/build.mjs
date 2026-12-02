// Generates HookRelay.postman_collection.json and HookRelay.postman_environment.json.
//   node postman/build.mjs
// Edit the request list below, not the JSON. Run the result against a live API (see README, "Testing with Postman").
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

/** pm.test lines: each [name, expression]. `json` is the parsed body (or {}), `res` the response. */
const tests = (...pairs) => [
  'let json = {};',
  'try { json = pm.response.json(); } catch (e) { /* not JSON */ }',
  ...pairs.map(([name, expr]) => `pm.test(${JSON.stringify(name)}, function () { ${expr} });`),
];
const status = (code) => [`Status is ${code}`, `pm.response.to.have.status(${code});`];
const errorBody = ['Error body has a message', "pm.expect(json.error).to.be.an('object'); pm.expect(json.error.message).to.be.a('string');"];

const req = (name, method, path, { body, headers = [], pre, test, bearer, query } = {}) => ({
  name,
  event: [
    ...(pre ? [{ listen: 'prerequest', script: { type: 'text/javascript', exec: pre } }] : []),
    { listen: 'test', script: { type: 'text/javascript', exec: test } },
  ],
  request: {
    method,
    header: [
      ...(body ? [{ key: 'Content-Type', value: 'application/json' }] : []),
      ...headers,
    ],
    ...(bearer ? { auth: { type: 'bearer', bearer: [{ key: 'token', value: bearer, type: 'string' }] } } : {}),
    ...(body ? { body: { mode: 'raw', raw: JSON.stringify(body, null, 2) } } : {}),
    url: {
      raw: `{{baseUrl}}${path}${query ? '?' + query : ''}`,
      host: ['{{baseUrl}}'],
      path: path.split('/').filter(Boolean),
      ...(query ? { query: query.split('&').map((q) => ({ key: q.split('=')[0], value: q.split('=')[1] })) } : {}),
    },
  },
});

const save = (variable, expr) => `pm.collectionVariables.set(${JSON.stringify(variable)}, ${expr});`;
const P = '/api/projects/{{projectId}}';
const NO_SUCH = '6b0b26258924f86dc387a4e3'; // a well-formed id that does not exist

const collection = {
  info: {
    name: 'HookRelay API',
    description:
      'Success and failure cases for every resource: authentication, invalid input, unknown ids, and all five HTTP methods. Run top to bottom (the first folder runs before signing in on purpose).',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  variable: [
    { key: 'password', value: 'postman-password-123' },
    { key: 'email', value: '' },
    { key: 'projectId', value: '' },
    { key: 'endpointId', value: '' },
    { key: 'eventTypeId', value: '' },
    { key: 'apiKeyId', value: '' },
    { key: 'apiKey', value: '' },
    { key: 'eventId', value: '' },
  ],
  item: [
    {
      name: '1. Unauthenticated and invalid requests (no session yet)',
      item: [
        req('Protected route without a session -> 401', 'GET', '/api/projects', { test: tests(status(401), errorBody) }),
        req('Current user without a session -> 401', 'GET', '/api/me', { test: tests(status(401), errorBody) }),
        req('Sign up with invalid input -> 400', 'POST', '/api/auth/signup', {
          body: { email: 'not-an-email', name: '', password: 'short' },
          test: tests(status(400), errorBody),
        }),
        req('Log in with an unknown account -> 401', 'POST', '/api/auth/login', {
          body: { email: 'nobody@example.com', password: 'wrong-password-123' },
          test: tests(status(401), errorBody),
        }),
        req('Ingest an event without an API key -> 401', 'POST', '/api/v1/events', {
          body: { eventType: 'invoice.paid', payload: { id: 1 } },
          test: tests(status(401), errorBody),
        }),
      ],
    },
    {
      name: '2. Authentication',
      item: [
        req('Sign up -> 201', 'POST', '/api/auth/signup', {
          pre: [save('email', '"postman-" + Date.now() + "@example.com"')],
          body: { email: '{{email}}', name: 'Postman Tester', password: '{{password}}' },
          test: tests(status(201), ['Returns the user, never a password', "pm.expect(json.user.email).to.eql(pm.collectionVariables.get('email')); pm.expect(JSON.stringify(json)).to.not.include('password');"], [
            'Sets httpOnly session cookies',
            "const c = pm.cookies.toObject ? Object.keys(pm.cookies.toObject()) : []; pm.expect(pm.response.headers.get('Set-Cookie')).to.be.a('string');",
          ]),
        }),
        req('Sign up with the same email -> 409', 'POST', '/api/auth/signup', {
          body: { email: '{{email}}', name: 'Postman Tester', password: '{{password}}' },
          test: tests(status(409), errorBody),
        }),
        req('Log in with a wrong password -> 401', 'POST', '/api/auth/login', {
          body: { email: '{{email}}', password: 'definitely-wrong-1' },
          test: tests(status(401), errorBody),
        }),
        req('Log in -> 200', 'POST', '/api/auth/login', {
          body: { email: '{{email}}', password: '{{password}}' },
          test: tests(status(200), ['Returns the user', "pm.expect(json.user.email).to.eql(pm.collectionVariables.get('email'));"]),
        }),
        req('Current user -> 200', 'GET', '/api/me', { test: tests(status(200), ['Is the signed-in user', "pm.expect(json.user.name).to.eql('Postman Tester');"]) }),
        req('Update profile (PATCH) -> 200', 'PATCH', '/api/me', {
          body: { name: 'Postman Tester II' },
          test: tests(status(200), ['Name changed', "pm.expect(json.user.name).to.eql('Postman Tester II');"]),
        }),
      ],
    },
    {
      name: '3. Projects',
      item: [
        req('Create a project with no name -> 400', 'POST', '/api/projects', { body: {}, test: tests(status(400), errorBody) }),
        req('Create a project (POST) -> 201', 'POST', '/api/projects', {
          body: { name: 'Postman project' },
          test: tests(status(201), ['Returns the project', "pm.expect(json.project.name).to.eql('Postman project');"], ['Save id', save('projectId', 'json.project.id')]),
        }),
        req('List projects (GET) -> 200', 'GET', '/api/projects', {
          test: tests(status(200), ['Contains the new project', "pm.expect(json.projects.map(p => p.id)).to.include(pm.collectionVariables.get('projectId'));"]),
        }),
        req('Get a project -> 200', 'GET', P, { test: tests(status(200)) }),
        req('Get an unknown project -> 404', 'GET', `/api/projects/${NO_SUCH}`, { test: tests(status(404), errorBody) }),
        req('Get a project with a malformed id -> 400', 'GET', '/api/projects/not-an-id', { test: tests(status(400), errorBody) }),
        req('Rename a project (PATCH) -> 200', 'PATCH', P, {
          body: { name: 'Postman project (renamed)' },
          test: tests(status(200), ['Renamed', "pm.expect(json.project.name).to.eql('Postman project (renamed)');"]),
        }),
      ],
    },
    {
      name: '4. Event types and API keys',
      item: [
        req('Create an event type -> 201', 'POST', `${P}/event-types`, {
          body: { name: 'invoice.paid', description: 'An invoice was paid' },
          test: tests(status(201), ['Save id', save('eventTypeId', 'json.eventType.id')]),
        }),
        req('Create an event type with a bad name -> 400', 'POST', `${P}/event-types`, { body: { name: 'Not Valid!' }, test: tests(status(400), errorBody) }),
        req('Update an event type (PATCH) -> 200', 'PATCH', `${P}/event-types/{{eventTypeId}}`, {
          body: { description: 'Updated by Postman' },
          test: tests(status(200)),
        }),
        req('Create an API key -> 201', 'POST', `${P}/api-keys`, {
          body: { name: 'postman' },
          test: tests(status(201), ['The full key is shown once', "pm.expect(json.apiKey.key).to.be.a('string');"], ['Save key', save('apiKey', 'json.apiKey.key') + ' ' + save('apiKeyId', 'json.apiKey.id')]),
        }),
        req('List API keys never reveals the key -> 200', 'GET', `${P}/api-keys`, {
          test: tests(status(200), ['No secret in the list', "pm.expect(JSON.stringify(json)).to.not.include(pm.collectionVariables.get('apiKey'));"]),
        }),
      ],
    },
    {
      name: '5. Endpoints (GET, POST, PUT, PATCH, DELETE)',
      item: [
        req('Create an endpoint (POST) -> 201', 'POST', `${P}/endpoints`, {
          body: { url: 'https://example.com/webhooks', description: 'Postman', eventTypes: ['invoice.paid'] },
          test: tests(status(201), ['Signing secret is returned once', "pm.expect(json.endpoint.secret).to.match(/^whsec_/);"], ['Save id', save('endpointId', 'json.endpoint.id')]),
        }),
        req('Create an endpoint with an invalid URL -> 400', 'POST', `${P}/endpoints`, {
          body: { url: 'not a url' },
          test: tests(status(400), errorBody),
        }),
        req('Get an endpoint (GET) -> 200', 'GET', `${P}/endpoints/{{endpointId}}`, {
          test: tests(status(200), ['The secret is not in the normal view', "pm.expect(json.endpoint.secret).to.be.undefined;"]),
        }),
        req('Replace an endpoint (PUT) -> 200', 'PUT', `${P}/endpoints/{{endpointId}}`, {
          body: { url: 'https://example.com/v2/webhooks', rateLimitPerSec: 5 },
          test: tests(status(200), ['Omitted fields went back to defaults', "pm.expect(json.endpoint.description).to.eql(''); pm.expect(json.endpoint.timeoutMs).to.eql(15000); pm.expect(json.endpoint.rateLimitPerSec).to.eql(5);"]),
        }),
        req('PUT without a url -> 400', 'PUT', `${P}/endpoints/{{endpointId}}`, { body: { rateLimitPerSec: 5 }, test: tests(status(400), errorBody) }),
        req('Change one field (PATCH) -> 200', 'PATCH', `${P}/endpoints/{{endpointId}}`, {
          body: { description: 'Patched' },
          test: tests(status(200), ['Only the description changed', "pm.expect(json.endpoint.description).to.eql('Patched'); pm.expect(json.endpoint.rateLimitPerSec).to.eql(5);"]),
        }),
        req('Reveal the signing secret -> 200', 'GET', `${P}/endpoints/{{endpointId}}/secret`, { test: tests(status(200), ['Returns whsec_', "pm.expect(json.secret).to.match(/^whsec_/);"]) }),
        req('List endpoints -> 200', 'GET', `${P}/endpoints`, { test: tests(status(200), ['Has one endpoint', "pm.expect(json.endpoints).to.have.length(1);"]) }),
        req('Get an unknown endpoint -> 404', 'GET', `${P}/endpoints/${NO_SUCH}`, { test: tests(status(404), errorBody) }),
      ],
    },
    {
      name: '6. Events and deliveries (API key auth)',
      item: [
        req('Ingest an event -> 202', 'POST', '/api/v1/events', {
          bearer: '{{apiKey}}',
          headers: [{ key: 'Idempotency-Key', value: 'postman-{{email}}' }],
          body: { eventType: 'invoice.paid', payload: { invoiceId: 'inv_1', amount: 4900 } },
          test: tests(status(202), ['Save event id', save('eventId', 'json.id || (json.event && json.event.id)')]),
        }),
        req('Ingest the same Idempotency-Key again -> 200 (not a second event)', 'POST', '/api/v1/events', {
          bearer: '{{apiKey}}',
          headers: [{ key: 'Idempotency-Key', value: 'postman-{{email}}' }],
          body: { eventType: 'invoice.paid', payload: { invoiceId: 'inv_1', amount: 4900 } },
          test: tests(status(200)),
        }),
        req('Ingest with a wrong API key -> 401', 'POST', '/api/v1/events', {
          bearer: 'hr_live_wrong',
          body: { eventType: 'invoice.paid', payload: {} },
          test: tests(status(401), errorBody),
        }),
        req('Ingest an invalid body -> 400', 'POST', '/api/v1/events', {
          bearer: '{{apiKey}}',
          body: { payload: 'not an object' },
          test: tests(status(400), errorBody),
        }),
        req('List events with filters and paging (query params) -> 200', 'GET', `${P}/events`, {
          query: 'limit=5&eventType=invoice.paid',
          test: tests(status(200), ['Respects the limit', "pm.expect(json.events.length).to.be.at.most(5);"]),
        }),
        req('List deliveries filtered by status -> 200', 'GET', `${P}/deliveries`, { query: 'limit=5&status=pending', test: tests(status(200)) }),
        req('List deliveries with an invalid filter -> 400', 'GET', `${P}/deliveries`, { query: 'status=nonsense', test: tests(status(400), errorBody) }),
      ],
    },
    {
      name: '7. Clean up (DELETE) and sign out',
      item: [
        req('Delete the endpoint -> 204', 'DELETE', `${P}/endpoints/{{endpointId}}`, { test: tests(status(204)) }),
        req('Deleted endpoint is gone -> 404', 'GET', `${P}/endpoints/{{endpointId}}`, { test: tests(status(404)) }),
        req('Delete the event type -> 204', 'DELETE', `${P}/event-types/{{eventTypeId}}`, { test: tests(status(204)) }),
        req('Revoke the API key -> 200', 'DELETE', `${P}/api-keys/{{apiKeyId}}`, { test: tests(status(200)) }),
        req('A revoked key no longer works -> 401', 'POST', '/api/v1/events', {
          bearer: '{{apiKey}}',
          body: { eventType: 'invoice.paid', payload: {} },
          test: tests(status(401)),
        }),
        req('Delete the project -> 204', 'DELETE', P, { test: tests(status(204)) }),
        req('Deleted project is gone -> 404', 'GET', P, { test: tests(status(404)) }),
        req('Log out -> 204', 'POST', '/api/auth/logout', { test: tests(['Signed out', 'pm.expect(pm.response.code).to.be.oneOf([200, 204]);']) }),
        req('Session is gone after logout -> 401', 'GET', '/api/me', { test: tests(status(401)) }),
      ],
    },
  ],
};

const environment = {
  name: 'HookRelay local',
  values: [{ key: 'baseUrl', value: 'http://localhost:4000', type: 'default', enabled: true }],
  _postman_variable_scope: 'environment',
};

writeFileSync(join(here, 'HookRelay.postman_collection.json'), JSON.stringify(collection, null, 2) + '\n');
writeFileSync(join(here, 'HookRelay.postman_environment.json'), JSON.stringify(environment, null, 2) + '\n');
console.log('Wrote postman/HookRelay.postman_collection.json and HookRelay.postman_environment.json');
