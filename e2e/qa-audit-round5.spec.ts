import { test, expect, type Page } from '@playwright/test';

// QA audit, round 5 (14 Dec 2026): accessibility and keyboard checks of the screens added in PR #41
// (reminders bell, pager, size rows, contact editing). The axe scan needs axe-core outside the project
// (AXE_PATH=<path to axe.min.js>), so it skips in a normal run.

const owner = { email: 'owner@hisaab.demo', password: 'Hisaab-demo-2026!' };

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email address').fill(owner.email);
  await page.getByLabel('Password', { exact: true }).fill(owner.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
}

test('reminders open from the keyboard, Escape closes them and focus goes back to the bell', async ({ page }) => {
  await signIn(page);
  const bell = page.getByRole('button', { name: /^Reminders/ });
  await bell.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'Reminders' })).toBeVisible();
  await expect(bell).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('region', { name: 'Reminders' })).toHaveCount(0);
  await expect(bell).toBeFocused();
});

test('the pager announces its page and its buttons are disabled at the ends', async ({ page }) => {
  await signIn(page);
  await page.goto('/sales');
  const pages = page.getByRole('navigation', { name: 'Pages' });
  await expect(pages.getByRole('button', { name: 'Previous' })).toBeDisabled();
  await pages.getByRole('button', { name: 'Next' }).click();
  await expect(pages).toContainText('Page 2 of');
});

for (const width of [1440, 360]) {
  test(`probe: axe scan of the reminders, pager, size rows and contact editing at ${width}px`, async ({ page }) => {
    test.skip(!process.env.AXE_PATH, 'set AXE_PATH to axe.min.js to run');
    await signIn(page);
    await page.setViewportSize({ width, height: 900 });
    const scan = async (name: string) => {
      await page.addScriptTag({ path: process.env.AXE_PATH! });
      const result = await page.evaluate(async () =>
        (window as any).axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] }),
      );
      const found = result.violations.map((v: any) => ({
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.length,
        targets: v.nodes.slice(0, 4).map((n: any) => n.target.join(' ')),
      }));
      console.log(`AXE ${width}px ${name}:`, JSON.stringify(found));
    };
    await page.getByRole('button', { name: /^Reminders/ }).click();
    await expect(page.getByRole('region', { name: 'Reminders' })).toBeVisible();
    await scan('reminders-open');
    await page.keyboard.press('Escape');
    await page.goto('/sales');
    await expect(page.getByRole('navigation', { name: 'Pages' })).toBeVisible();
    await scan('sales-list-pager');
    await page.goto('/new/quotation');
    const pick = page.getByRole('combobox', { name: 'Product 1', exact: true });
    await pick.click();
    await pick.fill('Flex');
    await page.getByRole('option', { name: /Flex/ }).first().click();
    await expect(page.getByLabel('Width line 1 size 1')).toBeVisible();
    await page.getByLabel('Width line 1 size 1').fill('4');
    await page.getByLabel('Height line 1 size 1').fill('4');
    await page.getByRole('button', { name: 'Add size to line 1' }).click();
    await scan('quotation-size-rows');
    await page.goto('/contacts');
    await page.getByRole('row').nth(1).getByRole('link').first().click();
    await page.getByRole('button', { name: 'Edit details' }).click();
    await expect(page.getByRole('dialog', { name: 'Edit contact' })).toBeVisible();
    await scan('contact-edit-dialog');
  });
}

test('BUG-022: the drafts reminder opens the Sales list showing drafts only, with a way back to everything', async ({
  page,
}) => {
  await signIn(page);
  // The demo company starts with no drafts, so save one through the API instead of relying on an earlier spec file.
  const me = await (await page.request.get('/api/v1/me')).json();
  const customer = await (
    await page.request.post('/api/v1/contacts', {
      data: { name: `QA draft ${crypto.randomUUID().slice(0, 6)}`, kind: 'customer' },
    })
  ).json();
  const service = await (
    await page.request.post('/api/v1/products', {
      data: {
        name: `QA service ${crypto.randomUUID().slice(0, 6)}`,
        sku: `QA-${crypto.randomUUID().slice(0, 8)}`,
        track_stock: false,
      },
    })
  ).json();
  const warehouse = (await (await page.request.get('/api/v1/warehouses')).json())[0].id;
  const draft = await page.request.post('/api/v1/documents', {
    data: {
      kind: 'sale',
      date: me.today,
      contact_id: customer.id,
      warehouse_id: warehouse,
      lines: [{ product_id: service.id, quantity: '1', unit_price: '100' }],
    },
  });
  expect(draft.ok(), await draft.text()).toBeTruthy();
  await page.goto('/sales?status=draft');
  const note = page.getByRole('status').filter({ hasText: 'Showing drafts only' });
  await expect(note).toBeVisible();
  const rows = page.locator('table tbody tr');
  await expect(rows.first()).toBeVisible();
  await expect(rows.filter({ hasNotText: /draft/i })).toHaveCount(0);
  await note.getByRole('button', { name: 'Show all transactions' }).click();
  await expect(page).not.toHaveURL(/status=draft/);
  await expect(page.getByText('Showing drafts only')).toHaveCount(0);
});
