import { expect, test } from '@playwright/test';
import { GIT_SERVICE, mockApi } from './fixtures/mockApi';

const DETECTED = {
  found: true,
  path: 'berth.json',
  sha: 'abc1234def',
  mode: 'single',
  services: [
    {
      key: null,
      config: {
        resources: { cpuCores: 2, memoryMb: 2048 },
        networking: { domains: ['api.example.com'] },
        secrets: ['API_KEY'],
      },
      dependencies: [],
    },
  ],
  errors: [],
  warnings: [],
};

const REPOS = [{ fullName: 'acme/api', defaultBranch: 'main', private: false }];

async function pickRepo(page: import('@playwright/test').Page) {
  await page.goto('/services/new');
  await page.getByRole('button', { name: /GitHub Repository/ }).click();
  await page.getByRole('combobox', { name: 'Repository (owner/repo)' }).click();
  await page.getByRole('option', { name: 'acme/api' }).click();
}

test.describe('berth.json', () => {
  test('prefills a new service from the file and deploys changes as overrides', async ({ page }) => {
    const calls = await mockApi(page, { githubConnected: true, githubRepos: REPOS, configDetection: DETECTED });
    await pickRepo(page);

    await expect(page.getByText('berth.json detected')).toBeVisible();
    await expect(page.getByRole('switch', { name: 'Deploy using berth.json' })).toBeChecked();
    await expect(page.getByLabel('Domain (optional)')).toHaveValue('api.example.com');
    await expect(page.getByText('These settings differ from berth.json')).toHaveCount(0);

    await page.getByLabel('Domain (optional)').fill('shop.example.com');
    await expect(page.getByText('These settings differ from berth.json')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Copy updated berth.json' })).toBeVisible();

    await page.getByLabel('Service name').fill('api');
    await page.getByLabel('API_KEY').fill('s3cret');
    await page.getByRole('combobox').filter({ hasText: /Select a server/ }).click();
    await page.getByRole('option', { name: /edge-1/ }).click();
    await page.getByRole('button', { name: 'Create service' }).click();

    await expect
      .poll(() => calls.find((call) => call.method === 'POST' && call.path === '/config/stacks')?.body)
      .toMatchObject({
        repo: 'acme/api',
        branch: 'main',
        path: 'berth.json',
        services: [
          {
            name: 'api',
            secrets: [{ key: 'API_KEY', value: 's3cret' }],
            overrides: { networking: { domains: ['shop.example.com'] } },
          },
        ],
      });
    expect(calls.some((call) => call.method === 'POST' && call.path === '/services')).toBe(false);
  });

  test('turning the file off falls back to the normal create flow', async ({ page }) => {
    const calls = await mockApi(page, { githubConnected: true, githubRepos: REPOS, configDetection: DETECTED });
    await pickRepo(page);

    await page.getByRole('switch', { name: 'Deploy using berth.json' }).click();
    await page.getByLabel('Service name').fill('api');
    await page.getByRole('combobox').filter({ hasText: /Select a server/ }).click();
    await page.getByRole('option', { name: /edge-1/ }).click();
    await page.getByRole('button', { name: 'Create service' }).click();

    await expect.poll(() => calls.some((call) => call.method === 'POST' && call.path === '/services')).toBe(true);
    expect(calls.some((call) => call.path === '/config/stacks')).toBe(false);
  });

  test('shows file errors with the setting they are about', async ({ page }) => {
    await mockApi(page, {
      githubConnected: true,
      githubRepos: REPOS,
      configDetection: {
        found: true,
        path: 'berth.json',
        services: [],
        errors: [{ path: 'resources.memoryMb', message: 'Too small: expected number to be >=64' }],
        warnings: [],
      },
    });
    await pickRepo(page);

    await expect(page.getByText('berth.json has errors')).toBeVisible();
    await expect(page.getByText('resources.memoryMb')).toBeVisible();
    await expect(page.getByRole('switch', { name: 'Deploy using berth.json' })).toHaveCount(0);
  });

  test('lists panel overrides on a linked service and reverts one', async ({ page }) => {
    const calls = await mockApi(page, {
      services: [{ ...GIT_SERVICE, config: { stackId: 'stack-1', path: 'berth.json', mode: 'single', key: null, overrides: ['resources.cpuCores'] } }],
      configStatus: {
        linked: true,
        stack: { id: 'stack-1', repo: 'acme/storefront', branch: 'main', path: 'berth.json', mode: 'single', lastSha: 'abc1234def' },
        key: null,
        inFile: true,
        overrides: [{ path: 'resources.cpuCores', fileValue: 1, currentValue: 2 }],
        missingSecrets: [],
      },
    });
    await page.goto('/services/svc-web?tab=settings');

    await expect(page.getByText('1 setting changed in Berth')).toBeVisible();
    await expect(page.getByText('1 → 2')).toBeVisible();
    await page.getByRole('button', { name: 'Revert resources.cpuCores to the berth.json value' }).click();

    await expect(page.getByText('Matches berth.json')).toBeVisible();
    expect(calls.find((call) => call.path === '/services/svc-web/config/revert')?.body).toEqual({
      paths: ['resources.cpuCores'],
    });
  });
});
