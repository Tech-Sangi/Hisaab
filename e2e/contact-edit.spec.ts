import { test, expect } from '@playwright/test';

// A contact's page has "Edit details": the form opens filled in, and saving updates the page.

test('owner edits a contact from its page and sees the new details', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email address').fill('owner@hisaab.demo');
  await page.getByLabel('Password', { exact: true }).fill('Hisaab-demo-2026!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  const name = 'Annapurna Prints ' + crypto.randomUUID().slice(0, 6);
  const created = await page.request.post('/api/v1/contacts', {
    data: { name, kind: 'customer', phone: '061-111111', address: 'Pokhara', credit_days: 30 },
  });
  expect(created.status()).toBe(201);
  const { id } = await created.json();

  await page.goto(`/contacts/${id}`);
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Edit details' }).click();
  const form = page.getByRole('dialog', { name: 'Edit contact' });
  await expect(form.getByLabel('Contact name')).toHaveValue(name);
  await expect(form.getByLabel('Phone')).toHaveValue('061-111111');
  await expect(form.getByLabel('Credit days')).toHaveValue('30');
  await form.getByLabel('Phone').fill('9856000000');
  await form.getByLabel('Address').fill('Lakeside, Pokhara');
  await form.getByLabel('Credit days').fill('45');
  await form.getByRole('button', { name: 'Save changes' }).click();
  await expect(form).toHaveCount(0);
  await expect(page.getByText('Lakeside, Pokhara | 9856000000')).toBeVisible();
  await expect(page.getByText('45 days', { exact: true })).toBeVisible();
});
