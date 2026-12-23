import { test, expect, type Page } from '@playwright/test';

// The browser side of the assistant. The model and the approve endpoint are mocked here: CI runs with the
// assistant off, and the server side (proposals, re-checks, role filtering, audit) is covered by
// tests/test_assistant.py. These tests check what a person sees and clicks.

const status = (kinds: string[]) => ({
  enabled: true,
  reason: '',
  tools: ['find_contacts', 'find_products', 'propose_document'],
  kinds,
  budget: 2_000_000,
  used: 1200,
});

const sale = {
  id: 'p-1',
  action: 'document',
  kind: 'sale',
  status: 'pending',
  posted: false,
  reason: '',
  result_id: null,
  href: null,
  preview: {
    kind: 'sale',
    date: '2026-12-23',
    contact: { id: 'c-1', name: 'Pokhara Mart' },
    warehouse: 'Main warehouse',
    lines: [{ name: 'Basmati rice 25 kg', unit: 'bag', quantity: '2', unit_price: '3200', total: '6400' }],
    net: '6400',
    tax: '0',
    total: '6400',
    stock: [{ product: 'Basmati rice 25 kg', unit: 'bag', before: '14', after: '12' }],
  },
};

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email address').fill('owner@hisaab.demo');
  await page.getByLabel('Password', { exact: true }).fill('Hisaab-demo-2026!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
}

async function mockAssistant(page: Page, kinds = ['sale', 'expense', 'purchase_order', 'receipt']) {
  const calls: { url: string; body: unknown }[] = [];
  await page.route('**/api/v1/assistant/status', route => route.fulfill({ json: status(kinds) }));
  await page.route('**/api/v1/assistant/turn', async route => {
    calls.push({ url: route.request().url(), body: route.request().postDataJSON() });
    await route.fulfill({
      json: { conversation_id: 'conv-1', reply: 'Here is the sale for your approval.', proposals: [sale] },
    });
  });
  await page.route('**/api/v1/assistant/proposals/*/approve', async route => {
    const body = route.request().postDataJSON();
    calls.push({ url: route.request().url(), body });
    await route.fulfill({
      json: { ...sale, status: 'approved', posted: body.post, result_id: 'd-1', href: '/documents/d-1' },
    });
  });
  await page.route('**/api/v1/assistant/proposals/*/reject', async route => {
    calls.push({ url: route.request().url(), body: route.request().postDataJSON() });
    await route.fulfill({ json: { ...sale, status: 'rejected', reason: 'wrong customer' } });
  });
  return calls;
}

test('a request becomes a slip, and only approval records it', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await signIn(page);
  const calls = await mockAssistant(page);
  await page.goto('/insights');
  await page.getByLabel('What happened?').fill('Sold 2 bags of rice to Pokhara Mart');
  await page.getByRole('button', { name: 'Send' }).click();
  const slip = page.getByRole('form', { name: 'Sale' });
  await expect(slip).toBeVisible();
  await expect(slip.getByText('Waiting for your approval')).toBeVisible();
  await expect(slip.getByText('Pokhara Mart')).toBeVisible();
  await expect(slip.getByText('14 → 12 bag', { exact: false })).toBeVisible();
  expect(calls.filter(c => c.url.includes('/approve'))).toHaveLength(0);
  await slip.getByRole('button', { name: 'Approve and post' }).click();
  await expect(slip.getByText('Approved and recorded')).toBeVisible();
  await expect(slip.getByRole('link', { name: 'Open the record' })).toHaveAttribute('href', '/documents/d-1');
  const approval = calls.find(c => c.url.includes('/approve'))!;
  expect(approval.body).toEqual({ post: true, expected_total: '6400' });
  expect(errors).toEqual([]);
});

test('a slip can be rejected with a reason', async ({ page }) => {
  await signIn(page);
  const calls = await mockAssistant(page);
  await page.goto('/insights');
  await page.getByLabel('What happened?').fill('Sold 2 bags of rice');
  await page.keyboard.press('Enter');
  const slip = page.getByRole('form', { name: 'Sale' });
  await slip.getByRole('button', { name: 'Reject' }).click();
  await slip.getByLabel('Why reject? (optional)').fill('wrong customer');
  await slip.getByRole('button', { name: 'Reject' }).click();
  await expect(slip.getByText('Rejected')).toBeVisible();
  await expect(slip.getByRole('button', { name: 'Approve and post' })).toHaveCount(0);
  expect(calls.find(c => c.url.includes('/reject'))!.body).toEqual({ reason: 'wrong customer' });
  expect(calls.filter(c => c.url.includes('/approve'))).toHaveLength(0);
});

test('Ctrl Enter approves the focused slip and suggestions follow the role', async ({ page }) => {
  await signIn(page);
  const calls = await mockAssistant(page, ['sale', 'receipt']);
  await page.goto('/insights');
  // A Sales-like role gets no purchase-order suggestion.
  await expect(page.getByRole('button', { name: /purchase order/i })).toHaveCount(0);
  await page.getByLabel('What happened?').fill('Sold 2 bags of rice');
  await page.keyboard.press('Enter');
  const slip = page.getByRole('form', { name: 'Sale' });
  await slip.getByRole('button', { name: 'Approve and post' }).focus();
  await page.keyboard.press('Control+Enter');
  await expect(slip.getByText('Approved and recorded')).toBeVisible();
  expect(calls.filter(c => c.url.includes('/approve'))).toHaveLength(1);
});

test('the assistant opens from any page with the a key, and fits a phone screen', async ({ page }) => {
  await signIn(page);
  await mockAssistant(page);
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/sales');
  await page.locator('main h1').first().waitFor();
  await page.keyboard.press('a');
  const dialog = page.getByRole('dialog', { name: 'Assistant' });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('What happened?').fill('Sold 2 bags of rice');
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('button', { name: 'Approve and post' })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});
