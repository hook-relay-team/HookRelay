# HookRelay

Reliable webhook delivery. Your backend sends an event with one API call; HookRelay stores it, fans it out to every subscribed endpoint, **signs** each request, **retries** failures with exponential backoff, and keeps a full **delivery log** you can inspect and replay.

- **Send** events with an API key (`POST /api/v1/events`), with idempotency keys.
- **Deliver** asynchronously from a separate worker: timeouts, per-endpoint rate and concurrency limits, `Retry-After`, automatic disabling of endpoints that keep failing.
- **Sign** with HMAC-SHA256 in the [Standard Webhooks](https://www.standardwebhooks.com) format, with zero-downtime secret rotation.
- **Observe** every attempt (request, response, duration, error), filter and search logs, replay one delivery or many, and watch endpoint health on a dashboard.
- **Stay safe**: SSRF protection (DNS resolved and pinned, private ranges blocked, no redirects), secrets encrypted at rest (AES-256-GCM), hashed API keys, per-project isolation.

**Live:** [app](https://hook-relay-nu.vercel.app) · [API reference](https://hookrelay-oaql.onrender.com/api/docs/)

`backend/` and `frontend/` are independent projects (not a workspace): each installs, runs, tests and deploys on its own. The only link is the API contract: the backend's Zod schemas generate `backend/openapi.json`, and the frontend generates its types from that file.

## Project structure

```
hook-relay/
├── backend/                     Express 5 API, delivery worker, mock receiver
│   ├── src/
│   │   ├── app.ts               middleware stack: logging, helmet, CORS, express.json, express.static, routes, errors
│   │   ├── server.ts            API entry point (graceful shutdown)
│   │   ├── worker.ts            delivery worker entry point
│   │   ├── routes/              URL structure only: auth, projects (+ nested resources), v1 ingestion, health
│   │   ├── controllers/         HTTP in/out: read the request, call a service, pick the status code
│   │   ├── services/            business logic: auth, endpoints, events, delivery engine, stats
│   │   ├── models/              Mongoose schemas: user, project, endpoint, event, event-type, api-key
│   │   ├── middlewares/         custom middleware: auth (JWT), projectAccess, validate (Zod), rateLimit, requestId, errorHandler
│   │   ├── schemas/             Zod request/response schemas (also generate the OpenAPI document)
│   │   ├── queues/, workers/    BullMQ queue and the processors
│   │   ├── lib/, config/        crypto, signing, SSRF guard, backoff, logger; validated environment
│   │   ├── docs/                OpenAPI registry
│   │   └── scripts/             seed and OpenAPI export
│   ├── public/                  static files served by express.static (API landing page)
│   ├── tests/                   Vitest + Supertest + mongodb-memory-server
│   └── openapi.json             generated API contract
├── frontend/                    React 19 + Vite + Tailwind v4
│   ├── src/
│   │   ├── app/                 router, providers, app shell, route guards
│   │   ├── features/            one folder per area: auth, projects, endpoints, events, deliveries, dashboard, api-keys, ...
│   │   ├── components/          reusable library: ui, data (DataTable), forms, feedback, layout, status, theme, code
│   │   ├── lib/                 API client (fetch), formatting, helpers
│   │   └── styles/              design tokens (light and dark)
│   ├── e2e/                     Playwright flow test and axe accessibility audit
│   └── public/                  favicon and landing-page screenshots
├── postman/                     Postman collection + environment (success, failure, auth, invalid input)
├── scripts/                     README generator
├── docker-compose.yml           mongo, redis, api, worker, mock-receiver, web
├── docs/report/                 report screenshots
└── REPORT.md                    project report with screenshots
```

## Architecture

```mermaid
flowchart LR
  subgraph clients[" "]
    app["Your backend"]
    browser["Dashboard (browser)"]
  end

  subgraph hookrelay["HookRelay"]
    web["web<br/>nginx + React app"]
    api["api<br/>Express 5"]
    worker["worker<br/>BullMQ consumer + sweeper"]
    mongo[("MongoDB<br/>users, projects, events,<br/>deliveries, attempts")]
    redis[("Redis<br/>delivery queue,<br/>rate and concurrency counters")]
  end

  receiver["Customer endpoint<br/>(or the mock receiver)"]

  app -- "POST /api/v1/events<br/>Bearer hr_live_…" --> api
  browser --> web -- "/api/*" --> api
  api -- "persist event + deliveries" --> mongo
  api -- "enqueue first attempt" --> redis
  worker -- "take job" --> redis
  worker -- "record attempts, update status" --> mongo
  worker -- "signed POST" --> receiver
```

How an event travels:

1. `POST /api/v1/events` validates the body, stores the event, creates one `pending` delivery per enabled endpoint subscribed to its type, queues the first attempts, and answers **202** immediately. If Redis is down at that moment the deliveries stay `pending` in MongoDB and the worker's sweeper queues them later: events are not lost.
2. The **worker** claims a delivery atomically, checks the endpoint's rate and concurrency limits (a slow endpoint cannot starve the others), resolves DNS and blocks private addresses, signs the body and POSTs it with a timeout.
3. `2xx` means success. Anything else is recorded as an attempt and retried after about 5 s, 5 min, 30 min, 2 h, 5 h, 10 h, 10 h (±20% jitter, `Retry-After` honoured), up to the project's maximum attempts, then the delivery is `dead` and can be replayed.
4. After N consecutive failures within a window the endpoint is **disabled automatically**, with the reason shown in the dashboard. Deliveries waiting for it are parked and can be replayed once it is re-enabled.

## Quick start with Docker

Requires Docker with Compose v2.

```bash
docker compose up --build
```

| Service | URL | What it is |
| --- | --- | --- |
| `web` | http://localhost:8080 | Dashboard, landing page and docs (nginx; proxies `/api` to the API) |
| `api` | http://localhost:4000 | API. Swagger UI at `/api/docs`, spec at `/api/openapi.json`, `/healthz`, `/readyz` |
| `worker` | – | Delivery worker (same image as `api`) |
| `mock-receiver` | http://localhost:4100 | A webhook receiver for trying things out (same image as `api`) |
| `mongo`, `redis` | – | Data stores (volumes `mongo-data`, `redis-data`) |

Load demo data (a demo user, project, event types, endpoints and two weeks of delivery history):

```bash
docker compose exec api node dist/scripts/seed.js
```

Sign in at http://localhost:8080 with `demo@hookrelay.dev` / `demo-password-123`. The command also prints an API key and a ready-to-run `curl`.

> The compose file ships **local-only defaults** for the JWT secret and encryption key, and allows endpoints on private addresses so the bundled mock receiver works. For anything shared, copy `.env.example` to `.env`, set real secrets, and set `ALLOW_PRIVATE_TARGETS=false`. Session cookies are `Secure`: browsers accept them on `http://localhost`, but anywhere else serve the app over HTTPS.

## Local development (without Docker)

You need Node.js 22+ (developed on 24), MongoDB 7+ (8 recommended: the dashboard uses `$percentile`) and Redis 6.2+.

### Backend

```bash
cd backend
cp .env.example .env     # then set JWT_ACCESS_SECRET and ENCRYPTION_KEY (see the file)
npm install
npm run dev              # API on :4000 (watch mode)
npm run worker           # in a second terminal: the delivery worker
npm run mock-receiver    # in a third: a receiver on :4100 (optional)
npm run seed             # optional demo data
```

### Frontend

```bash
cd frontend
cp .env.example .env     # optional: the defaults work with the backend above
npm install
npm run dev              # http://localhost:5173, proxies /api to :4000
```

In development the Vite dev server proxies `/api`, so the browser only talks to one origin and cookies need no CORS setup. Password reset emails are printed in the API's terminal when no `SMTP_URL` is set.

## Configuration

### Backend environment (`backend/.env`)

Validated at startup by `src/config/env.ts`: the process exits with a clear message if something is wrong.

| Variable | Default | Meaning |
| --- | --- | --- |
| `NODE_ENV` | `development` | `production` enables secure cookies and hides stack traces |
| `PORT` | `4000` | API port |
| `MONGO_URI` | `mongodb://localhost:27017/hookrelay` | MongoDB connection string |
| `REDIS_URL` | `redis://localhost:6379` | Redis for the delivery queue and limiters |
| `JWT_ACCESS_SECRET` | **required** | 32+ characters; signs access tokens |
| `ENCRYPTION_KEY` | **required** | base64 of exactly 32 bytes; encrypts endpoint secrets at rest. Back it up: losing it makes stored secrets unreadable |
| `CORS_ORIGINS` | `http://localhost:5173` | Comma-separated browser origins allowed to call the API |
| `APP_URL` | `http://localhost:5173` | Public app URL used in emailed links |
| `ACCESS_TOKEN_TTL_MIN` | `15` | Access token lifetime |
| `REFRESH_TOKEN_TTL_DAYS` | `30` | Refresh token lifetime (tokens rotate on every use) |
| `SMTP_URL` | empty | e.g. `smtps://user:pass@smtp.example.com`. Empty prints emails to the console |
| `MAIL_FROM` | `HookRelay <no-reply@hookrelay.local>` | Sender address |
| `ALLOW_PRIVATE_TARGETS` | `false` | `true` allows `http://` and private/loopback targets. **Development only** |
| `MAX_PAYLOAD_BYTES` | `262144` | Maximum request body (256 KB) |
| `API_KEY_RATE_LIMIT_PER_MIN` | `600` | Ingestion rate limit per API key (per API process) |
| `RUN_WORKER_IN_API` | `false` | `true` runs the delivery worker inside the API process, for hosts with only one process |
| `WORKER_CONCURRENCY` | `20` | Deliveries a worker processes at once |
| `MAX_ENDPOINT_CONCURRENCY` | `5` | In-flight requests allowed per endpoint |
| `MOCK_RECEIVER_PORT` | `4100` | Port of the mock receiver |
| `MOCK_RECEIVER_URL` | `http://localhost:4100` | Where `npm run seed` points the demo endpoints |

### Frontend environment (`frontend/.env`)

| Variable | Default | Meaning |
| --- | --- | --- |
| `VITE_API_URL` | empty | API base URL. Empty means same origin (`/api`), proxied by Vite in development and by nginx in production |
| `VITE_DEV_API_TARGET` | `http://localhost:4000` | Where the Vite dev proxy sends `/api` |

### Compose overrides (`.env` at the repo root)

`JWT_ACCESS_SECRET`, `ENCRYPTION_KEY`, `APP_URL`, `CORS_ORIGINS`, `SMTP_URL`, `MAIL_FROM`, `ALLOW_PRIVATE_TARGETS`. See `.env.example`.

## API quickstart

Create a project and an API key in the dashboard, add an endpoint, then:

```bash
curl -X POST http://localhost:4000/api/v1/events \
  -H "Authorization: Bearer hr_live_YOUR_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: order-1042-paid" \
  -d '{
    "eventType": "invoice.paid",
    "payload": { "invoiceId": "inv_1042", "amount": 4900 }
  }'
# 202 {"id":"6b0b…","eventType":"invoice.paid","createdAt":"…","deliveries":1,"duplicate":false}
```

Sending the same idempotency key again returns the original event (status 200, `"duplicate": true`) and does not deliver twice. The full, interactive reference for every route is at `/api/docs`.

Your endpoint receives a `POST` with this body and three signature headers:

```json
{ "id": "<event id>", "type": "invoice.paid", "timestamp": "2026-01-15T10:24:05.113Z", "data": { "invoiceId": "inv_1042", "amount": 4900 } }
```

Reply with any `2xx` to acknowledge.

## API endpoints

Every route is also documented, with schemas and a "try it out" console, at `/api/docs` (Swagger UI) and `/api/openapi.json`. *Session* routes use the httpOnly cookie set by login; *API key* routes use `Authorization: Bearer <key>`. Collections accept `limit`, `cursor` and filter query parameters (for example `GET /api/projects/:projectId/deliveries?status=dead&limit=20`). Errors share one JSON shape, `{ "error": { "code", "message" } }`, with 400 for invalid input, 401 unauthenticated, 404 unknown or not yours, 429 rate limited.

<!-- api-endpoints:start (generated by scripts/readme-endpoints.mjs from backend/openapi.json) -->
**Auth**

| Method | Path | Auth | Purpose | Success |
| --- | --- | --- | --- | --- |
| `POST` | `/api/auth/signup` | Public | Create an account | 201 |
| `POST` | `/api/auth/login` | Public | Log in | 200 |
| `POST` | `/api/auth/refresh` | Public | Rotate the refresh token | 200 |
| `POST` | `/api/auth/logout` | Public | Log out | 204 |
| `POST` | `/api/auth/forgot-password` | Public | Request a password reset email | 200 |
| `POST` | `/api/auth/reset-password` | Public | Set a new password from an emailed token | 200 |

**Profile**

| Method | Path | Auth | Purpose | Success |
| --- | --- | --- | --- | --- |
| `GET` | `/api/me` | Session | Get the signed-in user | 200 |
| `PATCH` | `/api/me` | Session | Update profile name | 200 |
| `DELETE` | `/api/me` | Session | Delete the account | 204 |
| `POST` | `/api/me/password` | Session | Change password | 200 |

**Projects**

| Method | Path | Auth | Purpose | Success |
| --- | --- | --- | --- | --- |
| `GET` | `/api/projects` | Session | List your projects | 200 |
| `POST` | `/api/projects` | Session | Create a project | 201 |
| `GET` | `/api/projects/:projectId` | Session | Get a project | 200 |
| `PATCH` | `/api/projects/:projectId` | Session | Rename a project or change its settings | 200 |
| `DELETE` | `/api/projects/:projectId` | Session | Delete a project and all its data | 204 |

**API keys**

| Method | Path | Auth | Purpose | Success |
| --- | --- | --- | --- | --- |
| `GET` | `/api/projects/:projectId/api-keys` | Session | List API keys | 200 |
| `POST` | `/api/projects/:projectId/api-keys` | Session | Create an API key | 201 |
| `DELETE` | `/api/projects/:projectId/api-keys/:keyId` | Session | Revoke an API key | 200 |

**Event types**

| Method | Path | Auth | Purpose | Success |
| --- | --- | --- | --- | --- |
| `GET` | `/api/projects/:projectId/event-types` | Session | List the event-type catalog | 200 |
| `POST` | `/api/projects/:projectId/event-types` | Session | Create an event type | 201 |
| `PATCH` | `/api/projects/:projectId/event-types/:typeId` | Session | Update or archive an event type | 200 |
| `DELETE` | `/api/projects/:projectId/event-types/:typeId` | Session | Delete an event type | 204 |

**Endpoints**

| Method | Path | Auth | Purpose | Success |
| --- | --- | --- | --- | --- |
| `GET` | `/api/projects/:projectId/endpoints` | Session | List endpoints | 200 |
| `POST` | `/api/projects/:projectId/endpoints` | Session | Create an endpoint | 201 |
| `GET` | `/api/projects/:projectId/endpoints/:endpointId` | Session | Get an endpoint | 200 |
| `PUT` | `/api/projects/:projectId/endpoints/:endpointId` | Session | Replace an endpoint | 200 |
| `PATCH` | `/api/projects/:projectId/endpoints/:endpointId` | Session | Update an endpoint | 200 |
| `DELETE` | `/api/projects/:projectId/endpoints/:endpointId` | Session | Delete an endpoint | 204 |
| `GET` | `/api/projects/:projectId/endpoints/:endpointId/secret` | Session | Reveal the signing secret(s) | 200 |
| `POST` | `/api/projects/:projectId/endpoints/:endpointId/rotate-secret` | Session | Rotate the signing secret | 200 |
| `POST` | `/api/projects/:projectId/endpoints/:endpointId/test` | Session | Send a test event | 200 |
| `GET` | `/api/projects/:projectId/endpoints/:endpointId/stats` | Session | Endpoint health (last 24h) | 200 |

**Events**

| Method | Path | Auth | Purpose | Success |
| --- | --- | --- | --- | --- |
| `POST` | `/api/v1/events` | API key | Send an event | 200, 202 |
| `GET` | `/api/projects/:projectId/events` | Session | List events | 200 |
| `GET` | `/api/projects/:projectId/events/:eventId` | Session | Get an event with its deliveries | 200 |
| `POST` | `/api/projects/:projectId/events/:eventId/resend` | Session | Resend an event to one endpoint | 202 |

**Deliveries**

| Method | Path | Auth | Purpose | Success |
| --- | --- | --- | --- | --- |
| `GET` | `/api/projects/:projectId/deliveries` | Session | List deliveries | 200 |
| `POST` | `/api/projects/:projectId/deliveries/replay` | Session | Bulk replay failed or dead deliveries | 202 |
| `GET` | `/api/projects/:projectId/deliveries/:deliveryId` | Session | Get a delivery with every attempt | 200 |
| `POST` | `/api/projects/:projectId/deliveries/:deliveryId/retry` | Session | Retry one failed or dead delivery | 202 |

**Stats**

| Method | Path | Auth | Purpose | Success |
| --- | --- | --- | --- | --- |
| `GET` | `/api/projects/:projectId/stats` | Session | Dashboard statistics | 200 |

**Health**

| Method | Path | Auth | Purpose | Success |
| --- | --- | --- | --- | --- |
| `GET` | `/healthz` | Public | Liveness probe | 200 |
| `GET` | `/readyz` | Public | Readiness probe (MongoDB and Redis) | 200 |
<!-- api-endpoints:end -->

The backend also serves a small landing page at `/` with `express.static()` from `backend/public`.

## Verifying signatures

Each request carries `webhook-id` (stable across retries: use it to deduplicate), `webhook-timestamp` (Unix seconds) and `webhook-signature`:

```
webhook-signature: v1,<base64(HMAC-SHA256(key, "<id>.<timestamp>.<raw body>"))>
```

`key` is the base64-decoded part of the endpoint's `whsec_…` secret. While a secret rotation is in its 24-hour grace period the header carries two signatures separated by a space; accept the request if any matches. To verify safely:

1. Use the **raw** request body, byte for byte, not re-serialized JSON.
2. Reject timestamps more than **5 minutes** from your clock (replay protection).
3. Compare signatures in **constant time**.

Copy-ready Node.js, Python and Go implementations are on every endpoint's page in the dashboard and in the docs at `/docs#verifying-signatures`. The mock receiver can also check signatures for you: `POST …:4100/anything?secret=whsec_…`.

## Testing

| Where | Command | What it covers |
| --- | --- | --- |
| `backend/` | `npm test` | Unit tests (signing, backoff, SSRF guard, crypto), integration tests with `mongodb-memory-server` (auth, CRUD, ingestion, delivery engine against a local server, replay, logs, stats, OpenAPI contract, seed), and queue tests against a real Redis (skipped, with a warning, if none is reachable) |
| `frontend/` | `npm test` | Component tests (DataTable, SecretField, ThemeToggle, forms, dialogs), the API client's refresh logic, form rules, and the signature-verification snippet |
| `frontend/` | `npm run test:e2e` | Playwright against a running stack: (1) sign up, create a project and API key, add an endpoint, send an event, see it delivered, force a failure, retry it; (2) an axe-core WCAG 2.1 A/AA audit of every page, dialog, menu and popover in both themes, including colour contrast |

### Testing with Postman

`postman/` holds a collection (48 requests, 87 assertions) and a local environment. It exercises every resource with **successful and unsuccessful** requests: no session (401), invalid input (400), unknown or malformed ids (404 / 400), duplicate sign-up (409), a wrong password, a wrong or revoked API key, an idempotency-key replay, and all five HTTP methods (GET, POST, PUT, PATCH, DELETE). Start the API (see Local development), then either import both JSON files into Postman and run the collection, or from the terminal:

```bash
npx newman run postman/HookRelay.postman_collection.json -e postman/HookRelay.postman_environment.json
```

The collection signs up a fresh user on every run and deletes what it created. The auth endpoints are rate limited; if a run reports 429, wait a few minutes or restart the API. `node postman/build.mjs` regenerates the JSON from its readable request list.

Each folder also has `npm run lint` and `npm run typecheck`. To run the end-to-end test:

```bash
docker compose up --build -d --wait
cd frontend && npm install && npx playwright install chromium
E2E_BASE_URL=http://localhost:8080 E2E_RECEIVER_URL=http://mock-receiver:4100 npm run test:e2e
```

(`E2E_RECEIVER_URL` is the receiver as the *worker* sees it; `E2E_RECEIVER_ADMIN_URL`, default `http://localhost:4100`, is how the test inspects it.)

## Keeping the API contract in sync

```bash
cd backend  && npm run openapi:export   # Zod schemas -> backend/openapi.json
cd frontend && npm run gen:api          # openapi.json -> src/types/api.d.ts
```

A backend test fails if a route is missing from (or extra in) the OpenAPI document, if `openapi.json` is stale, or if a real response does not match its documented schema.

## Repo tooling

Husky runs `lint-staged` before each commit, linting only the folder a staged file belongs to. After cloning, run `npm install` at the repo root once (this installs the hook; it needs a git repository).

## Deployment

| Part | Host | URL |
| --- | --- | --- |
| Frontend | Vercel | https://hook-relay-nu.vercel.app |
| Backend API | Render | https://hookrelay-oaql.onrender.com |

- **Frontend:** set `VITE_API_URL` to the API URL at build time. `frontend/vercel.json` rewrites every path to `index.html` so client-side routes survive a reload.
- **Backend:** set the required variables above, `NODE_ENV=production`, `CORS_ORIGINS` and `APP_URL` to the frontend URL, and keep `ALLOW_PRIVATE_TARGETS=false`. The delivery worker must run too, or deliveries stay `pending`: either as its own process (`node dist/worker.js`) or, on a single free instance, with `RUN_WORKER_IN_API=true` (deliveries and retries pause while the instance sleeps).
- The two hosts are different sites, so the session cookie is `SameSite=None; Secure`. Browsers that block third-party cookies may not keep users signed in.

## Repository

The code lives at https://github.com/hook-relay-team/HookRelay.

`.gitignore` already keeps `.env`, `node_modules`, build output and test artifacts out of the repository. Only `.env.example` files are committed.

## Operational notes

- **Scaling**: run more `worker` containers for throughput. API replicas are fine too, but the per-API-key rate limit is counted per process.
- **Retention**: events, deliveries and attempts expire automatically after each project's retention period (default 30 days) through MongoDB TTL indexes.
- **Shutdown**: on `SIGTERM` the worker stops taking jobs and finishes the ones in flight (compose gives it 90 s).
- **Security headers**: the `web` image (nginx) sends a strict Content-Security-Policy (no inline or `eval` scripts), `X-Frame-Options: DENY`, `nosniff`, a referrer policy and a permissions policy; they live in `frontend/security-headers.conf`. If you add third-party scripts, fonts or APIs to the app, extend the policy there. The API sends its own headers (helmet).
- **Backups**: MongoDB holds everything durable. Redis only holds the queue; the sweeper rebuilds it from MongoDB if it is lost.

See [`backend/README.md`](backend/README.md) and [`frontend/README.md`](frontend/README.md) for each project.
