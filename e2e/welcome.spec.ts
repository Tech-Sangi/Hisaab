import { expect, test } from '@playwright/test';

// Setting up a business after "Continue with Google", a page at a time. Google itself can't run in a test, so the
// pending sign-in and the final request are answered here; the server side is covered by tests/test_google_signin.py.
test('a new Google user sets up their business in three steps, from the keyboard', async ({ page }) => {
  let sent: Record<string, unknown> | null = null;
  await page.route('**/api/v1/auth/google/pending', route =>
    route.fulfill({ json: { email: 'sita@example.com', name: 'Sita Sharma' } }),
  );
  await page.route('**/api/v1/auth/google/onboard', route => {
    sent = route.request().postDataJSON();
    return route.fulfill({ status: 409, json: { detail: 'A workspace already exists for this email.' } });
  });
  await page.goto('/welcome');

  await expect(page.getByText('Step 1 of 3')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your business', level: 2 })).toBeVisible();
  await expect(page.getByLabel('Your name')).toHaveValue('Sita Sharma');
  await page.getByLabel('Business name').fill('Sita Kirana Pasal');
  await page.getByLabel('Business name').press('Enter');

  // Step 2: the heading takes focus so a screen reader hears the new page.
  await expect(page.getByRole('heading', { name: 'Tax and contact', level: 2 })).toBeFocused();
  await page.getByLabel('PAN').fill('123');
  await page.getByLabel('PAN').press('Enter');
  await expect(page.getByText('Step 2 of 3')).toBeVisible(); // a short PAN stops it here
  await page.getByLabel('PAN').fill('123456789');
  await page.getByLabel('This business is registered for VAT').check();
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page.getByRole('heading', { name: 'Money today', level: 2 })).toBeFocused();
  await page.getByLabel('Cash in hand (Rs)').fill('25,000');
  // Back keeps what was typed.
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByLabel('PAN')).toHaveValue('123456789');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByLabel('Cash in hand (Rs)')).toHaveValue('25,000');
  await page.getByRole('button', { name: 'Open my books' }).click();

  await expect(page.getByRole('link', { name: 'Go to sign in' })).toBeVisible();
  expect(sent).toMatchObject({
    company: 'Sita Kirana Pasal',
    name: 'Sita Sharma',
    pan: '123456789',
    vat_registered: true,
    cash_opening: '25,000',
    bank_opening: '0',
  });
});

test('the main button stays readable on hover in dark mode', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hisaab.theme', 'dark'));
  await page.route('**/api/v1/auth/google/pending', route =>
    route.fulfill({ json: { email: 'sita@example.com', name: 'Sita Sharma' } }),
  );
  await page.goto('/welcome');
  const button = page.getByRole('button', { name: 'Continue' });
  await button.hover();
  await page.waitForTimeout(400); // past the hover transition
  const [fg, bg] = await button.evaluate(el => {
    const s = getComputedStyle(el);
    return [s.color, s.backgroundColor];
  });
  const lum = (c: string) => {
    // Computed colours come as rgb(0-255) or, from color-mix, color(srgb 0-1).
    const scale = c.startsWith('color(') ? 1 : 255;
    const [r, g, b] = (c.match(/[\d.]+/g) ?? [])
      .slice(0, 3)
      .map(Number)
      .map(v => {
        const x = v / scale;
        return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [hi, lo] = [lum(fg), lum(bg)].sort((a, b) => b - a);
  expect((hi + 0.05) / (lo + 0.05)).toBeGreaterThan(4.5);
});
