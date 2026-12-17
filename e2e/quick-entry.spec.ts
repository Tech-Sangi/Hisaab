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
  ['Record receipt', '/new/receipt'],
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

  test('part-paid keeps the paid amount as a linked payment draft', async ({ page }) => {
    await page.goto('/new/sale');
    await pickProduct(page, 1, 'Basmati');
    await page.getByLabel('Quantity 1').fill('1');
    await page.getByLabel('Unit price 1').fill('300');
    await page.getByLabel('Customer', { exact: true }).selectOption({ label: 'Pokhara Mart' });
    await page.getByText('Part paid', { exact: true }).click();
    await page.locator('details.more-details').evaluate(d => ((d as HTMLDetailsElement).open = true));
    await page.locator('[data-warehouse]').selectOption({ index: 1 });
    await page.getByLabel('Paid now (NPR)').fill('1e2');
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('Paid now must be more than zero');
    await page.getByLabel('Paid now (NPR)').fill('100');
    await page.getByLabel('Paid now by').selectOption('1010');
    await page.getByRole('button', { name: 'Save draft', exact: true }).click();
    await expect(page).toHaveURL(/\/documents\/[^?]+$/);
    // Stored with the books, not in the address: still there after a reload.
    await page.reload();
    await expect(page.getByRole('status').filter({ hasText: 'paid Rs. 100.00 now' })).toBeVisible();
    await page.getByRole('button', { name: 'Post transaction', exact: true }).click();
    await page.getByRole('link', { name: 'Record payment', exact: true }).click();
    await expect(page).toHaveURL(/\/documents\/[^?]+$/);
    await expect(page.getByRole('heading', { name: 'Draft transaction' })).toBeVisible();
    const receipt = await (await page.request.get(`/api/v1${new URL(page.url()).pathname}`)).json();
    expect(receipt.kind).toBe('receipt');
    expect(Number(receipt.payload.amount)).toBe(100);
    expect(receipt.payload.account).toBe('1010');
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

// Repeat as new draft (QE-01): a fictional customer and service, priced through the API.
async function soldBefore(page: Page, opts: { price: string; quantity: string; area?: boolean }) {
  const me = await (await page.request.get('/api/v1/me')).json();
  const tag = crypto.randomUUID().slice(0, 6);
  const customer = await (
    await page.request.post('/api/v1/contacts', { data: { name: `Repeat buyer ${tag}`, kind: 'customer' } })
  ).json();
  const productData = {
    name: `Repeat item ${tag}`,
    sku: `RP-${tag}`,
    track_stock: false,
    sale_price: opts.price,
    ...(opts.area ? { unit: 'sq ft', pricing: { method: 'area', area_unit: 'sqft' } } : {}),
  };
  const product = await (await page.request.post('/api/v1/products', { data: productData })).json();
  const warehouse = (await (await page.request.get('/api/v1/warehouses')).json())[0].id;
  const line = opts.area
    ? {
        product_id: product.id,
        quantity: '72',
        unit_price: opts.price,
        sizes: [{ width: '4', height: '6', copies: 3 }],
      }
    : { product_id: product.id, quantity: opts.quantity, unit_price: opts.price };
  const draft = await page.request.post('/api/v1/documents', {
    data: { kind: 'sale', date: me.today, contact_id: customer.id, warehouse_id: warehouse, lines: [line] },
  });
  expect(draft.ok(), await draft.text()).toBeTruthy();
  const posted = await page.request.post(`/api/v1/documents/${(await draft.json()).id}/post`, {
    headers: { 'Idempotency-Key': crypto.randomUUID() },
  });
  expect(posted.ok(), await posted.text()).toBeTruthy();
  return { customer, product, productData, sale: await posted.json() };
}

test.describe('repeat as new draft', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test("repeat copies items at today's price and shows the change", async ({ page }) => {
    const { product, productData, sale } = await soldBefore(page, { price: '90', quantity: '3' });
    const moved = await page.request.put(`/api/v1/products/${product.id}`, {
      data: { ...productData, sale_price: '100' },
    });
    expect(moved.ok(), await moved.text()).toBeTruthy();
    await page.goto(`/documents/${sale.id}`);
    await page.getByRole('link', { name: 'Repeat as new draft' }).click();
    await expect(page).toHaveURL(new RegExp(`/new/sale\\?repeat=${sale.id}`));
    await expect(page.getByLabel('Quantity 1')).toHaveValue('3');
    await expect(page.getByLabel('Unit price 1')).toHaveValue('100.00');
    await expect(page.getByText('was Rs. 90.00')).toBeVisible();
    await expect(page.locator('.sticky-total')).toContainText('Rs. 300.00');
    await expect(page.getByRole('group', { name: 'Paid by' }).getByRole('radio', { checked: true })).toHaveCount(0);
    const source = await (await page.request.get(`/api/v1/documents/${sale.id}`)).json();
    expect(source.total).toBe(sale.total);
    expect(source.version).toBe(sale.version);
  });

  test('repeat keeps area sizes', async ({ page }) => {
    const { sale } = await soldBefore(page, { price: '25', quantity: '72', area: true });
    await page.goto(`/new/sale?repeat=${sale.id}`);
    await expect(page.locator('.sticky-total')).toContainText('Rs. 1,800.00');
  });

  test('refresh does not duplicate repeated lines', async ({ page }) => {
    const { sale } = await soldBefore(page, { price: '50', quantity: '2' });
    await page.goto(`/new/sale?repeat=${sale.id}`);
    await expect(page.getByLabel('Quantity 1')).toHaveValue('2');
    await page.reload();
    await expect(page.getByLabel('Quantity 1')).toHaveValue('2');
    await expect(page.getByLabel('Quantity 2')).toHaveCount(0);
  });

  test('customer page offers repeat of the last sale', async ({ page }) => {
    const { customer, sale } = await soldBefore(page, { price: '40', quantity: '1' });
    await page.goto(`/contacts/${customer.id}`);
    await expect(page.getByRole('link', { name: 'Repeat last sale' })).toHaveAttribute(
      'href',
      `/new/sale?repeat=${sale.id}`,
    );
  });
});
