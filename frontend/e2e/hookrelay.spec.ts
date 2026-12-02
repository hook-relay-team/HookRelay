import { expect, test, type Page } from '@playwright/test';

const RECEIVER = (process.env.E2E_RECEIVER_URL ?? 'http://localhost:4100').replace(/\/$/, '');
const RECEIVER_ADMIN = (process.env.E2E_RECEIVER_ADMIN_URL ?? 'http://localhost:4100').replace(
  /\/$/,
  '',
);

interface Received {
  path: string;
  body: string;
  headers: Record<string, string>;
  respondedWith: number;
}
const receivedByReceiver = async (): Promise<Received[]> =>
  ((await (await fetch(`${RECEIVER_ADMIN}/received`)).json()) as { received: Received[] }).received;

/** Deliveries are written by the worker, so poll the page until the row shows the expected state. */
async function expectDeliveryRow(page: Page, project: string, eventType: string, status: string) {
  await expect(async () => {
    await page.goto(`${project}/deliveries`);
    await expect(
      page.locator('tbody tr', { hasText: eventType }).getByText(status, { exact: true }),
    ).toBeVisible({
      timeout: 1500,
    });
  }).toPass({ timeout: 45_000, intervals: [500, 1000, 2000] });
}

async function editEndpointUrl(page: Page, url: string) {
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit endpoint' });
  await dialog.getByLabel(/Endpoint URL/).fill(url);
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Endpoint updated')).toBeVisible();
}

test('sign up, send an event, watch it deliver, force a failure, retry it', async ({
  page,
  request,
}) => {
  const email = `e2e-${Date.now()}@example.com`;

  await test.step('sign up and create a project', async () => {
    await page.goto('/signup');
    await page.getByLabel('Name').fill('E2E Tester');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill('e2e-password-123');
    await page.getByRole('button', { name: 'Create account' }).click();
    await page.getByLabel(/Project name/).fill('E2E Project');
    await page.getByRole('button', { name: 'Create project' }).click();
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
    await expect(page.getByText('Get started')).toBeVisible();
  });
  const project = new URL(page.url()).pathname; // /p/<id>

  // One attempt only, so a failing endpoint ends in "Dead" straight away instead of retrying for hours.
  await test.step('set the project to a single delivery attempt', async () => {
    await page.goto(`${project}/settings`);
    await page.getByLabel('Maximum attempts').fill('1');
    await page.getByRole('button', { name: 'Save policy' }).click();
    await expect(page.getByText('Policy saved')).toBeVisible();
  });

  let apiKey = '';
  await test.step('create an API key (shown once)', async () => {
    await page.goto(`${project}/api-keys`);
    await page.getByRole('button', { name: 'Create API key' }).first().click();
    await page.getByRole('dialog').getByLabel(/Name/).fill('e2e key');
    await page.getByRole('dialog').getByRole('button', { name: 'Create key' }).click();
    apiKey = (await page.getByLabel('API key', { exact: true }).innerText()).trim();
    expect(apiKey).toMatch(/^hr_live_/);
    await page.getByLabel('I have copied the key somewhere safe').check();
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(page.locator('tbody tr', { hasText: 'e2e key' })).toBeVisible();
  });

  const okUrl = `${RECEIVER}/e2e-${Date.now()}`;
  await test.step('add an endpoint pointing at the mock receiver', async () => {
    await page.goto(`${project}/endpoints`);
    await page.getByRole('button', { name: 'Add endpoint', exact: true }).click();
    await page
      .getByRole('dialog')
      .getByLabel(/Endpoint URL/)
      .fill(okUrl);
    await page.getByRole('dialog').getByRole('button', { name: 'Add endpoint' }).click();
    await expect(page).toHaveURL(/\/endpoints\/[0-9a-f]{24}$/);
    await expect(page.getByText('Enabled', { exact: true }).first()).toBeVisible();
  });
  const endpointPage = page.url();

  let eventId = '';
  await test.step('send an event through the public API', async () => {
    const res = await request.post('/api/v1/events', {
      headers: { Authorization: `Bearer ${apiKey}` },
      data: { eventType: 'e2e.created', payload: { order: 1042 } },
    });
    expect(res.status()).toBe(202);
    const body = (await res.json()) as { id: string; deliveries: number };
    expect(body.deliveries).toBe(1);
    eventId = body.id;
  });

  await test.step('see a successful delivery in the logs', async () => {
    await expectDeliveryRow(page, project, 'e2e.created', 'Succeeded');
    const hit = (await receivedByReceiver()).find((r) => r.body.includes(eventId));
    expect(hit, 'the receiver got the event').toBeTruthy();
    expect(hit?.headers['webhook-signature']).toMatch(/^v1,/);
    expect(hit?.headers['webhook-id']).toMatch(/^msg_/);
  });

  await test.step('force failures: point the endpoint at a failing URL and send another event', async () => {
    await page.goto(endpointPage);
    await editEndpointUrl(page, `${okUrl}?status=500`);
    const res = await request.post('/api/v1/events', {
      headers: { Authorization: `Bearer ${apiKey}` },
      data: { eventType: 'e2e.failing', payload: { order: 1043 } },
    });
    expect(res.status()).toBe(202);
    await expectDeliveryRow(page, project, 'e2e.failing', 'Dead');
  });

  await test.step('fix the endpoint and retry the dead delivery manually', async () => {
    await page.goto(endpointPage);
    await editEndpointUrl(page, okUrl);

    await page.goto(`${project}/deliveries`);
    await page.locator('tbody tr', { hasText: 'e2e.failing' }).getByRole('link').first().click();
    await expect(page.getByText('Dead', { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/^Attempt 1/)).toBeVisible();
    await page.getByRole('button', { name: 'Retry now' }).click();
    await expect(page.getByText('Retry queued')).toBeVisible();
    // The detail page watches in-flight deliveries, so the result appears without a reload.
    await expect(page.getByText('Succeeded', { exact: true }).first()).toBeVisible({
      timeout: 45_000,
    });
    await expect(page.getByText(/^Attempt 2/)).toBeVisible();
  });
});
