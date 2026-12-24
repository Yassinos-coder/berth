import { expect, test } from '@playwright/test';
import { INCIDENT, mockApi, STATUS_PAGE } from './fixtures/mockApi';

test.describe('status page settings', () => {
  test('creates a page with chosen services, a public name and a domain', async ({ page }) => {
    const calls = await mockApi(page);
    await page.goto('/settings/networking');
    await page.getByRole('button', { name: 'New status page' }).click();

    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Title').fill('Harbour Status');
    await expect(dialog.getByLabel('Address')).toHaveValue('harbour-status');
    await dialog.getByLabel('Custom domain (optional)').fill('status.example.com');
    await dialog.getByRole('checkbox', { name: 'storefront' }).check();
    await dialog.getByLabel('Public name for storefront').fill('Website');
    await dialog.getByRole('button', { name: 'Create status page' }).click();

    await expect(dialog).toBeHidden();
    expect(calls.find((call) => call.method === 'POST' && call.path === '/status-pages')?.body).toMatchObject({
      slug: 'harbour-status',
      domain: 'status.example.com',
      serviceIds: ['svc-web'],
      serviceNames: { 'svc-web': 'Website' },
    });
  });

  test('deletes a page after confirming', async ({ page }) => {
    const calls = await mockApi(page, { statusPages: [STATUS_PAGE] });
    await page.goto('/settings/networking');
    await page.getByRole('button', { name: 'Delete Harbour status' }).click();
    await page.getByRole('button', { name: 'Delete status page' }).click();

    await expect.poll(() => calls.some((call) => call.method === 'DELETE' && call.path === '/status-pages/sp1')).toBe(true);
  });
});

test.describe('incidents', () => {
  test('is reached from the sidebar and publishes a new incident', async ({ page }) => {
    const calls = await mockApi(page, { statusPages: [STATUS_PAGE] });
    await page.goto('/');
    await page.getByRole('link', { name: 'Incidents' }).click();
    await page.getByRole('button', { name: 'Report incident' }).first().click();

    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('What is wrong').fill('API errors');
    await dialog.getByRole('checkbox', { name: 'Website' }).check();
    await dialog.getByLabel('Message for visitors').fill('We are looking into it.');
    await dialog.getByRole('button', { name: 'Publish incident' }).click();

    await expect(dialog).toBeHidden();
    expect(calls.find((call) => call.method === 'POST' && call.path === '/incidents')?.body).toMatchObject({
      statusPageId: 'sp1',
      title: 'API errors',
      status: 'investigating',
      serviceIds: ['svc-web'],
    });
  });

  test('resolves an open incident by posting an update', async ({ page }) => {
    const calls = await mockApi(page, { statusPages: [STATUS_PAGE], incidents: [INCIDENT] });
    await page.goto('/incidents');
    await page.getByRole('button', { name: 'Post update' }).click();
    await page.getByRole('article').getByLabel('Status').selectOption('resolved');
    await page.getByLabel('Update message').fill('Fixed.');
    await page.getByRole('button', { name: 'Resolve incident' }).click();

    await expect
      .poll(() => calls.find((call) => call.path === '/incidents/inc1/updates')?.body)
      .toEqual({ status: 'resolved', message: 'Fixed.' });
  });

  test('points at the settings when there is no status page yet', async ({ page }) => {
    await mockApi(page);
    await page.goto('/incidents');
    await expect(page.getByRole('link', { name: 'Set up a status page' })).toBeVisible();
  });
});

test.describe('public status page', () => {
  test('shows health, uptime and incidents to a signed-out visitor', async ({ page }) => {
    await mockApi(page, { authenticated: false });
    await page.goto('/status/harbour');

    await expect(page.getByRole('heading', { name: 'Some systems are having problems' })).toBeVisible();
    await expect(page.getByRole('group', { name: /Website, last 48 checks/ })).toBeVisible();
    await expect(page.getByText('Checkout is slow')).toBeVisible();
  });

  test('tells what each check saw under the pointer', async ({ page }) => {
    await mockApi(page, { authenticated: false });
    await page.goto('/status/harbour');
    const bars = page.getByRole('group', { name: /Website, last 48 checks/ });
    const box = (await bars.boundingBox())!;

    // 60 slots, 48 checks: the first fifth of the row is still empty.
    await page.mouse.move(box.x + 1, box.y + box.height / 2);
    await expect(page.getByRole('tooltip')).toContainText('Not checked yet');

    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2);
    await expect(page.getByRole('tooltip')).toContainText('All good, no incidents');

    await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2);
    await expect(page.getByRole('tooltip')).toContainText('Checkout is slow');

    await bars.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByRole('tooltip')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('tooltip')).toBeHidden();
  });

  test('wears the branded favicon and asks not to be indexed', async ({ page }) => {
    await mockApi(page, { authenticated: false });
    const favicon = 'data:image/png;base64,iVBORw0KGgo=';
    await page.route('**/api/branding', (route) => route.fulfill({ json: { name: null, pageTitle: null, logo: null, favicon } }));
    await page.goto('/status.html');

    await expect(page.locator('link[rel="icon"]').first()).toHaveAttribute('href', favicon);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    await expect(page).toHaveTitle('Harbour status');
  });

  test('speaks the languages the page offers, right to left for Arabic', async ({ page }) => {
    await mockApi(page, { authenticated: false });
    await page.goto('/status/harbour');

    await page.getByLabel('Language').selectOption('ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.getByRole('heading', { name: 'تواجه بعض الأنظمة مشكلات' })).toBeVisible();

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await page.getByLabel('اللغة').selectOption('fr');
    await expect(page.getByRole('heading', { name: 'Certains systèmes rencontrent des problèmes' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  });

  test('the custom domain entry renders the page on its own', async ({ page }) => {
    const calls = await mockApi(page, { authenticated: false });
    await page.goto('/status.html');

    await expect(page.getByRole('heading', { name: 'Harbour status' })).toBeVisible();
    expect(calls.some((call) => call.path === '/status-host')).toBe(true);
    expect(calls.some((call) => call.path.startsWith('/auth'))).toBe(false);
  });
});
