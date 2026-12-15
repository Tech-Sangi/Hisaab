import { expect, test } from '@playwright/test';

// The public pages: landing at /, features, one page per feature, and the way into the app.
test('signed-out visitors see the landing page and can reach sign-in', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('One book');
  await expect(page.getByRole('heading', { name: 'You write the bill. Hisaab writes the books.' })).toBeVisible();
  await page.getByRole('link', { name: 'Sign in', exact: true }).first().click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});

test('the ledger demo stays balanced as the bill changes', async ({ page }) => {
  await page.goto('/');
  const book = page.locator('.ledger-book');
  await page.getByLabel('Quantity').fill('3');
  await page.getByLabel('In cash').check();
  await expect(book).toContainText('Cash in hand');
  const totals = book.locator('tfoot .n');
  await expect(totals.nth(0)).toHaveText('Rs. 11,550.00');
  await expect(totals.nth(1)).toHaveText('Rs. 11,550.00');
});

test('every feature has its own page, reachable from the index', async ({ page }) => {
  await page.goto('/features');
  await expect(page.getByRole('heading', { name: 'Features', level: 1 })).toBeVisible();
  const links = page.locator('a.site-index-item');
  await expect(links).toHaveCount(8);
  await links.filter({ hasText: 'Job orders' }).click();
  await expect(page).toHaveURL(/\/features\/jobs$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Every order on one board');
  await page.goto('/features/not-a-feature');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('That feature page doesn’t exist');
});

test('after signing in, / is the dashboard and feature pages offer it', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email address').fill('owner@hisaab.demo');
  await page.getByLabel('Password', { exact: true }).fill('Hisaab-demo-2026!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('main#main')).toBeVisible();
  await page.goto('/features/stock');
  await expect(page.getByRole('link', { name: 'Open dashboard' }).first()).toBeVisible();
  await page.goto('/login');
  await expect(page).toHaveURL(/\/$/);
});

test('light mode is the default, even on a device set to dark', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});
