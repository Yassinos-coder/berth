import { expect, test } from '@playwright/test';
import { mockApi } from './fixtures/mockApi';

// A 1x1 PNG, enough for the browser to decode and redraw.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpRIQAAAABJRU5ErkJggg==', 'base64');

test.describe('settings menu', () => {
  test('lists its pages in the sidebar and opens one', async ({ page }) => {
    await mockApi(page);
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    await expect(nav.getByRole('link', { name: 'Branding' })).toHaveCount(0);
    await nav.getByRole('link', { name: 'Settings' }).click();
    await expect(nav.getByRole('link', { name: 'General' })).toHaveAttribute('aria-current', 'page');
    await nav.getByRole('link', { name: 'Branding' }).click();
    await expect(page).toHaveURL(/\/settings\/branding$/);
    await expect(page.getByRole('heading', { name: 'Branding', level: 1 })).toBeVisible();
  });

  test('hides branding from viewers', async ({ page }) => {
    await mockApi(page, { role: 'viewer' });
    await page.goto('/settings/general');
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    await expect(nav.getByRole('link', { name: 'Account' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Branding' })).toHaveCount(0);
  });

  test('opens its pages inside the phone menu', async ({ page }) => {
    await mockApi(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('link', { name: 'Networking' }).click();
    await expect(page).toHaveURL(/\/settings\/networking$/);
  });
});

test.describe('branding', () => {
  test('saves a name, tab title and logo and applies them at once', async ({ page }) => {
    const calls = await mockApi(page);
    await page.goto('/settings/branding');
    await page.getByLabel('Panel name').fill('Harbour Ops');
    await page.getByLabel('Browser tab title').fill('Harbour Ops console');
    await page.locator('#brand-logo').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: PNG });
    await page.getByRole('button', { name: 'Save branding' }).click();

    await expect(page).toHaveTitle('Harbour Ops console');
    await expect(page.locator('aside').getByText('Harbour Ops')).toBeVisible();
    await expect(page.locator('link[rel="icon"]').first()).toHaveAttribute('href', /^data:image\/png/);
    const saved = calls.find((call) => call.method === 'PUT' && call.path === '/branding')?.body as { logo: string; favicon: string | null };
    expect(saved.logo).toMatch(/^data:image\/png;base64,/);
    expect(saved.favicon).toBeNull();
  });

  test('shows the name on the sign-in page', async ({ page }) => {
    await mockApi(page, { authenticated: false });
    await page.route('**/api/branding', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ name: 'Harbour Ops', pageTitle: null, logo: null, favicon: null }) }));
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Sign in to Harbour Ops' })).toBeVisible();
    await expect(page).toHaveTitle('Harbour Ops');
  });
});
