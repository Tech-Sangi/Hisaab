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

test('public pages open straight away, without the workspace splash', async ({ page }) => {
  for (const [path, heading] of [
    ['/pricing', 'Plans and pricing'],
    ['/about', 'From the bahi-khata to books that always balance'],
    ['/contact', 'Talk to us'],
    ['/faq', 'Questions and answers'],
    ['/security', 'How Hisaab protects your books'],
    ['/privacy', 'Privacy policy'],
    ['/terms', 'Terms of use'],
  ]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
    await expect(page.getByText('Opening your workspace…')).toHaveCount(0);
    await expect(page).toHaveTitle(/Hisaab/);
  }
});

test('pricing switches between monthly and yearly', async ({ page }) => {
  await page.goto('/pricing');
  const basic = page.locator('.site-plan', { has: page.getByRole('heading', { name: 'Basic' }) });
  await expect(basic.locator('.site-price')).toContainText('NPR 1,500');
  await expect(basic.locator('.site-price')).toContainText('per month');
  await page.getByRole('button', { name: /Yearly/ }).click();
  await expect(basic.locator('.site-price')).toContainText('NPR 15,000');
  await expect(basic.locator('.site-price')).toContainText('per year');
});

test('a landing-page question opens its answer on the FAQ page', async ({ page }) => {
  await page.goto('/');
  await page.locator('.site-qlist a').first().click();
  await expect(page).toHaveURL(/\/faq#/);
  await expect(page.locator('.site-faq details[open]')).toHaveCount(1);
});

test('the phone menu closes with Escape and gives focus back to its button', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/pricing');
  const button = page.getByRole('button', { name: 'Menu' });
  await button.click();
  await expect(page.getByRole('navigation', { name: 'Site' }).getByRole('link', { name: 'About' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await expect(button).toBeFocused();
});

test('yearly prices say what you save', async ({ page }) => {
  await page.goto('/pricing');
  await page.getByRole('button', { name: /Yearly/ }).click();
  await expect(page.getByText('You save NPR 3,000 a year')).toBeVisible();
});

test('with reduced motion, pages appear complete with nothing animating', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const running = await page.evaluate(
    () =>
      document
        .getAnimations()
        .filter(a => a.playState === 'running' && !(a.effect as KeyframeEffect)?.target?.closest?.('.site-top')).length,
  );
  expect(running).toBe(0);
  await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('opacity', '1');
});

test('moving between public pages keeps working, including Back', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/');
  await page.getByRole('navigation', { name: 'Site' }).getByRole('link', { name: 'Pricing' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Plans and pricing');
  await page.getByRole('navigation', { name: 'Site' }).getByRole('link', { name: 'About' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('bahi-khata');
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Plans and pricing');
  expect(errors).toEqual([]);
});
