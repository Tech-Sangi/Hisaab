import { test, expect, type Page, type APIRequestContext } from '@playwright/test';

const owner = { email: 'owner@hisaab.demo', password: 'Hisaab-demo-2026!' };

async function signIn(page: Page, account = owner) {
  await page.goto('/login');
  await page.getByLabel('Email address').fill(account.email);
  await page.getByLabel('Password', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('navigation', { name: /^(Main|Quick) navigation$/ })).toBeAttached();
}

async function addUser(request: APIRequestContext, role: string) {
  expect((await request.post('/api/v1/auth/login', { data: owner })).ok()).toBeTruthy();
  const account = { email: `${role.toLowerCase()}-${crypto.randomUUID()}@test.invalid`, password: crypto.randomUUID() };
  const added = await request.post('/api/v1/users', { data: { ...account, role, name: `${role} quick entry test` } });
  expect(added.status()).toBe(201);
  return account;
}

const actions = [
  ['New sale', '/new/sale'],
  ['Collect payment', '/new/receipt'],
  ['Buy stock', '/new/goods_receipt'],
  ['Record expense', '/new/expense'],
] as const;

test('overview shows quick actions an owner can use', async ({ page }) => {
  await signIn(page);
  const strip = page.getByRole('navigation', { name: 'Quick actions' });
  await expect(strip).toBeVisible();
  for (const [name, href] of actions) await expect(strip.getByRole('link', { name })).toHaveAttribute('href', href);
});

test('viewer sees no quick actions they cannot use', async ({ page, request }) => {
  const viewer = await addUser(request, 'Viewer');
  await signIn(page, viewer);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  for (const [name] of actions) await expect(page.getByRole('link', { name, exact: false })).toHaveCount(0);
});
