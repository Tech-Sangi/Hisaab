import { test, expect, type Page, type APIRequestContext } from '@playwright/test';

// Phone usability (handoff sections 3, 4 and 10). Runs at a common phone width unless a test says otherwise.
test.use({ viewport: { width: 375, height: 800 } });

const owner = { email: 'owner@hisaab.demo', password: 'Hisaab-demo-2026!' };

async function signIn(page: Page, account = owner) {
  await page.goto('/login');
  await page.getByLabel('Email address').fill(account.email);
  await page.getByLabel('Password', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Quick navigation' })).toBeVisible();
}

async function addUser(request: APIRequestContext, role: string) {
  expect((await request.post('/api/v1/auth/login', { data: owner })).ok()).toBeTruthy();
  const account = { email: `${role.toLowerCase()}-${crypto.randomUUID()}@test.invalid`, password: crypto.randomUUID() };
  const added = await request.post('/api/v1/users', { data: { ...account, role, name: `${role} mobile test` } });
  expect(added.status()).toBe(201);
  return account;
}

// A draft quotation tracked as a job ready for pickup, so the Jobs board has work even on a fresh database.
async function jobReady(page: Page) {
  const me = await (await page.request.get('/api/v1/me')).json();
  const tag = crypto.randomUUID().slice(0, 6);
  const customer = await (
    await page.request.post('/api/v1/contacts', { data: { name: `Job buyer ${tag}`, kind: 'customer' } })
  ).json();
  const product = await (
    await page.request.post('/api/v1/products', {
      data: { name: `Job item ${tag}`, sku: `JOB-${tag}`, track_stock: false, sale_price: '500' },
    })
  ).json();
  const warehouse = (await (await page.request.get('/api/v1/warehouses')).json())[0].id;
  const draft = await page.request.post('/api/v1/documents', {
    data: {
      kind: 'quotation',
      date: me.today,
      contact_id: customer.id,
      warehouse_id: warehouse,
      lines: [{ product_id: product.id, quantity: '1', unit_price: '500' }],
    },
  });
  expect(draft.ok(), await draft.text()).toBeTruthy();
  const job = await page.request.put(`/api/v1/documents/${(await draft.json()).id}/job`, {
    data: { status: 'ready', delivery_date: null },
  });
  expect(job.ok(), await job.text()).toBeTruthy();
}

test('phone header is one row, with display settings in More', async ({ page }) => {
  await signIn(page);
  const header = page.locator('header.topbar');
  expect((await header.boundingBox())!.height).toBeLessThanOrEqual(64);
  await expect(header.getByRole('button', { name: 'Switch calendar' })).toBeHidden();
  await expect(page.getByRole('combobox', { name: 'Viewing warehouse' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Quick navigation' }).getByRole('button', { name: 'More' }).click();
  const drawer = page.locator('.sidebar.mobile-open');
  await expect(drawer.getByRole('button', { name: 'Switch calendar' })).toBeVisible();
  await expect(drawer.getByRole('button', { name: /Switch to (dark|light) mode/ })).toBeVisible();
  await expect(drawer.getByRole('button', { name: 'नेपाली' })).toBeVisible();
});

test('New opens the start sheet', async ({ page }) => {
  await signIn(page);
  const bar = page.getByRole('navigation', { name: 'Quick navigation' });
  await bar.getByRole('button', { name: 'New', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Start something new' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('link')).toHaveCount(4);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(bar.getByRole('button', { name: 'New', exact: true })).toBeFocused();
});

test('sheet link starts a sale and closes the sheet', async ({ page }) => {
  await signIn(page);
  await page
    .getByRole('navigation', { name: 'Quick navigation' })
    .getByRole('button', { name: 'New', exact: true })
    .click();
  await page
    .getByRole('dialog', { name: 'Start something new' })
    .getByRole('link', { name: /New sale/ })
    .click();
  await expect(page).toHaveURL(/\/new\/sale$/);
  await expect(page.getByRole('dialog', { name: 'Start something new' })).toBeHidden();
});

test('viewer has no New button', async ({ page, request }) => {
  const viewer = await addUser(request, 'Viewer');
  await signIn(page, viewer);
  await expect(
    page.getByRole('navigation', { name: 'Quick navigation' }).getByRole('button', { name: 'New', exact: true }),
  ).toHaveCount(0);
});

test('overview shows quick actions before the Excel backup', async ({ page }) => {
  await signIn(page);
  const actions = page.getByRole('navigation', { name: 'Quick actions' });
  const backup = page.getByRole('button', { name: /Excel backup/ }).filter({ visible: true });
  await expect(backup).toHaveCount(1);
  expect((await actions.boundingBox())!.y).toBeLessThan((await backup.boundingBox())!.y);
});

test('sales keeps rarer entries in More actions', async ({ page }) => {
  await signIn(page);
  await page.goto('/sales');
  await expect(page.getByRole('link', { name: 'New invoice' })).toBeVisible();
  for (const name of ['Quotation', 'Sales return', 'Customer receipt'])
    await expect(page.getByRole('link', { name, exact: true }).filter({ visible: true })).toHaveCount(0);
  await page.getByText('More actions', { exact: true }).click();
  for (const name of ['Quotation', 'Sales return', 'Customer receipt'])
    await expect(page.getByRole('link', { name, exact: true }).filter({ visible: true })).toHaveCount(1);
});

test('accounting heading buttons fit the phone', async ({ page }) => {
  await signIn(page);
  await page.goto('/accounting');
  await expect(page.getByRole('link', { name: 'Record expense' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  for (const box of await page
    .locator('.page-heading .button')
    .evaluateAll(els => els.map(e => e.getBoundingClientRect().right)))
    expect(box).toBeLessThanOrEqual(375);
});

test('jobs shows one stage at a time on phones', async ({ page }) => {
  await signIn(page);
  await jobReady(page);
  await page.goto('/jobs');
  const tabs = page.getByRole('tablist', { name: 'Job stages' });
  await expect(tabs).toBeVisible({ timeout: 20_000 });
  await expect(tabs.getByRole('tab')).toHaveCount(4);
  await expect(tabs.getByRole('tab').first()).toHaveText(/\d/);
  await expect(page.locator('.job-column').filter({ visible: true })).toHaveCount(1);
  await tabs.getByRole('tab', { name: /Ready for pickup/ }).click();
  await expect(tabs.getByRole('tab', { name: /Ready for pickup/ })).toHaveAttribute('aria-selected', 'true');
  const shown = page.locator('.job-column').filter({ visible: true });
  await expect(shown).toHaveCount(1);
  await expect(shown).toHaveAttribute('aria-label', 'Ready for pickup');
});

test('jobs keeps every column on a wide screen', async ({ page }) => {
  await signIn(page);
  await jobReady(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/jobs');
  await expect(page.locator('.job-column').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('tablist', { name: 'Job stages' })).toBeHidden();
  await expect(page.locator('.job-column').filter({ visible: true })).toHaveCount(4);
});

test('amount fields open the number pad', async ({ page }) => {
  await signIn(page);
  await page.goto('/new/sale');
  await expect(page.getByLabel('Quantity 1')).toHaveAttribute('inputmode', 'decimal', { timeout: 20_000 });
  await expect(page.getByLabel('Unit price 1')).toHaveAttribute('inputmode', 'decimal');
  await expect(page.getByLabel('Discount 1', { exact: true })).toHaveAttribute('inputmode', 'decimal');
  await page.getByRole('radio', { name: 'Part paid' }).check();
  await expect(page.getByLabel('Paid now (NPR)')).toHaveAttribute('inputmode', 'decimal');
});

test('bottom bars step aside while the keyboard is open', async ({ page }) => {
  await signIn(page);
  await page.goto('/new/sale');
  await expect(page.locator('.sticky-actions')).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => document.documentElement.classList.add('keyboard-open'));
  await expect(page.getByRole('navigation', { name: 'Quick navigation' })).toBeHidden();
  expect(await page.locator('.sticky-actions').evaluate(e => getComputedStyle(e).position)).toBe('static');
  await page.evaluate(() => document.documentElement.classList.remove('keyboard-open'));
  await expect(page.getByRole('navigation', { name: 'Quick navigation' })).toBeVisible();
});

for (const width of [360, 375, 390]) {
  test(`no sideways scroll at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await signIn(page);
    for (const path of [
      '/',
      '/sales',
      '/purchases',
      '/contacts',
      '/inventory',
      '/jobs',
      '/accounting',
      '/reports',
      '/insights',
      '/settings',
      '/new/sale',
    ]) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      const wide = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(wide, `${path} at ${width}px`).toBeLessThanOrEqual(width);
    }
  });
}
