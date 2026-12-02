// Regenerates the product screenshots on the landing page (public/screens/*.webp, light and dark).
//
// They are captures of the real app, so it needs a running stack with demo data:
//   (backend) npm run seed     then start the API, worker and mock receiver
//   (frontend) npm run dev     then:  npm run screens
//
// Env: HOOKRELAY_URL (default http://localhost:5173), DEMO_EMAIL / DEMO_PASSWORD (the seed's demo user).
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync, statSync } from 'node:fs';

const OUT = process.argv[2] ?? 'public/screens';
mkdirSync(OUT, { recursive: true });
const BASE = process.env.HOOKRELAY_URL ?? 'http://localhost:5173';
const b = await chromium.launch();

// WebP via the browser's own encoder: no extra dependency.
const encoder = await (await b.newContext()).newPage();
async function toWebp(png) {
  const b64 = await encoder.evaluate(async (data) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + data;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    return c.toDataURL('image/webp', 0.86).split(',')[1];
  }, png.toString('base64'));
  return Buffer.from(b64, 'base64');
}

// one login, reused for every context
const first = await b.newContext({ baseURL: BASE });
const lp = await first.newPage();
await lp.goto('/login');
await lp.getByLabel('Email').fill(process.env.DEMO_EMAIL ?? 'demo@hookrelay.dev');
await lp.getByLabel('Password').fill(process.env.DEMO_PASSWORD ?? 'demo-password-123');
await lp.getByRole('button', { name: 'Sign in' }).click();
await lp.waitForURL(/\/p\//);
const base = new URL(lp.url()).pathname;
const apiBase = base.replace('/p/', '/api/projects/');
const get = (path) => lp.evaluate(async (u) => (await fetch(u)).json(), apiBase + path);
const state = await first.storageState();
const eps = (await get('/endpoints')).endpoints;
const billing = eps.find((e) => e.url.includes('/billing'));
// the dead delivery with the most attempts makes the best timeline
const dead = (await get('/deliveries?status=dead&limit=60')).deliveries.sort(
  (a, z) => z.attemptCount - a.attemptCount,
)[0];
await first.close();
console.log('timeline delivery has', dead.attemptCount, 'attempts');

const W = 1440;
const shots = [
  {
    name: 'dashboard',
    path: '',
    h: 900,
    ready: async (p) => {
      await p.waitForSelector('svg.recharts-surface');
      await p.getByText('Needs attention').waitFor();
    },
  },
  {
    name: 'deliveries',
    path: '/deliveries',
    h: 900,
    ready: async (p) => {
      await p.locator('tbody tr').first().waitFor();
    },
  },
  {
    name: 'delivery',
    path: `/deliveries/${dead.id}`,
    h: 1150,
    ready: async (p) => {
      await p
        .getByText(/^Attempt \d/)
        .first()
        .waitFor();
    },
  },
  {
    name: 'endpoint',
    path: `/endpoints/${billing.id}`,
    h: 1000,
    ready: async (p) => {
      await p.getByText('Success rate (24h)').waitFor();
      await p.getByText('Recent attempts').waitFor();
    },
  },
];

for (const theme of ['light', 'dark']) {
  for (const s of shots) {
    const c = await b.newContext({
      baseURL: BASE,
      viewport: { width: W, height: s.h },
      deviceScaleFactor: 1.5,
      colorScheme: theme,
      storageState: state,
    });
    await c.addInitScript((t) => localStorage.setItem('hr-theme', t), theme);
    const p = await c.newPage();
    await p.goto(base + s.path);
    await p.locator('h1').first().waitFor();
    await s.ready(p);
    await p.waitForTimeout(900);
    const png = await p.screenshot({ type: 'png' });
    const webp = await toWebp(png);
    const file = `${OUT}/${s.name}-${theme}.webp`;
    writeFileSync(file, webp);
    console.log(
      `${s.name}-${theme}.webp  ${Math.round(statSync(file).size / 1024)} KB  ${W * 1.5}x${s.h * 1.5}`,
    );
    await c.close();
  }
}
await b.close();
