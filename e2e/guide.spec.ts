import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// The public user guide: /guide in English, /ne/guide in Nepali.
test('the guide lists every chapter and its search finds a section', async ({ page }) => {
  await page.goto('/guide');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hisaab user guide');
  await expect(page.locator('.guide-chapters > li')).toHaveCount(13);
  await page.getByLabel('Search the guide').fill('refund');
  await expect(page.getByRole('status')).toContainText('results');
  await page.locator('.guide-hits').getByRole('link', { name: 'Refund the customer' }).click();
  await expect(page).toHaveURL(/\/guide\/returns#refund$/);
  await expect(page.getByRole('heading', { name: 'Refund the customer', level: 2 })).toBeInViewport();
});

test('a chapter shows numbered markers on its pictures and links to the next chapter', async ({ page }) => {
  await page.goto('/guide/selling');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Selling');
  const first = page.locator('.guide-fig').first();
  await expect(first.locator('svg circle')).toHaveCount(5);
  await expect(first.locator('.guide-steps li')).toHaveCount(5);
  await page.getByRole('link', { name: /Next/ }).click();
  await expect(page).toHaveURL(/\/guide\/jobs$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
});

test('the Nepali guide is marked as Nepali and links to its English twin', async ({ page }) => {
  await page.goto('/ne/guide/selling');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ne');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('बिक्री');
  // App labels in Nepali, with the English label beside them.
  await expect(page.locator('.guide-ui', { hasText: 'कारोबार प्रविष्ट गर्नुहोस्' }).first()).toBeVisible();
  // The served file says so too, where pages are pre-rendered (the built site; the dev server has no pre-render).
  const head = await (await page.request.get('/ne/guide/selling')).text();
  if (head.includes('data-prerendered')) {
    expect(head).toContain('<html lang="ne"');
    expect(head).toContain('hreflang="en" href="https://hisaab.techsangi.com.np/guide/selling"');
  }
  await page.getByRole('link', { name: 'Read in English' }).click();
  await expect(page).toHaveURL(/\/guide\/selling$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('a signed-in person sees the guide, not a blank page', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email address').fill('owner@hisaab.demo');
  await page.getByLabel('Password', { exact: true }).fill('Hisaab-demo-2026!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  for (const path of ['/guide/keyboard', '/pricing']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  }
});

async function scan(page: Page) {
  await page.waitForLoadState('networkidle');
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  return r.violations
    .filter(v => v.impact === 'serious' || v.impact === 'critical')
    .map(v => `${page.url()} ${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(' ; ')}`);
}

for (const width of [360, 1440]) {
  test(`the guide passes an accessibility scan at ${width}px`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 900 });
    const found: string[] = [];
    for (const path of [
      '/guide',
      '/guide/selling',
      '/guide/keyboard',
      '/ne/guide',
      '/ne/guide/money',
      '/ne/guide/glossary',
    ]) {
      await page.goto(path);
      found.push(...(await scan(page)));
    }
    expect(found).toEqual([]);
  });
}
