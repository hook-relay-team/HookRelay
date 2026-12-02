import { defineConfig, devices } from '@playwright/test';

/**
 * E2E tests drive a RUNNING stack (API, worker, MongoDB, Redis, mock receiver, web):
 *   docker compose up --build -d --wait
 *   E2E_BASE_URL=http://localhost:8080 E2E_RECEIVER_URL=http://mock-receiver:4100 npm run test:e2e
 *
 * E2E_BASE_URL            where the browser opens the app (default: the Vite dev server)
 * E2E_RECEIVER_URL        the mock receiver as the WORKER reaches it (inside Docker: mock-receiver)
 * E2E_RECEIVER_ADMIN_URL  the mock receiver as THIS machine reaches it (to inspect what it got)
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
