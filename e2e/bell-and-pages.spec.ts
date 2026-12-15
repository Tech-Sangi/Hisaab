import { test, expect } from '@playwright/test';

// The reminders bell lists what needs attention and links to it; long tables show 20 rows a page.

test.beforeEach(async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email address').fill('owner@hisaab.demo');
  await page.getByLabel('Password', { exact: true }).fill('Hisaab-demo-2026!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
});

for (const width of [1440, 360]) {
  test(`bell opens, lists reminders and links to them (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    // The demo company always has something to act on: open drafts and products to reorder.
    const bell = page.getByRole('button', { name: /^Reminders:/ });
    await expect(bell).toBeVisible();
    await bell.click();
    await expect(bell).toHaveAttribute('aria-expanded', 'true');
    const panel = page.getByRole('region', { name: 'Reminders' });
    await expect(panel).toBeInViewport();
    await expect(panel.getByRole('heading', { name: 'Needs attention' })).toBeVisible();
    const first = panel.getByRole('link').first();
    await expect(first).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await expect(bell).toBeFocused();
    await bell.click();
    const href = await first.getAttribute('href');
    await first.click();
    await expect(page).toHaveURL(new RegExp(href!.replace('?', '\\?') + '$'));
    await expect(page.getByRole('region', { name: 'Reminders' })).toHaveCount(0);
  });
}

test('long lists show 20 rows a page and page through', async ({ page }) => {
  await page.goto('/sales');
  const table = page.locator('table.day-book');
  await expect(table).toBeVisible();
  const pager = page.getByRole('navigation', { name: 'Pages' }).first();
  await expect(pager).toBeVisible();
  await expect(table.locator('tbody tr')).toHaveCount(20);
  await expect(pager).toContainText('Showing 1–20 of');
  await expect(pager.getByRole('button', { name: 'Previous' })).toBeDisabled();
  await pager.getByRole('button', { name: 'Next' }).click();
  await expect(pager).toContainText('Showing 21–');
  await expect(pager).toContainText('Page 2 of');
});
