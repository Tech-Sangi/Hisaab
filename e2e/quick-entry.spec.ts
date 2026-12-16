import { test, expect, type Page, type APIRequestContext } from '@playwright/test';

const owner = { email: 'owner@hisaab.demo', password: 'Hisaab-demo-2026!' };

async function signIn(page: Page, account = owner) {
  await page.goto('/login');
  await page.getByLabel('Email address').fill(account.email);
  await page.getByLabel('Password', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('navigation', { name: /^(Main|Quick) navigation$/ })).toBeAttached();
}

async function addUser(request: APIRequestContext, role: string) {
  expect((await request.post('/api/v1/auth/login', { data: owner })).ok()).toBeTruthy();
  const account = { email: `${role.toLowerCase()}-${crypto.randomUUID()}@test.invalid`, password: crypto.randomUUID() };
  const added = await request.post('/api/v1/users', { data: { ...account, role, name: `${role} quick entry test` } });
  expect(added.status()).toBe(201);
  return account;
}

const actions = [
  ['New sale', '/new/sale'],
  ['Collect payment', '/new/receipt'],
  ['Buy stock', '/new/goods_receipt'],
  ['Record expense', '/new/expense'],
] as const;

test('overview shows quick actions an owner can use', async ({ page }) => {
  await signIn(page);
  const strip = page.getByRole('navigation', { name: 'Quick actions' });
  await expect(strip).toBeVisible();
  for (const [name, href] of actions) await expect(strip.getByRole('link', { name })).toHaveAttribute('href', href);
});

test('viewer sees no quick actions they cannot use', async ({ page, request }) => {
  const viewer = await addUser(request, 'Viewer');
  await signIn(page, viewer);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  for (const [name] of actions) await expect(page.getByRole('link', { name, exact: false })).toHaveCount(0);
});

async function pickProduct(page: Page, line: number, query: string) {
  const box = page.getByRole('combobox', { name: `Product ${line}`, exact: true });
  await box.click();
  await box.fill(query);
  await page
    .getByRole('option', { name: new RegExp(query, 'i') })
    .first()
    .click();
}

test.describe('new sale', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test('new sale opens with products first', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/new/sale');
    const products = await page.getByRole('heading', { name: 'Products', exact: true }).boundingBox();
    const more = page.locator('details.more-details');
    const summary = await more.locator('summary').boundingBox();
    expect(products!.y).toBeLessThan(summary!.y);
    await expect(more.locator('summary')).toContainText('Date and warehouse');
  });

  test('sale cannot be saved until payment is chosen', async ({ page }) => {
    await page.goto('/new/sale');
    await pickProduct(page, 1, 'Basmati');
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('Choose how this sale was paid');
    await expect(page).toHaveURL(/\/new\/sale/);
  });

  test('credit needs a named customer', async ({ page }) => {
    await page.goto('/new/sale');
    await pickProduct(page, 1, 'Basmati');
    await page.getByText('Not paid yet', { exact: true }).click();
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('Pick the customer who owes this');
  });

  test('part-paid opens a receipt for the paid amount', async ({ page }) => {
    await page.goto('/new/sale');
    await pickProduct(page, 1, 'Basmati');
    await page.getByLabel('Quantity 1').fill('1');
    await page.getByLabel('Unit price 1').fill('300');
    await page.getByLabel('Customer', { exact: true }).selectOption({ label: 'Pokhara Mart' });
    await page.getByText('Part paid', { exact: true }).click();
    await page.locator('details.more-details').evaluate(d => ((d as HTMLDetailsElement).open = true));
    await page.locator('[data-warehouse]').selectOption({ index: 1 });
    await page.getByLabel('Paid now (NPR)').fill('100');
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page).toHaveURL(/\/documents\/.+\?paid_now=100/);
    await expect(page.getByRole('status').filter({ hasText: 'paid Rs. 100.00 now' })).toBeVisible();
    await page.getByRole('button', { name: 'Post transaction', exact: true }).click();
    await page.getByRole('link', { name: 'Record payment', exact: true }).click();
    await expect(page).toHaveURL(/\/new\/receipt\?reference=.+&amount=100/);
    await expect(page.getByLabel('Amount (NPR)')).toHaveValue('100');
  });

  test('old saved draft without a payment choice still opens', async ({ page }) => {
    const me = await (await page.request.get('/api/v1/me')).json();
    await page.evaluate(
      ([key]) =>
        localStorage.setItem(
          key,
          JSON.stringify({
            date: '2026-12-01',
            lines: [{ product_id: '', quantity: '2', unit_price: '0' }],
            entries: [],
          }),
        ),
      [`hisaab.draft.v1.${me.tenant_id}.${me.id}.sale.`],
    );
    await page.goto('/new/sale');
    await expect(page.getByLabel('Quantity 1')).toHaveValue('2');
    await expect(page.getByRole('group', { name: 'Paid by' }).getByRole('radio', { checked: true })).toHaveCount(0);
  });
});
