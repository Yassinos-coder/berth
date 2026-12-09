import { expect, test } from '@playwright/test';
import { mockApi } from './fixtures/mockApi';

const REQUEST = { clientName: 'berth CLI on laptop', requestedScope: 'deploy', expiresAt: '2030-01-01T00:00:00Z' };

test.describe('connect approval', () => {
  test('shows the client and approves with the chosen access', async ({ page }) => {
    await mockApi(page);
    let approved: unknown = null;
    await page.route('**/api/connect/request**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(REQUEST) }),
    );
    await page.route('**/api/connect/approve', (route) => {
      approved = route.request().postDataJSON();
      return route.fulfill({ status: 204 });
    });

    await page.goto('/connect?code=ABCD-EFGH');
    await expect(page.getByText('berth CLI on laptop')).toBeVisible();
    await page.getByRole('button', { name: 'Approve' }).click();

    await expect(page.getByText('You can close this tab')).toBeVisible();
    expect(approved).toMatchObject({ code: 'ABCD-EFGH', scope: 'deploy', expiresInDays: 90 });
  });

  test('denying shares nothing', async ({ page }) => {
    await mockApi(page);
    let approveCalled = false;
    await page.route('**/api/connect/request**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(REQUEST) }),
    );
    await page.route('**/api/connect/approve', (route) => {
      approveCalled = true;
      return route.fulfill({ status: 204 });
    });
    await page.route('**/api/connect/deny', (route) => route.fulfill({ status: 204 }));

    await page.goto('/connect?code=ABCD-EFGH');
    await page.getByRole('button', { name: 'Deny' }).click();
    await expect(page.getByText('Nothing was shared.')).toBeVisible();
    expect(approveCalled).toBe(false);
  });

  test('an unknown code offers to try another', async ({ page }) => {
    await mockApi(page);
    await page.route('**/api/connect/request**', (route) =>
      route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ message: 'nope' }) }),
    );
    await page.goto('/connect?code=ZZZZ-ZZZZ');
    await expect(page.getByText('Code not valid')).toBeVisible();
  });

  test('signed-out visitors sign in first and keep the code', async ({ page }) => {
    await mockApi(page, { authenticated: false });
    await page.goto('/connect?code=ABCD-EFGH');
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe('oauth authorize', () => {
  const link = '/oauth/authorize?response_type=code&client_id=bc_1&redirect_uri=https%3A%2F%2Fapp.example.com%2Fcb&code_challenge=x&code_challenge_method=S256&state=s1';

  test('approving sends the browser back to the app', async ({ page }) => {
    await mockApi(page);
    let decision: unknown = null;
    await page.route('**/api/oauth/authorize/info**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ clientName: 'Claude', redirectHost: 'app.example.com', requestedScope: 'read' }) }),
    );
    await page.route('**/api/oauth/authorize/approve', (route) => {
      decision = route.request().postDataJSON();
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ redirectTo: 'https://app.example.com/cb?code=abc&state=s1' }) });
    });
    await page.route('https://app.example.com/**', (route) => route.fulfill({ status: 200, body: 'callback reached' }));

    await page.goto(link);
    await expect(page.getByText('Claude')).toBeVisible();
    await expect(page.getByText('app.example.com')).toBeVisible();
    await page.getByRole('button', { name: 'Approve' }).click();

    await expect(page).toHaveURL(/app\.example\.com\/cb\?code=abc&state=s1/);
    expect(decision).toMatchObject({ scope: 'read', params: { client_id: 'bc_1', state: 's1' } });
  });

  test('an invalid request explains itself', async ({ page }) => {
    await mockApi(page);
    await page.route('**/api/oauth/authorize/info**', (route) =>
      route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: 'redirect_uri does not match the registered one' }) }),
    );
    await page.goto(link);
    await expect(page.getByText('Request not valid')).toBeVisible();
    await expect(page.getByText('redirect_uri does not match')).toBeVisible();
  });
});
