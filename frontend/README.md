# HookRelay frontend

React 19 + Vite + TypeScript dashboard, landing page and docs. Tailwind CSS v4 (CSS-first tokens), Radix primitives wrapped in our own components, TanStack Query and Table, React Router (data router), React Hook Form + Zod. See the [root README](../README.md) for the whole system.

## Run it

```bash
cp .env.example .env     # optional
npm install
npm run dev              # http://localhost:5173, proxies /api to http://localhost:4000
```

Start the backend (and its worker) first, see [`../backend/README.md`](../backend/README.md).

## Scripts

| Script                        | What it does                                                                                       |
| ----------------------------- | -------------------------------------------------------------------------------------------------- |
| `dev` / `build` / `preview`   | Vite dev server / production build (`tsc -b && vite build`) / preview the build                    |
| `lint` / `typecheck` / `test` | ESLint, `tsc -b --noEmit`, Vitest + Testing Library                                                |
| `test:e2e`                    | Playwright against a running stack (see the root README for the environment variables)             |
| `screens`                     | Re-captures the landing page's product screenshots (`public/screens`) from a running, seeded stack |
| `gen:api`                     | Regenerates `src/types/api.d.ts` from `../backend/openapi.json`                                    |

After a backend schema change: `cd ../backend && npm run openapi:export`, then `npm run gen:api` here. CI fails if either file is stale.

## Layout

```
src/
  app/          router, providers, layouts, command palette, navigation
  components/   the reusable component library (import from '@/components')
    ui/ layout/ data/ status/ code/ feedback/ forms/ theme/
  features/     one folder per area: auth, projects, endpoints, event-types, api-keys,
                events, deliveries, dashboard, settings, account, docs, public
  lib/          typed API client, query keys, formatting, URL filter state
  stores/       small client-side state (Zustand): sidebar, palette, last project
  styles/       Tailwind v4 theme: every colour is a semantic CSS variable
  types/        api.d.ts (generated) + friendly aliases
e2e/            Playwright tests
```

## Notes

- **Theme**: light, dark and system, saved in `localStorage` (`hr-theme`). `public/theme-init.js` (a blocking script in `index.html`) applies it before first paint so there is no flash; keep it in step with `ThemeProvider`.
- **API client** (`src/lib/api.ts`): typed from the OpenAPI types; on a `401` it refreshes the session once (shared across parallel requests) and replays the request.
- **Query keys** all live in `src/lib/query-keys.ts`.
- **Filters** on the events/deliveries pages are kept in the URL, so views can be shared and survive reloads.
- **Homepage and the dashboard entry**: `/` is the homepage for everyone, signed in or not (signed-in users see "Open dashboard" instead of "Sign in"). `/app` is the way into the dashboard: it sends you to your last used project, or to onboarding if you have none. Signing in, "project not found" and project deletion all go to `/app`; the sidebar logo, the account menu ("Home page") and the ⌘K palette go back to `/`.
- **Landing page motion** (`features/public/LandingPage.tsx`, built with `motion/react`): only `transform` and `opacity` are animated; entrances ease out; sections reveal once as they scroll in; numbers count up; the hero screenshot tilts flat as you scroll; the retry timeline draws itself. The one looping element (the "live deliveries" panel) runs only while it is on screen. `MotionConfig reducedMotion="user"` plus explicit checks turn movement off, and make the panel static and the numbers final, for visitors who prefer reduced motion. Keep any new animation to the same rules.
- **Landing page screenshots** are real captures of the app in both themes (`public/screens/*.webp`); regenerate them with `npm run screens` after a visible UI change (needs the seeded stack running).
- **Dev gallery**: in development, `/_components` shows every component in the active theme, which is the quickest way to check both themes.
- **Production image**: nginx serves the build and proxies `/api` to the `api` service, so the browser sees a single origin. It sends a strict Content-Security-Policy (`security-headers.conf`): no inline scripts (the theme bootstrap is `public/theme-init.js`), no `eval` (Zod's JIT is switched off in `src/zod-config.ts`, which must stay the first import of `main.tsx`), and no `data:` assets (`build.assetsInlineLimit: 0`).
- **Layout breakpoints**: the sidebar appears at `lg` (1024px); below that the app uses the top bar and a sheet. Secondary table columns appear at `xl` (1280px) and can be hidden per column with `meta: { className: 'hidden xl:table-cell' }` (see `colClass` in `DataTable`). Tables are checked to need no sideways scrolling from 360px to 1920px.
- **Accessibility**: `e2e/a11y.spec.ts` runs axe-core (WCAG 2.1 A/AA + best practices) over every screen and open dialog/menu in light and dark, and fails on any violation. Syntax highlighting uses Shiki's high-contrast themes because the default GitHub light/dark colours fail AA contrast.
