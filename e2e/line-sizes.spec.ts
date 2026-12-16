import { test, expect, type Page } from '@playwright/test';

// A print shop order for one product in several sizes: each size has its own copies and discount,
// the line's quantity is the total area, and the bill shows a row per size.

test.beforeEach(async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email address').fill('owner@hisaab.demo');
  await page.getByLabel('Password', { exact: true }).fill('Hisaab-demo-2026!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
});

async function sizedProduct(page: Page) {
  const sku = 'FLX-' + Date.now().toString(36);
  const r = await page.request.post('/api/v1/products', {
    data: {
      name: 'Flex with sticker ' + sku,
      sku,
      unit: 'sq ft',
      sale_price: '60',
      track_stock: false,
      pricing: { method: 'area', area_unit: 'sqft' },
    },
  });
  expect(r.status()).toBe(201);
  return sku;
}

async function fillSize(page: Page, n: number, width: string, height: string, copies: string, discount = '') {
  await page.getByLabel(`Width line 1 size ${n}`).fill(width);
  await page.getByLabel(`Height line 1 size ${n}`).fill(height);
  await page.getByLabel(`Copies line 1 size ${n}`).fill(copies);
  if (discount) await page.getByLabel(`Discount line 1 size ${n}`).fill(discount);
}

for (const width of [1440, 360]) {
  test(`several sizes on one line add up to the bill (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const sku = await sizedProduct(page);
    await page.goto('/new/sale');
    await page.getByLabel('Warehouse', { exact: true }).selectOption({ label: 'Kathmandu warehouse' });
    const box = page.getByRole('combobox', { name: 'Product 1', exact: true });
    await box.click();
    await box.fill(sku);
    await page
      .getByRole('option', { name: new RegExp(sku) })
      .first()
      .click();

    // The quantity comes from the sizes, so there is no box to type it in.
    await expect(page.getByLabel('Quantity 1', { exact: true })).toHaveCount(0);
    await fillSize(page, 1, '4', '4', '2', '20');
    await page.getByRole('button', { name: 'Add size to line 1' }).click();
    await expect(page.getByLabel('Width line 1 size 2')).toBeFocused();
    await fillSize(page, 2, '8', '3', '1');
    await page.getByRole('button', { name: 'Add size to line 1' }).click();
    await fillSize(page, 3, '15', '4', '3');
    await expect(page.getByText('Total 236 sq ft')).toBeVisible();
    await expect(page.locator('.size-amount').first()).toContainText('1,900');

    // Remove a size and put it back: the total follows.
    await page.getByRole('button', { name: 'Remove size 2 from line 1' }).click();
    await expect(page.getByText('Total 212 sq ft')).toBeVisible();
    await page.getByRole('button', { name: 'Add size to line 1' }).click();
    await fillSize(page, 3, '8', '3', '1');
    await expect(page.getByText('Total 236 sq ft')).toBeVisible();

    await page.getByRole('group', { name: 'Paid by' }).getByText('Cash', { exact: true }).click();
    await page.getByRole('button', { name: /Save draft/ }).click();
    await expect(page.getByRole('button', { name: 'Print draft (A4)' })).toBeVisible();
    const id = page.url().split('/').pop();
    const doc = await (await page.request.get(`/api/v1/documents/${id}`)).json();
    expect(Number(doc.payload.lines[0].quantity)).toBe(236);
    expect(Number(doc.payload.lines[0].discount)).toBe(20);
    expect(doc.payload.lines[0].sizes).toHaveLength(3);
  });
}
