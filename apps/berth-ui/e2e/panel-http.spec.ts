import { expect, test } from '@playwright/test';
import { mockApi } from './fixtures/mockApi';

test('HTTP access requires a domain and remains enabled after failed verification', async ({ page }) => {
  await mockApi(page);
  let domain = '';
  await page.route('**/api/system/panel-http-settings', (route) => route.fulfill({
    status: route.request().method() === 'PATCH' ? 400 : 200,
    contentType: 'application/json',
    body: JSON.stringify(route.request().method() === 'PATCH'
      ? { message: 'HTTPS could not be verified' } : { enabled: true, domain }),
  }));
  await page.goto('/settings');
  await page.getByRole('tab', { name: 'Networking' }).click();
  const toggle = page.getByRole('switch', { name: 'HTTP discoverability' });
  await expect(toggle).toBeChecked();
  await expect(toggle).toBeDisabled();
  domain = 'panel.example.com';
  await page.reload();
  await page.getByRole('tab', { name: 'Networking' }).click();
  await expect(toggle).toBeEnabled();
  await toggle.click();
  await expect(page.getByText('Could not update HTTP access')).toBeVisible();
  await expect(toggle).toBeChecked();
});

test('verified disable sends the setting and moves an HTTP visitor to the secure panel', async ({ page }) => {
  await mockApi(page);
  let body: unknown;
  await page.route('**/api/system/panel-http-settings', async (route) => {
    const patch = route.request().method() === 'PATCH';
    if (patch) body = route.request().postDataJSON();
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ enabled: !patch, domain: 'panel.example.com' }) });
  });
  await page.route('https://panel.example.com/**', (route) => route.fulfill({ body: 'Secure panel' }));
  await page.goto('/settings');
  await page.getByRole('tab', { name: 'Networking' }).click();
  await page.getByRole('switch', { name: 'HTTP discoverability' }).click();
  await expect(page).toHaveURL('https://panel.example.com/settings');
  expect(body).toEqual({ enabled: false });
});

test('viewer can inspect access on a narrow screen but cannot change it', async ({ page }, testInfo) => {
  await mockApi(page, { role: 'viewer' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/system/panel-http-settings', (route) => route.fulfill({
    contentType: 'application/json', body: JSON.stringify({ enabled: false, domain: 'panel.example.com' }),
  }));
  await page.goto('/settings');
  await page.getByRole('tab', { name: 'Networking' }).click();
  const toggle = page.getByRole('switch', { name: 'HTTP discoverability' });
  await expect(toggle).not.toBeChecked();
  await expect(toggle).toBeDisabled();
  await expect(page.getByRole('link', { name: 'Open secure panel' })).toHaveAttribute('href', 'https://panel.example.com/settings');
  await expect(page.getByRole('heading', { name: 'Panel access', exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('panel-http-mobile.png'), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
