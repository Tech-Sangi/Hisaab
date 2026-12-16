import { test, expect, type Page, type APIRequestContext } from '@playwright/test';

// Phone usability (handoff sections 3, 4 and 10). Runs at a common phone width unless a test says otherwise.
test.use({ viewport: { width: 375, height: 800 } });

const owner = { email: 'owner@hisaab.demo', password: 'Hisaab-demo-2026!' };

async function signIn(page: Page, account = owner) {
  await page.goto('/login');
  await page.getByLabel('Email address').fill(account.email);
  await page.getByLabel('Password', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Quick navigation' })).toBeVisible();
}

async function addUser(request: APIRequestContext, role: string) {
  expect((await request.post('/api/v1/auth/login', { data: owner })).ok()).toBeTruthy();
  const account = { email: `${role.toLowerCase()}-${crypto.randomUUID()}@test.invalid`, password: crypto.randomUUID() };
  const added = await request.post('/api/v1/users', { data: { ...account, role, name: `${role} mobile test` } });
  expect(added.status()).toBe(201);
  return account;
}

test('phone header is one row, with display settings in More', async ({ page }) => {
  await signIn(page);
  const header = page.locator('header.topbar');
  expect((await header.boundingBox())!.height).toBeLessThanOrEqual(64);
  await expect(header.getByRole('button', { name: 'Switch calendar' })).toBeHidden();
  await expect(page.getByRole('combobox', { name: 'Viewing warehouse' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Quick navigation' }).getByRole('button', { name: 'More' }).click();
  const drawer = page.locator('.sidebar.mobile-open');
  await expect(drawer.getByRole('button', { name: 'Switch calendar' })).toBeVisible();
  await expect(drawer.getByRole('button', { name: /Switch to (dark|light) mode/ })).toBeVisible();
  await expect(drawer.getByRole('button', { name: 'नेपाली' })).toBeVisible();
});
