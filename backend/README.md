# HookRelay backend

Express 5 + TypeScript API, BullMQ delivery worker and a mock webhook receiver. MongoDB (Mongoose) for data, Redis for the queue. See the [root README](../README.md) for the big picture and the full environment variable table.

## Run it

```bash
cp .env.example .env     # set JWT_ACCESS_SECRET and ENCRYPTION_KEY
npm install
npm run dev              # API with watch mode (http://localhost:4000)
npm run worker           # delivery worker (separate process)
npm run mock-receiver    # optional receiver on :4100
npm run seed             # optional demo data (demo@hookrelay.dev / demo-password-123)
```

Needs MongoDB 7+ and Redis. The API and the worker are separate entry points (`src/server.ts`, `src/worker.ts`) sharing the same code; run as many workers as you like.

## Scripts

| Script | What it does |
| --- | --- |
| `dev` | API with `tsx watch` |
| `worker` | Delivery worker (graceful shutdown on `SIGTERM`) |
| `mock-receiver` | Test receiver: logs requests, verifies signatures, can return failures/delays |
| `seed` | Replaces the demo user/project with fresh demo data |
| `build` / `start` | Compile to `dist/` / run `dist/server.js` |
| `lint` / `typecheck` / `test` | ESLint, `tsc --noEmit`, Vitest |
| `openapi:export` | Writes `openapi.json` from the Zod schemas |

## Layout

```
src/
  config/       Zod-validated environment (exits on bad config)
  routes/       URL -> controller wiring, validation middleware per route
  controllers/  thin HTTP adapters
  services/     business logic (auth, projects, endpoints, ingestion, delivery engine, logs, stats)
  models/       Mongoose schemas and indexes (incl. TTL on expiresAt)
  middlewares/  auth, apiKeyAuth, validate, errorHandler, rateLimit, requestId, projectAccess
  schemas/      Zod schemas: source of truth for validation AND the OpenAPI document
  queues/       BullMQ queue
  workers/      delivery worker
  lib/          signing, ssrf-guard, crypto, backoff, throttle, http-delivery, logger, mailer
  docs/         OpenAPI registry (every route is registered here)
  mock-receiver/  standalone receiver app
  scripts/      seed, openapi export
tests/          Vitest: unit, integration (mongodb-memory-server), queue (real Redis)
```

## Mock receiver

`POST` any path on `http://localhost:4100`. Query parameters steer the response, so you can exercise retries:

| Parameter | Effect |
| --- | --- |
| `status=500` | respond with that status |
| `delay=3000` | wait that many ms first |
| `failRate=0.5` | fail (500) that fraction of requests at random |
| `status=429&retryAfter=30` | rate limit with a `Retry-After` header |
| `secret=whsec_…` | verify the signature against this secret (comma-separate several) |

`GET /received` lists the last 100 requests (with the signature verdict); `DELETE /received` clears them.

## Things worth knowing

- **Errors** always look like `{ "error": { "code", "message", "details?" } }`; no stack traces in production.
- **Every query is scoped to the caller's project**: other users' ids answer 404, never 403/200.
- **Retention** is enforced by TTL indexes on a per-document `expiresAt`, because a TTL index cannot read a per-project setting. Changing a project's retention rewrites `expiresAt` on its existing data.
- **Delivery statuses**: `pending`, `delivering`, `succeeded`, `retrying`, `dead` (gave up), and `failed` (parked because the endpoint was disabled: nothing was attempted).
- The dashboard statistics use `$percentile`, so MongoDB must be 7.0 or newer.
- Queue tests (`tests/queue.test.ts`) use Redis database 15 (`TEST_REDIS_URL` to override) and are skipped with a warning when no Redis is reachable.
