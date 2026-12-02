/// <reference lib="dom" />
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * WCAG 2.1 A/AA audit (axe-core, in a real browser) of every page and of the dialogs, menus and
 * popovers, in both themes. It fails on any violation, including colour contrast.
 *
 * The `region` rule is off: it flags content that Radix portals out of the page (menus, popovers),
 * which carries the correct menu/dialog roles. Modal selects are not scanned while open: Radix
 * deliberately hides the rest of the page from assistive tech then.
 */
const RECEIVER = (process.env.E2E_RECEIVER_URL ?? 'http://localhost:4100').replace(/\/$/, '');

async function expectAccessible(page: Page, label: string) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
    .disableRules(['region'])
    .analyze();
  const report = violations.map((v) => {
    const first = v.nodes[0];
    const contrast = first?.any.find((a) => a.id === 'color-contrast')?.data as
      { contrastRatio: number; fgColor: string; bgColor: string } | undefined;
    return `${v.id} (${v.impact}) x${v.nodes.length}: ${first?.target.join(' ')}${
      contrast ? ` [${contrast.contrastRatio}:1, ${contrast.fgColor} on ${contrast.bgColor}]` : ''
    }`;
  });
  expect(report, `accessibility violations on "${label}"`).toEqual([]);
}

for (const theme of ['light', 'dark'] as const) {
  test(`no accessibility violations in the ${theme} theme`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.emulateMedia({ colorScheme: theme });

    // ------------------------------------------------------------ public pages
    for (const path of ['/', '/docs', '/login', '/signup', '/forgot-password']) {
      await page.goto(path);
      await page.locator('h1').first().waitFor();
      // The landing page reveals sections as they scroll in: visit them all, then let the
      // animations finish, so axe measures final colours rather than a mid-fade frame.
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += 400) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 80));
        }
        window.scrollTo(0, 0);
      });
      await page.waitForTimeout(2200);
      await expectAccessible(page, `public ${path}`);
    }

    // ------------------------------------------------------------ data, through the API
    const email = `a11y-${theme}-${Date.now()}@example.com`;
    const post = async (url: string, data?: object, headers?: Record<string, string>) => {
      const res = await page.request.post(url, { data, headers });
      expect(res.ok(), `${url} -> ${res.status()}`).toBe(true);
      return (await res.json()) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- test helper over loosely typed JSON
    };
    await post('/api/auth/signup', { email, name: 'A11y Tester', password: 'a11y-password-123' });
    const project = (await post('/api/projects', { name: 'A11y project' })).project.id as string;
    const api = `/api/projects/${project}`;
    const patch = async (url: string, data: object) =>
      expect((await page.request.patch(url, { data })).ok()).toBe(true);
    await patch(api, { settings: { maxAttempts: 1 } }); // failures go straight to "dead"

    const key = (await post(`${api}/api-keys`, { name: 'a11y key' })).apiKey.key as string;
    await post(`${api}/event-types`, { name: 'a11y.created', examplePayload: { id: 1 } });
    const good = (
      await post(`${api}/endpoints`, { url: `${RECEIVER}/a11y-ok`, description: 'Healthy' })
    ).endpoint;
    const bad = (
      await post(`${api}/endpoints`, {
        url: `${RECEIVER}/a11y-bad?status=500`,
        description: 'Failing',
      })
    ).endpoint;
    const off = (await post(`${api}/endpoints`, { url: `${RECEIVER}/a11y-off`, enabled: false }))
      .endpoint;
    const send = (eventType: string) =>
      post('/api/v1/events', { eventType, payload: { n: 1 } }, { Authorization: `Bearer ${key}` });
    await send('a11y.created');
    const event = await send('a11y.created');

    // wait for the worker to settle every delivery (one succeeded + one dead per event)
    await expect(async () => {
      const list = (await (await page.request.get(`${api}/deliveries?limit=50`)).json()) as {
        deliveries: { status: string }[];
      };
      expect(list.deliveries.length).toBe(4);
      expect(list.deliveries.every((d) => ['succeeded', 'dead'].includes(d.status))).toBe(true);
    }).toPass({ timeout: 60_000, intervals: [500, 1000, 2000] });
    const dead = (
      (await (await page.request.get(`${api}/deliveries?status=dead&limit=1`)).json()) as {
        deliveries: { id: string }[];
      }
    ).deliveries[0]!.id;
    void off;

    // ------------------------------------------------------------ app pages
    const pages: [string, string][] = [
      ['dashboard', ''],
      ['endpoints', '/endpoints'],
      ['endpoint detail', `/endpoints/${good.id}`],
      ['failing endpoint detail', `/endpoints/${bad.id}`],
      ['disabled endpoint detail', `/endpoints/${off.id}`],
      ['event types', '/event-types'],
      ['events', '/events'],
      ['event detail', `/events/${event.id}`],
      ['deliveries', '/deliveries'],
      ['delivery detail', `/deliveries/${dead}`],
      ['api keys', '/api-keys'],
      ['settings', '/settings'],
      ['account', '/account'],
    ];
    for (const [label, path] of pages) {
      await page.goto(`/p/${project}${path}`);
      await page.locator('h1').first().waitFor();
      if (label === 'dashboard') await page.waitForSelector('svg.recharts-surface');
      await page.waitForTimeout(800);
      await expectAccessible(page, label);
    }

    // ------------------------------------------------------------ dialogs, menus, popovers
    const state = async (label: string, open: () => Promise<unknown>, close = 'Escape') => {
      await open();
      await page.waitForTimeout(400);
      await expectAccessible(page, label);
      await page.keyboard.press(close);
      await page.waitForTimeout(200);
    };
    await page.goto(`/p/${project}/endpoints`);
    await page.locator('tbody tr').first().waitFor();
    await state('add-endpoint dialog', () =>
      page.getByRole('button', { name: 'Add endpoint', exact: true }).click(),
    );
    await state('add-endpoint dialog with the event-type picker open', async () => {
      await page.getByRole('button', { name: 'Add endpoint', exact: true }).click();
      await page.getByRole('combobox', { name: /event types/i }).click();
    });
    await page.keyboard.press('Escape');
    await state('row actions menu', () =>
      page
        .getByRole('button', { name: /Actions for/ })
        .first()
        .click(),
    );
    await state('command palette', () => page.keyboard.press('Control+k'));
    await state('theme menu', () => page.getByRole('button', { name: /^Theme:/ }).click());
    await state('project switcher', () =>
      page.getByRole('button', { name: /Switch project/ }).click(),
    );
    await state('account menu', () => page.getByRole('button', { name: /Account menu/ }).click());

    await page.goto(`/p/${project}/endpoints/${good.id}`);
    await page.getByRole('heading', { name: 'Delivery log' }).waitFor();
    await state(
      'secret revealed',
      () => page.getByRole('button', { name: 'Reveal signing secret' }).click(),
      'Tab',
    );
    await state('rotate-secret confirmation', () =>
      page.getByRole('button', { name: 'Rotate signing secret' }).click(),
    );
    await state('delete confirmation (type to confirm)', () =>
      page.getByRole('button', { name: 'Delete endpoint' }).click(),
    );
    await state('edit-endpoint dialog', () =>
      page.getByRole('button', { name: 'Edit', exact: true }).click(),
    );
    await state(
      'test-event result',
      async () => {
        await page.getByRole('button', { name: 'Send test event' }).click();
        await page.getByText('Test event result').waitFor();
      },
      'Tab',
    );

    await page.goto(`/p/${project}/deliveries`);
    await page.locator('tbody tr').first().waitFor();
    await state('date-range popover', () => page.getByRole('button', { name: /Date:/ }).click());
    await state('replay confirmation', () =>
      page.getByRole('button', { name: 'Replay failed' }).click(),
    );

    await page.goto(`/p/${project}/event-types`);
    await state('new event type dialog', () =>
      page.getByRole('button', { name: 'New event type' }).click(),
    );
    await page.goto(`/p/${project}/api-keys`);
    await state('create API key dialog', () =>
      page.getByRole('button', { name: 'Create API key' }).first().click(),
    );
    await page.goto(`/p/${project}/settings`);
    await state('delete project confirmation', () =>
      page.getByRole('button', { name: 'Delete project…' }).click(),
    );
    await page.goto(`/p/${project}/account`);
    await state('delete account dialog', () =>
      page.getByRole('button', { name: 'Delete account…' }).click(),
    );
  });
}
