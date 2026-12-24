import { expect, test } from '@playwright/test';
import { mockApi } from './fixtures/mockApi';

test.describe('backups', () => {
  test('asks for a password before anything else', async ({ page }) => {
    await mockApi(page, { backupKey: false });
    await page.goto('/backups');
    await expect(page.getByRole('button', { name: /password/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Schedules' })).toBeHidden();
  });

  test('is in the sidebar and lists schedules and history', async ({ page }) => {
    await mockApi(page);
    await page.goto('/');
    await page.getByRole('link', { name: 'Backups' }).first().click();
    await expect(page.getByRole('main')).toContainText('Daily at 02:00');

    await page.getByRole('tab', { name: 'Backups', exact: true }).click();
    await expect(page.getByRole('main')).toContainText('orders-db');
  });

  test('runs a backup from the database page', async ({ page }) => {
    const calls = await mockApi(page);
    await page.goto('/services/svc-db?tab=backups');
    await page.getByRole('tab', { name: 'Backups' }).click();
    await page.getByRole('button', { name: 'Back up now' }).click();
    await expect.poll(() => calls.some((call) => call.method === 'POST' && call.path === '/backups/run/svc-db')).toBe(true);
  });

  test('shows the rows of a table', async ({ page }) => {
    await mockApi(page);
    await page.goto('/services/svc-db');
    await page.getByRole('tab', { name: 'Data' }).click();
    await page.getByRole('button', { name: /customers/ }).click();
    await expect(page.getByRole('cell', { name: 'buyer1@example.com' })).toBeVisible();
  });

  test('does not offer the data tab to a deployer', async ({ page }) => {
    await mockApi(page, { role: 'deployer' });
    await page.goto('/services/svc-db');
    await expect(page.getByRole('tab', { name: 'Backups' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Data' })).toBeHidden();
  });
});

test.describe('database setup', () => {
  test('saves server settings from the service page', async ({ page }) => {
    const calls = await mockApi(page);
    await page.goto('/services/svc-db');
    await page.getByRole('tab', { name: 'Settings' }).click();
    await page.getByRole('textbox', { name: 'Server settings' }).fill('max_connections=200');
    await page.getByRole('button', { name: 'Save and restart' }).click();

    await expect
      .poll(() => calls.find((call) => call.path === '/services/svc-db/server-settings' && call.method === 'PUT')?.body)
      .toEqual({ settings: ['max_connections=200'] });
  });

  test('sends startup scripts with a new database', async ({ page }) => {
    const calls = await mockApi(page);
    await page.goto('/services/new?template=tpl_postgres');
    await page.getByLabel('Startup scripts (optional)').setInputFiles({
      name: '01-roles.sql',
      mimeType: 'application/sql',
      buffer: Buffer.from('CREATE ROLE reader;'),
    });
    await page.getByLabel('Server settings (optional)').fill('max_connections=200');
    await page.getByPlaceholder('my-service').fill('ledger');
    await page.getByRole('combobox').filter({ hasText: 'Select a server' }).click();
    await page.getByRole('option', { name: /edge-1/ }).click();
    await page.getByRole('button', { name: 'Create service' }).click();

    await expect
      .poll(() => calls.find((call) => call.path === '/services' && call.method === 'POST')?.body)
      .toMatchObject({
        serverSettings: ['max_connections=200'],
        initScripts: [{ name: '01-roles.sql', content: 'CREATE ROLE reader;' }],
      });
  });
});
