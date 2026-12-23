import { test, expect, type Page } from '@playwright/test';

/* Hisaab must work without a mouse. These tests press keys only; where a test needs to start
   at a particular field it moves focus there in code, which stands in for pressing Tab. */

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email address').fill('owner@hisaab.demo');
  await page.getByLabel('Password', { exact: true }).fill('Hisaab-demo-2026!');
  await page.getByLabel('Password', { exact: true }).press('Enter');
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await signIn(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('g then a letter opens a page and puts focus on its heading', async ({ page }) => {
  await page.keyboard.press('g');
  await page.keyboard.press('s');
  await expect(page).toHaveURL(/\/sales$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Sales' })).toBeFocused();
  await expect(page.getByRole('status').filter({ hasText: /^Sales$/ })).toBeAttached();
  await page.keyboard.press('g');
  await page.keyboard.press('r');
  await expect(page).toHaveURL(/\/reports$/);
});

test('? opens the shortcut sheet and Esc gives focus back', async ({ page }) => {
  const opener = page.getByRole('link', { name: 'Help & getting started' });
  await opener.focus();
  await page.keyboard.press('Shift+Slash');
  const sheet = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText('Find anything or run a command')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(opener).toBeFocused();
});

test('/ jumps to search and typing there does not trigger shortcuts', async ({ page }) => {
  await page.keyboard.press('/');
  const search = page.getByLabel('Search customers, products, invoices');
  await expect(search).toBeFocused();
  await page.keyboard.type('gs');
  await expect(search).toHaveValue('gs');
  await expect(page).not.toHaveURL(/\/sales$/);
});

test('the palette finds a customer and opens it', async ({ page }) => {
  await page.keyboard.press('Control+k');
  const palette = page.getByRole('dialog', { name: 'Command palette' });
  await expect(palette).toBeVisible();
  await page.keyboard.type('Pokhara');
  await expect(palette.getByRole('option').first()).toContainText('Pokhara Mart');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/contacts\/[\w-]+$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Pokhara Mart' })).toBeFocused();
});

test('a cash sale from start to saved draft without the mouse', async ({ page }) => {
  await page.keyboard.press('n');
  const start = page.getByRole('dialog', { name: 'Start something new' });
  await expect(start.getByRole('option', { name: /New sales invoice/ })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/new\/sale$/);

  await page.getByRole('combobox', { name: 'Product 1', exact: true }).focus();
  await page.keyboard.type('Basmati');
  await expect(page.getByRole('option', { name: /Basmati/i }).first()).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('combobox', { name: 'Product 1', exact: true })).toHaveValue(/Basmati/i);

  await page.getByRole('group', { name: 'Paid by' }).getByRole('radio', { name: 'Cash', exact: true }).focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('Control+Enter');
  // Nothing says which warehouse yet: saving stops there and focus lands on that field.
  const warehouse = page.getByRole('combobox', { name: 'Warehouse', exact: true });
  await expect(warehouse).toBeFocused();
  await page.keyboard.type('Kathmandu');
  await expect(warehouse).toHaveValue(/.+/);
  await page.keyboard.press('Control+Enter');
  await expect(page.getByRole('button', { name: 'Post transaction', exact: true })).toBeVisible();
});

test('tabs move with the arrow keys and only the chosen tab is a Tab stop', async ({ page }) => {
  await page.goto('/settings?tab=account');
  const tabs = page.getByRole('tablist', { name: 'Settings sections' });
  await tabs.getByRole('tab', { selected: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(/tab=help/);
  await expect(tabs.getByRole('tab', { name: 'Getting started' })).toBeFocused();
  await page.keyboard.press('Home');
  await expect(tabs.getByRole('tab').first()).toBeFocused();
  await expect(tabs.getByRole('tab').first()).toHaveAttribute('aria-selected', 'true');
  expect(await tabs.locator('[role="tab"][tabindex="0"]').count()).toBe(1);
});

test('Alt L switches the language and back', async ({ page }) => {
  await page.keyboard.press('Alt+KeyL');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ne');
  await page.keyboard.press('Alt+KeyL');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});
