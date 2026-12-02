# HookRelay: project report

**Course:** IT645 · **Stack:** MongoDB, Express, React, Node.js (MERN), TypeScript

HookRelay is a webhook-delivery platform. A customer's backend sends one API call per event; HookRelay stores it, delivers it to every subscribed endpoint, signs each request, retries failures with exponential backoff, and keeps a log of every attempt that can be inspected and replayed. See the [README](README.md) for installation and the full API list.

## 1. Major functionality

| Area | What it does |
| --- | --- |
| Accounts | Sign up, log in, log out, forgot/reset password, email verification, profile. JWT access token plus a rotating refresh token in httpOnly cookies |
| Projects | Each project isolates its own API keys, event types, endpoints, events and deliveries; retention is configurable |
| Endpoints | Create, view, replace (PUT), update (PATCH) and delete receiving URLs; per-endpoint secret, headers, timeout and rate limit; secret rotation with a 24-hour overlap; automatic disabling after repeated failures |
| Events | Ingested over `POST /api/v1/events` with an API key; idempotency keys prevent duplicates; fan-out to every subscribed endpoint |
| Deliveries | A separate worker signs (HMAC-SHA256, Standard Webhooks format) and sends, honours `Retry-After`, makes up to 8 attempts, and records request, response, duration and error for every attempt; replay one or many |
| Observability | Dashboard with success rate, latency percentiles and charts; filterable event and delivery logs |
| Safety | SSRF guard (DNS resolved and pinned, private ranges blocked, no redirects), secrets encrypted at rest, hashed API keys, rate limits, strict Content-Security-Policy |
| Docs | In-app documentation, a Swagger UI at `/api/docs`, and an OpenAPI contract that the frontend's types are generated from |

## 2. Screenshots

### Public site

![Landing page](docs/report/01-landing.jpg)
*Landing page: scroll-aware header, gradients and abstract shapes, product screenshots.*

![Login](docs/report/02-login.jpg)
*Login.*

![Sign-up validation](docs/report/03-signup-validation.jpg)
*Invalid input is rejected with field-level messages.*

![Documentation with live GitHub data](docs/report/10-docs-github-api.jpg)
*In-app documentation. The card under "Verifying signatures" is loaded live from the third-party GitHub REST API (`api.github.com`), with loading, success and error-with-retry states.*

### Application

![Dashboard](docs/report/04-dashboard.jpg)
*Dashboard: events, deliveries, success rate, latency and what needs attention.*

![Endpoints](docs/report/05-endpoints.jpg)
*Endpoints list.*

![Endpoint detail](docs/report/06-endpoint-detail.jpg)
*Endpoint detail: configuration, signing secret, health and recent deliveries.*

![Events](docs/report/07-events.jpg)
*Events log with search and filters.*

![Deliveries](docs/report/08-deliveries.jpg)
*Deliveries filtered to dead ones, ready to replay.*

![Delivery detail](docs/report/09-delivery-detail.jpg)
*One delivery with every attempt: the request sent, the response received and the failure reason.*

![API keys](docs/report/13-api-keys.jpg)
*API keys: the full key is shown once, then only a prefix.*

![Dark theme](docs/report/14-dashboard-dark.jpg)
*Dark theme.*

![Phone dashboard](docs/report/15-mobile-dashboard.jpg) ![Phone landing page](docs/report/16-mobile-landing.jpg)
*Responsive layout on a phone.*

### API

![Swagger UI](docs/report/11-swagger.jpg)
*Interactive API reference generated from the same Zod schemas that validate requests.*

![API landing page](docs/report/12-api-static-page.jpg)
*The API's landing page, served by `express.static()` from `backend/public`.*

## 3. How the guidelines are met

| Guideline | Where |
| --- | --- |
| **A** Frontend → backend → database, complete flow | The Playwright test signs up, creates a project and API key, adds an endpoint, sends an event, sees it delivered, forces a failure and retries it |
| **B** Semantic HTML, responsive, Tailwind, function components, hooks, React Router, fetch, loading/success/error states | `frontend/src`; axe WCAG audit of every page in both themes; layouts checked from 360 to 1920 px. `useState`, `useEffect`, `useRef` and `useContext` are all used (for example `ThemeProvider` for context, the landing page for refs) |
| **B** Third-party Web API | GitHub REST API on the Docs page (`features/public/github.ts`, `SpecCard.tsx`) |
| **C** RESTful URLs, route and query parameters, all five HTTP methods, status codes | `GET`, `POST`, `PUT` (replace endpoint), `PATCH`, `DELETE` under `/api/projects/:projectId/...`; filters and paging as query parameters; 200/201/202/204/400/401/404/409/429/500 |
| **C** Middleware, JWT, protected routes, `express.json`, `express.static`, CORS, logging, error handling | `backend/src/app.ts` and `backend/src/middlewares/` (custom: `requireAuth`, `requireProject`, `validate`, `requestId`, `apiLimiter`, `errorHandler`) |
| **C** `.env` and `.gitignore`; routes / controllers / models / middleware; schemas in `/models`; Mongoose; CRUD | `backend/.env.example`; `backend/src/{routes,controllers,models,middlewares}` |
| **D** Postman: all major endpoints, success and failure, authentication, invalid input | `postman/` (see below) |
| **E** Structure, ES6+, naming, reuse, GitHub, README, report | README (description, install, structure, endpoints, env variables), this report, shared component library (`frontend/src/components`) |

## 4. Testing

| Suite | Result |
| --- | --- |
| Backend (Vitest, Supertest, in-memory MongoDB, real Redis for queue tests) | 84 tests |
| Frontend (Vitest, Testing Library) | 43 tests |
| End-to-end (Playwright) | full flow, plus an axe accessibility audit in light and dark with zero violations |
| Postman collection (Newman) | 48 requests, 87 assertions, 0 failures |

Newman run against the live API:

```
┌─────────────────────────┬───────────────────┬──────────────────┐
│                         │          executed │           failed │
├─────────────────────────┼───────────────────┼──────────────────┤
│              iterations │                 1 │                0 │
│                requests │                48 │                0 │
│            test-scripts │                48 │                0 │
│              assertions │                87 │                0 │
└─────────────────────────┴───────────────────┴──────────────────┘
```

The collection covers unsuccessful requests as deliberately as successful ones: no session (401), invalid sign-up and bodies (400), duplicate email (409), wrong password, unknown and malformed ids (404 / 400), a wrong and a revoked API key (401), an idempotent replay (200, not a second event) and an invalid filter (400). Run it with `npx newman run postman/HookRelay.postman_collection.json -e postman/HookRelay.postman_environment.json`.

## 5. Team contributions

*To be completed by the team before the demonstration. Each member should be able to explain their part of the code, and each should have contributed to the frontend, the backend and testing.*

| Member | Major module | Frontend | Backend | Testing |
| --- | --- | --- | --- | --- |
| *name* | *e.g. authentication and accounts* | *pages, forms* | *routes, controller, service, model* | *unit, integration, Postman cases* |
| *name* | *e.g. endpoints and secrets* | | | |
| *name* | *e.g. events and deliveries* | | | |

## 6. Deployment

Not yet deployed. The application runs locally with `docker compose up --build` (see the README); a hosted URL will be added here once chosen.
