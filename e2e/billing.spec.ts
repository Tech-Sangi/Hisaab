import { test, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { deflateSync } from 'node:zlib';

/* Paying for a plan by QR and checking the payment in the super admin panel, by keyboard.
   A fresh company is made with the admin CLI against the same database the API uses, and its Owner is
   made a super admin, so the shared demo company's plan is never touched. No money moves: the screenshot
   is a generated picture. */

test.describe.configure({ mode: 'serial' });

const PYTHON = process.env.HISAAB_PYTHON ?? 'python';
const AXE = process.env.AXE_PATH;
const company = 'Billing Test ' + randomUUID().slice(0, 8);
const owner = { email: 'billing-' + randomUUID() + '@test.invalid', password: randomUUID() + '-Aa1' };
let page: Page; // one signed-in page for the whole run

function cli(...args: string[]) {
  return execFileSync(PYTHON, ['-m', 'api.admin', ...args], {
    env: { ...process.env, HISAAB_OWNER_PASSWORD: owner.password },
    encoding: 'utf8',
  });
}

// RFC 6238 with SHA-1 and 30-second steps, as an authenticator app computes it.
function totp(base32: string, at = Date.now()) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const char of base32.replace(/=+$/, '')) bits += alphabet.indexOf(char).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g)!.map(byte => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const hash = createHmac('sha1', key).update(counter).digest();
  const offset = hash[hash.length - 1] & 15;
  return String((hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

// A plain PNG of a made-up "payment successful" screen; a random colour keeps each run's fingerprint apart.
function screenshot() {
  const width = 360;
  const height = 640;
  const [r, g, b] = [Math.random() * 255, Math.random() * 255, Math.random() * 255].map(Math.floor);
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const at = y * (width * 3 + 1) + 1 + x * 3;
      const band = y > 200 && y < 260 ? 255 : 0;
      rows[at] = band || r;
      rows[at + 1] = band || (g + x) % 256;
      rows[at + 2] = band || b;
    }
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (data: Buffer) => {
    let c = 0xffffffff;
    for (const byte of data) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email address').fill(owner.email);
  await page.getByLabel('Password', { exact: true }).fill(owner.password);
  await page.getByLabel('Password', { exact: true }).press('Enter');
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
}

async function axe(page: Page, name: string) {
  if (!AXE) return;
  const { default: AxeBuilder } = await import(AXE);
  await page.waitForLoadState('networkidle');
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  const serious = result.violations
    .filter((v: { impact: string }) => ['serious', 'critical'].includes(v.impact))
    .map((v: { id: string; nodes: { target: string[] }[] }) => `${name}: ${v.id} ${v.nodes[0].target.join(' ')}`);
  expect(serious).toEqual([]);
}

// Pays and sends a screenshot using the keyboard only; the file itself is chosen through the file input.
async function payByKeyboard(page: Page, plan: 'basic' | 'pro') {
  await page.goto(`/billing/checkout?plan=${plan}&period=month`);
  await expect(page.getByRole('heading', { name: 'Pay with QR' })).toBeVisible();
  await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible();
  await axe(page, 'checkout, pay');
  const paid = page.getByRole('button', { name: 'I have paid' });
  // On a desktop the steps and "I have paid" sit beside the QR, in view without scrolling (they used to sit under
  // it, with the right half of the panel empty).
  const qr = (await page.getByRole('img', { name: /QR code/ }).boundingBox())!;
  const button = (await paid.boundingBox())!;
  expect(button.x).toBeGreaterThan(qr.x + qr.width);
  expect(button.y + button.height).toBeLessThan(page.viewportSize()!.height);
  for (let i = 0; i < 40 && !(await paid.evaluate(el => el === document.activeElement)); i++)
    await page.keyboard.press('Tab');
  await expect(paid).toBeFocused();
  await page.keyboard.press('Enter');
  const heading = page.getByRole('heading', { name: 'Send the screenshot' });
  await expect(heading).toBeFocused();
  await page.getByLabel('Payment screenshot').setInputFiles({
    name: 'payment.png',
    mimeType: 'image/png',
    buffer: screenshot(),
  });
  await expect(page.getByRole('img', { name: 'The screenshot you chose' })).toBeVisible();
  await page.getByLabel('Name on the paying account').focus();
  await page.keyboard.type('Billing Test Payer');
  await page.keyboard.press('Tab');
  await page.keyboard.type('9800000000');
  await axe(page, 'checkout, screenshot');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Payment sent for checking' })).toBeVisible();
  await axe(page, 'checkout, sent');
}

// No authenticator is set up at first, so signing in is enough to open the panel.
async function openAdmin(page: Page) {
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Payments to check' })).toBeVisible();
}

test.beforeAll(async ({ browser }) => {
  cli('create-company', '--company', company, '--name', 'Billing Owner', '--email', owner.email);
  cli('grant-superadmin', '--email', owner.email, '--note', 'browser test');
  page = await (await browser.newContext()).newPage();
  await signIn(page);
});

test.afterAll(async () => {
  await page.context().close();
});

test('while another plan is being paid for, no QR is shown until that payment is cancelled', async () => {
  await page.goto('/billing/checkout?plan=basic&period=month');
  await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible();
  await page.goto('/billing/checkout?plan=pro&period=month');
  await expect(page.getByText(/You already have a Basic payment in progress/)).toBeVisible();
  // No amount or reference exists for Pro yet, so nothing invites a payment.
  await expect(page.getByRole('img', { name: /QR code/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'I have paid' })).toHaveCount(0);
  await page.getByRole('button', { name: /cancel it/ }).click();
  await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible();
  await expect(page.getByText('NPR 3,500').first()).toBeVisible();
});

test('an Owner pays by QR and an admin approves it by keyboard', async () => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && /Content Security Policy|Refused to/.test(message.text()))
      errors.push(message.text());
  });
  await page.goto('/settings?tab=plan');
  await expect(page.getByRole('heading', { name: /Your plan/ })).toBeVisible();
  await expect(page.getByText('Free trial').first()).toBeVisible();
  await axe(page, 'plan');

  await payByKeyboard(page, 'pro');

  await openAdmin(page);
  await axe(page, 'admin queue');
  const row = page.getByRole('option', { name: new RegExp(company) });
  await row.focus();
  await expect(page.getByText('NPR 3,500').first()).toBeVisible();
  await page.keyboard.press('v');
  const viewer = page.getByRole('dialog', { name: /Screenshot from/ });
  await expect(viewer.getByRole('img', { name: /Payment screenshot/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(viewer).toBeHidden();
  await page.keyboard.press('a');
  const approve = page.getByRole('dialog', { name: /Approve HSB-/ });
  await expect(approve).toBeVisible();
  await axe(page, 'admin approve');
  await approve.getByLabel('Note for the audit trail').focus();
  await page.keyboard.type('Matched in the merchant statement');
  await page.keyboard.press('Enter');
  await expect(page.getByText(new RegExp(`Approved HSB-.*${company} is on Pro until`))).toBeVisible();

  await page.keyboard.press('3');
  await expect(page.getByRole('heading', { name: 'Audit trail' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'request.approved' }).first()).toBeVisible();
  await axe(page, 'admin audit');
  await page.keyboard.press('4');
  await expect(page.getByRole('heading', { name: 'Checkout settings' })).toBeVisible();
  await axe(page, 'admin settings');

  // The authenticator is set up from inside the panel, and turned off again with a recovery code.
  await page.keyboard.press('5');
  await expect(page.getByRole('heading', { name: 'Your sign-in' })).toBeVisible();
  await page.getByRole('button', { name: 'Set up an authenticator' }).click();
  const secret = (await page.locator('.admin-secret').innerText()).replace(/\s/g, '');
  await expect(page.getByLabel('Then enter the 6-digit code the app shows')).toBeFocused();
  await page.keyboard.type(totp(secret));
  await page.keyboard.press('Enter');
  await expect(page.getByText('The authenticator is on.')).toBeVisible();
  await axe(page, 'admin authenticator on');
  const recovery = await page.locator('.admin-recovery code').first().innerText();
  await page.getByRole('button', { name: 'I have saved them' }).click();
  await page.getByLabel(/a recovery code, to turn it off/).fill(recovery);
  await page.getByRole('button', { name: 'Turn off the authenticator' }).click();
  await expect(page.getByRole('button', { name: 'Set up an authenticator' })).toBeVisible();

  await page.goto('/settings?tab=plan');
  await expect(page.getByText('Pro').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('an admin rejects a payment with a reason the Owner sees', async () => {
  await payByKeyboard(page, 'basic');
  await openAdmin(page);
  await page.getByRole('option', { name: new RegExp(company) }).focus();
  await page.keyboard.press('r');
  const reject = page.getByRole('dialog', { name: /Reject HSB-/ });
  await reject.getByLabel("Why can't it be confirmed?").focus();
  await page.keyboard.type('No payment with this reference reached the account. Send the full screenshot.');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByText(/Rejected HSB-.* was emailed the reason/)).toBeVisible();
  await page.goto('/settings?tab=plan');
  await expect(page.getByText('No payment with this reference reached the account.').first()).toBeVisible();
});

test('a paused company is read-only and sees why', async () => {
  await openAdmin(page);
  await page.keyboard.press('2');
  await expect(page.getByRole('heading', { name: 'Companies' })).toBeVisible();
  // The tab's "/" shortcut is attached just after the heading renders, so press until it lands.
  const search = page.getByLabel(/Search name or email/);
  await expect(async () => {
    await page.keyboard.press('/');
    await expect(search).toBeFocused({ timeout: 500 });
  }).toPass({ timeout: 5000 });
  await search.fill('');
  await page.keyboard.type(company);
  const open = page.getByRole('button', { name: company });
  await open.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: company });
  await axe(page, 'admin company');
  await dialog.getByRole('button', { name: 'Pause' }).focus();
  await page.keyboard.press('Enter');
  await dialog.getByLabel('Reason').focus();
  await page.keyboard.type('Browser test pause');
  await dialog.getByRole('button', { name: 'Pause company' }).press('Enter');
  await expect(dialog.getByText(/is paused/)).toBeVisible();

  await page.goto('/');
  await expect(page.getByText(/paused/i).first()).toBeVisible();
  const write = await page.request.post('/api/v1/contacts', {
    data: { name: 'Should not save', kind: 'customer' },
  });
  expect(write.status()).toBe(402);

  await page.goto('/admin?tab=companies');
  await page.getByLabel(/Search name or email/).fill(company);
  await page.getByRole('button', { name: company }).click();
  const again = page.getByRole('dialog', { name: company });
  await again.getByRole('button', { name: 'Resume' }).click();
  await again.getByLabel('Reason').fill('Browser test finished');
  await again.getByRole('button', { name: 'Resume' }).last().click();
  await expect(again.getByText(/can make changes again/)).toBeVisible();
});

test('someone who is not a super admin gets a plain not-found page', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email address').fill('owner@hisaab.demo');
  await page.getByLabel('Password', { exact: true }).fill('Hisaab-demo-2026!');
  await page.getByLabel('Password', { exact: true }).press('Enter');
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});
