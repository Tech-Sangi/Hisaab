import { test, expect } from '@playwright/test';

// On a long bill, "Add line" must sit right under the last line, so adding the next product
// never needs a scroll back to the top. The new line's product box takes the cursor.

test.beforeEach(async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email address').fill('owner@hisaab.demo');
  await page.getByLabel('Password', { exact: true }).fill('Hisaab-demo-2026!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
});

for (const width of [1440, 360]) {
  test(`Add line stays under the last line and puts the cursor in the new line (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/new/sale');
    const add = page.getByRole('button', { name: 'Add line' });
    for (let n = 2; n <= 6; n++) {
      await add.click();
      const product = page.getByRole('combobox', { name: `Product ${n}`, exact: true });
      await expect(product).toBeFocused();
      await expect(product).toBeInViewport();
      await product.press('Escape'); // close the product suggestions, as a person would before adding another line
      // The button sits directly under the newest line, with no big gap.
      await expect(page.locator('.line-item')).toHaveCount(n);
      const lineEnd = await page.locator('.line-item').last().boundingBox();
      const button = await add.boundingBox();
      expect(button!.y).toBeGreaterThan(lineEnd!.y + lineEnd!.height - 1);
      expect(button!.y - (lineEnd!.y + lineEnd!.height)).toBeLessThan(80);
    }
    await expect(page.getByRole('button', { name: 'Add line' })).toHaveCount(1);
  });
}
